import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Empty, Field, Modal } from '../components';
import { Ico } from '../icons';
import { useNav } from '../App';
import { actions, convOf, nomeLead, toast, useDb } from '../lib/store';
import { api } from '../lib/api';
import { ORIGINS, STAGES, type Conv, type Lead, type Origin, type Stage } from '../types';
import { ago, brl, dateBR, fmtPhone } from '../lib/util';
import { useLeadInsights } from '../lib/leadsignals';
import { TEMP, type Interesse, type Sugestao } from '../lib/interest';
import { asTemp } from '../../supabase/functions/_shared/temperature';
import { AwaitBar, AwaitChip, esperando, LeadAvatar, LeadIdent, LeadName, pendenteDo, STAGE_COLOR, StageChip, StageSelect, SugestaoBar, TempChip, TempEdit } from './LeadBits';
import { markRead, useUnread } from '../lib/live';
import { dataBR, dataHoraBR } from '../lib/tz';
import { NewMeeting, OUTCOME, useLeadMeetings } from './Meetings';
import Conversation from './Conversation';

const INTERESSES = ['Site institucional', 'Landing page', 'Cardápio e delivery', 'Loja online', 'Sistema / CRM', 'Automação', 'Outro'];

type CardProps = { l: Lead; onOpen: () => void; onDrag?: (id: string | null) => void; it?: Interesse; sug?: Sugestao; conv?: Conv; onDecide: (id: string, s: 'fechado' | 'perdido') => void };
/** Card do lead: quem é (foto, nome, loja), temperatura com o motivo, etapa e se está esperando a gente. */
function LeadCard({ l, onOpen, onDrag, it, sug, conv, onDecide }: CardProps) {
  return (
    <div className={'lead' + (!l.lido ? ' novo-n' : '') + (conv?.awaiting === 'nos' ? ' espera' : '')} draggable={!!onDrag && !l.removido}
      onDragStart={(e) => { e.dataTransfer.setData('text/plain', l.id); e.dataTransfer.effectAllowed = 'move'; onDrag?.(l.id); }} onDragEnd={() => onDrag?.(null)}
      onClick={onOpen} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && onOpen()} aria-label={`Abrir a conversa com ${l.empresa}`}>
      <div className="lead-top">
        <LeadIdent l={l} size={42} />
        {l.removido
          ? <button className="btn sm pri" aria-label="Marcar como lead" onClick={(e) => { e.stopPropagation(); actions.restoreLead(l.id); toast('Voltou para os leads, com o histórico.'); }}><Ico n="plus" s={13} /> Marcar como lead</button>
          : <button className="ib sm lead-rm" title="Remover dos leads" aria-label="Remover dos leads" onClick={(e) => { e.stopPropagation(); if (confirm(`Remover ${l.empresa} dos leads? O contato e a conversa continuam guardados.`)) { actions.removeLead(l.id); toast('Removido dos leads. O histórico continua guardado.'); } }}><Ico n="x" s={14} /></button>}
      </div>
      {it && <TempChip it={it} />}
      <AwaitChip c={conv} />
      {sug && <SugestaoBar l={l} s={sug} onDecide={onDecide} />}
      <div className="row"><StageSelect l={l} onDecide={onDecide} /><span>{l.valor ? brl(l.valor) : ago(l.createdAt)}</span></div>
    </div>
  );
}

/** Fechar ou perder um negócio exige registrar a decisão. */
function DecisionModal({ l, stage, onClose }: { l: Lead; stage: 'fechado' | 'perdido'; onClose: () => void }) {
  const [t, setT] = useState('');
  return (
    <Modal title={stage === 'fechado' ? `Fechar negócio: ${l.empresa}` : `Marcar como perdido: ${l.empresa}`} onClose={onClose} foot={<><button className="btn" onClick={onClose}>Cancelar</button><button className={'btn ' + (stage === 'fechado' ? 'pri' : 'bad')} onClick={() => { if (t.trim().length < 5) { toast('Escreva a decisão do cliente (pelo menos uma frase).', 'erro'); return; } actions.updateLead(l.id, { estagio: stage, lido: true, estagioManual: true }, `${stage === 'fechado' ? 'Fechado' : 'Perdido'}: ${t.trim()}`); toast(stage === 'fechado' ? 'Negócio fechado! Registre a venda no Financeiro.' : 'Registrado como perdido.'); onClose(); }}>Confirmar</button></>}>
      <Field label={stage === 'fechado' ? 'O que o cliente decidiu (escopo, valor, condição) *' : 'Motivo informado pelo cliente *'}><textarea value={t} onChange={(e) => setT(e.target.value)} autoFocus placeholder={stage === 'fechado' ? 'Ex.: fechou Site + CRM Profissional, 6 meses' : 'Ex.: vai esperar o próximo ano'} /></Field>
    </Modal>
  );
}

function NewLead({ onClose, onCreated }: { onClose: () => void; onCreated: (l: Lead) => void }) {
  const [f, setF] = useState({ empresa: '', contato: '', whatsapp: '', email: '', cidade: '', interesse: INTERESSES[0], origem: 'whatsapp' as Origin, valor: '', resumo: '' });
  const [paste, setPaste] = useState('');
  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v }));
  const parse = () => {
    const out: Record<string, string> = {};
    const respostas: { k: string; v: string }[] = [];
    paste.split(/\r?\n/).forEach((ln) => {
      const m = ln.match(/^[\s*•\-–]*([^:]{2,40}):\s*(.+)$/);
      if (!m) return;
      const k = m[1].trim().toLowerCase(), v = m[2].trim().replace(/\*/g, '');
      if (/(empresa|neg[óo]cio|nome do neg)/.test(k)) out.empresa = v;
      else if (/(contato|nome|cliente)/.test(k)) out.contato = v;
      else if (/(whats|telefone|celular)/.test(k)) out.whatsapp = v;
      else if (/e-?mail/.test(k)) out.email = v;
      else if (/(cidade)/.test(k)) out.cidade = v;
      else respostas.push({ k: m[1].trim(), v });
    });
    setF((x) => ({ ...x, ...out, resumo: x.resumo || respostas.map((r) => `${r.k}: ${r.v}`).join(' · ') }));
    (window as unknown as { __resp?: unknown }).__resp = respostas;
    toast('Mensagem lida! Confira os campos.');
  };
  const save = () => {
    if (!f.empresa.trim() && !f.contato.trim()) { toast('Coloque o nome da loja ou da pessoa.', 'erro'); return; }
    const resp = ((window as unknown as { __resp?: { k: string; v: string }[] }).__resp) || [];
    const { empresa, ...rest } = f;
    const l = actions.addLead({ ...rest, loja: empresa.trim(), contato: f.contato.trim(), valor: Number(String(f.valor).replace(/\./g, '').replace(',', '.')) || 0, respostas: resp });
    onCreated(l); toast('Lead cadastrado!');
  };
  return (
    <Modal title="Novo lead" onClose={onClose} wide foot={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn pri" onClick={save}><Ico n="check" s={16} /> Salvar lead</button></>}>
      <div className="card" style={{ background: 'var(--panel2)', boxShadow: 'none' }}>
        <b style={{ fontSize: 13 }}>Colar a mensagem do cliente (opcional)</b>
        <textarea className="inp" style={{ marginTop: 8, minHeight: 70 }} placeholder={'Cole aqui a mensagem do WhatsApp. Se tiver linhas como "Empresa: Padaria Sol" e "WhatsApp: 19 99999-0000", eu preencho os campos.'} value={paste} onChange={(e) => setPaste(e.target.value)} />
        <button className="btn sm" style={{ marginTop: 8 }} onClick={parse} disabled={!paste.trim()}><Ico n="spark" s={14} /> Preencher automaticamente</button>
      </div>
      <div className="grid2">
        <Field label="Loja ou empresa"><input value={f.empresa} onChange={(e) => set('empresa', e.target.value)} autoFocus /></Field>
        <Field label="Nome da pessoa"><input value={f.contato} onChange={(e) => set('contato', e.target.value)} /></Field>
        <Field label="WhatsApp"><input value={f.whatsapp} onChange={(e) => set('whatsapp', e.target.value)} placeholder="(19) 99999-0000" /></Field>
        <Field label="E-mail"><input value={f.email} onChange={(e) => set('email', e.target.value)} /></Field>
        <Field label="Cidade"><input value={f.cidade} onChange={(e) => set('cidade', e.target.value)} /></Field>
        <Field label="Valor estimado (R$)"><input value={f.valor} onChange={(e) => set('valor', e.target.value)} inputMode="decimal" /></Field>
        <Field label="O que ela quer"><select value={f.interesse} onChange={(e) => set('interesse', e.target.value)}>{INTERESSES.map((i) => <option key={i}>{i}</option>)}</select></Field>
        <Field label="De onde veio"><select value={f.origem} onChange={(e) => set('origem', e.target.value)}>{(Object.keys(ORIGINS) as Origin[]).map((o) => <option key={o} value={o}>{ORIGINS[o]}</option>)}</select></Field>
      </div>
      <Field label="Resumo da conversa"><textarea value={f.resumo} onChange={(e) => set('resumo', e.target.value)} placeholder="O que ela já contou? Qual a necessidade?" /></Field>
    </Modal>
  );
}

type WTab = 'conversa' | 'ficha' | 'historico' | 'reunioes';
type Fila = 'todos' | 'novos' | 'aguardando' | 'retorno';

/** Tela de atendimento do lead: fila à esquerda, conversa no meio, negócio e próximo passo à direita. */
function Workspace({ id, onClose, interest, sugestao, onDecide, onOpen, focusConv, filaInicial }: { id: string; onClose: () => void; interest: Map<string, Interesse>; sugestao: Map<string, Sugestao>; onDecide: (id: string, stage: 'fechado' | 'perdido') => void; onOpen: (id: string) => void; focusConv?: boolean; filaInicial?: Fila }) {
  const db = useDb();
  const { go } = useNav();
  const l = db.leads.find((x) => x.id === id);
  const it = interest.get(id);
  const sug = sugestao.get(id);
  const [tab, setTab] = useState<WTab>('conversa');
  const [note, setNote] = useState('');
  const [newMeeting, setNewMeeting] = useState(false);
  const [editInt, setEditInt] = useState(false);
  const [fila, setFila] = useState<Fila>(filaInicial || 'todos');
  const meetings = useLeadMeetings(id);
  const unread = useUnread();
  const ref = React.useRef<HTMLDivElement>(null);
  useEffect(() => { if (focusConv) setTab('conversa'); }, [focusConv]);
  useEffect(() => { if (l && !l.lido) actions.updateLead(id, { lido: true }); }, [id]); // eslint-disable-line
  useEffect(() => { const ids = unread.unread.filter((n) => n.link_id === id).map((n) => n.id); if (ids.length) void markRead(ids); }, [id, unread.unread.length]); // eslint-disable-line
  useEffect(() => {
    if (!l || !it || it.manual) return;
    const last = (l.interesseHist || [])[(l.interesseHist || []).length - 1];
    if (!last || asTemp(last.nivel) !== it.temp) actions.updateLead(id, { interesseHist: [...(l.interesseHist || []), { nivel: it.temp, motivo: it.motivo, sinais: [it.motivo], em: new Date().toISOString() }] });
  }, [id, it?.temp]); // eslint-disable-line
  // Esc fecha; foco volta para quem abriu
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.ov')) onClose(); };
    window.addEventListener('keydown', k); document.body.classList.add('noscroll'); ref.current?.focus({ preventScroll: true });
    return () => { window.removeEventListener('keydown', k); document.body.classList.remove('noscroll'); back?.focus?.({ preventScroll: true }); };
  }, []); // eslint-disable-line
  if (!l) return null;
  const u = (p: Partial<Lead>) => actions.updateLead(id, p);
  const idx = STAGES.findIndex((s) => s.id === l.estagio);
  const hoje = new Date().toISOString().slice(0, 10);
  const pend = pendenteDo(id, db.convs);
  const conv = pend || convOf(id);
  const aguardando = new Set(db.convs.filter((c) => c.awaiting === 'nos').map((c) => c.lead_id));
  const ativos = db.leads.filter((x) => !x.removido && x.estagio !== 'perdido');
  const contagem = { novos: ativos.filter((x) => !x.lido).length, aguardando: ativos.filter((x) => aguardando.has(x.id)).length, retorno: ativos.filter((x) => x.proximoContato && x.proximoContato <= hoje && x.estagio !== 'fechado').length, todos: ativos.length };
  const desde = (x: Lead) => pendenteDo(x.id, db.convs)?.awaiting_since || '';
  const prio = (x: Lead) => (aguardando.has(x.id) ? 0 : !x.lido ? 1 : x.proximoContato && x.proximoContato <= hoje ? 2 : interest.get(x.id)?.temp === 'quente' ? 3 : 4);
  const lista = ativos.filter((x) => fila === 'todos' || (fila === 'novos' ? !x.lido : fila === 'aguardando' ? aguardando.has(x.id) : x.proximoContato && x.proximoContato <= hoje && x.estagio !== 'fechado'))
    .sort((a, b) => prio(a) - prio(b) || (prio(a) === 0 ? desde(a).localeCompare(desde(b)) : b.updatedAt.localeCompare(a.updatedAt))).slice(0, 60);
  const prox = meetings.find((m) => m.status === 'agendada');
  const checks: [boolean, string][] = [
    [!!l.whatsapp, 'WhatsApp cadastrado'], [meetings.length > 0, prox ? `Reunião ${dataHoraBR(prox.starts_at)}` : 'Reunião feita ou marcada'],
    [!!l.propostaEnviadaEm, l.propostaEnviadaEm ? `Proposta enviada em ${dataBR(l.propostaEnviadaEm)}` : 'Proposta enviada'],
    [l.valor > 0, 'Valor estimado'], [!!l.proximoContato && l.proximoContato >= hoje, l.proximoContato ? `Retorno em ${dateBR(l.proximoContato)}` : 'Data de retorno'],
  ];
  const timeline = [
    ...l.notas.filter((n) => n.kind !== 'sistema').slice(-3).map((n) => ({ at: n.at, t: 'Anotação', d: n.text, ic: 'edit' })),
    ...meetings.slice(0, 2).map((m) => ({ at: m.starts_at, t: m.title, d: `${m.status === 'agendada' ? 'Agendada' : m.outcome ? OUTCOME[m.outcome].label : m.status}${m.next_step ? ' · ' + m.next_step : ''}`, ic: 'cal' })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 3);
  const remover = () => { if (confirm(`Remover ${l.empresa} dos leads? O contato, a conversa e as anotações continuam guardados, e ele não volta sozinho se mandar mensagem.`)) { actions.removeLead(id); toast('Removido dos leads. Para trazer de volta, use "Marcar como lead".'); } };
  const voltar = () => { actions.restoreLead(id); toast('Voltou para os leads.'); };

  return createPortal(
    <div className="ws" role="dialog" aria-modal="true" aria-label={`Atendimento: ${l.empresa}`} ref={ref} tabIndex={-1}>
      {/* fila */}
      <aside className="ws-q">
        <div className="ws-tiles">
          {([['aguardando', 'Aguardando', contagem.aguardando, 'chat'], ['novos', 'Novos', contagem.novos, 'inbox'], ['retorno', 'Retornos', contagem.retorno, 'clock'], ['todos', 'Todos', contagem.todos, 'users']] as const).map(([k, t, n, ic]) => (
            <button key={k} className={'ws-tile' + (fila === k ? ' on' : '')} onClick={() => setFila(k)} title={k === 'aguardando' ? 'Aguardando nossa resposta' : undefined}><span><Ico n={ic} s={14} /> {t}</span><b>{n}</b></button>))}
        </div>
        <div className="ws-ql">
          {lista.map((x) => { const xi = interest.get(x.id); const xp = pendenteDo(x.id, db.convs); return (
            <button key={x.id} className={'ws-qi' + (x.id === id ? ' on' : '')} onClick={() => onOpen(x.id)}>
              <div className="ws-qh"><LeadAvatar l={x} size={36} /><div><b>{nomeLead(x) || x.empresa}</b><small>{xp ? `Esperando há ${esperando(xp.awaiting_since)}` : x.loja || ORIGINS[x.origem]}</small></div>{xp ? <i className="dot" title="Aguardando nossa resposta" /> : !x.lido ? <i className="dot n" title="Novo" /> : null}</div>
              {xi && <div className="ws-qn"><Ico n="target" s={13} /><span>{xi.proximo}</span><em style={{ '--c': xi.cor } as React.CSSProperties}>{xi.rotulo}</em></div>}
            </button>); })}
          {!lista.length && <p className="mut center-pad">Nada aqui.</p>}
        </div>
      </aside>

      {/* centro */}
      <section className="ws-c">
        <header className="ws-h">
          <button className="ib ws-x" onClick={onClose} aria-label="Fechar atendimento"><Ico n="x" /></button>
          <LeadAvatar l={l} size={64} />
          <div className="ws-id">
            <LeadName l={l} tag="h2" />
            <p>{[l.loja, l.interesse, l.cidade].filter(Boolean).join(' · ') || ORIGINS[l.origem]}</p>
            <p className="mut">{[l.whatsapp && fmtPhone(l.whatsapp), l.email].filter(Boolean).join(' · ') || 'Sem contato cadastrado'}{l.waNome && l.contato && l.waNome !== l.contato ? ` · no WhatsApp: ${l.waNome}` : ''}</p>
          </div>
          <div className="ws-tags">
            {it && <button className="tchip-btn" onClick={() => setEditInt(true)} title="Corrigir a temperatura"><TempChip it={it} motivo={false} /></button>}
            <StageChip s={l.estagio} />
            {l.removido ? <button className="btn sm pri" onClick={voltar}><Ico n="plus" s={14} /> Marcar como lead</button>
              : <button className="btn sm" onClick={remover}><Ico n="x" s={14} /> Remover dos leads</button>}
          </div>
        </header>
        {l.removido && <div className="awaitbar cli"><Ico n="alert" s={15} /><span><b>Fora da lista de leads</b><small>O contato e a conversa continuam aqui. Mensagens novas não trazem de volta sozinhas.</small></span></div>}
        <div className="ws-acts">
          <button className="ws-act" title="Ligar" aria-label="Ligar" onClick={() => l.whatsapp ? api.open('tel:+55' + l.whatsapp.replace(/\D/g, '').replace(/^55/, '')) : toast('Cadastre o telefone primeiro.', 'erro')}><Ico n="phone" s={18} /></button>
          <button className="ws-act" title="Conversar" aria-label="Conversar" onClick={() => setTab('conversa')}><Ico n="chat" s={18} /></button>
          <button className="ws-act" title="E-mail" aria-label="E-mail" onClick={() => l.email ? api.open('mailto:' + l.email) : toast('Cadastre o e-mail primeiro.', 'erro')}><Ico n="mail" s={18} /></button>
          <button className="ws-act" title="Agendar reunião" aria-label="Agendar reunião" onClick={() => setNewMeeting(true)}><Ico n="cal" s={18} /></button>
          <button className="ws-act" title="Gerar apresentação" aria-label="Gerar apresentação" onClick={() => { const m = prox || meetings[0]; if (m) { onClose(); go('reunioes', 'apresentar:' + m.id); } else setNewMeeting(true); }}><Ico n="present" s={18} /></button>
          <button className="ws-act" title="Simular CRM" aria-label="Simular CRM" onClick={() => { onClose(); go('simulacao', `crm:${id}:`); }}><Ico n="money" s={18} /></button>
          <button className="ws-act" title="Proposta em PDF" aria-label="Proposta em PDF" onClick={() => { onClose(); go('docs', 'lead:' + id); }}><Ico n="file" s={18} /></button>
          <div className="seg ws-tabs" role="tablist">{([['conversa', 'Conversa'], ['ficha', 'Ficha'], ['historico', 'Histórico'], ['reunioes', `Reuniões${meetings.length ? ' (' + meetings.length + ')' : ''}`]] as [WTab, string][]).map(([k, t]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t}</button>)}</div>
        </div>

        {tab === 'conversa' && <div className="ws-conv">
          {conv && <AwaitBar c={conv} />}
          {timeline.length > 0 && <div className="ws-tl">{timeline.map((x, k) => <div key={k} className="ws-tli"><span className="ws-tld"><Ico n={x.ic} s={14} /><small>{dataBR(x.at).slice(0, 5)}</small></span><div><b>{x.t}</b><p>{x.d}</p></div></div>)}</div>}
          <Conversation lead={l} interest={it} full />
        </div>}

        {tab === 'ficha' && <div className="ws-pad stack">
          {(l.resumo || l.respostas.length > 0) && <div className="bot"><h4><Ico n="spark" s={16} /> O que já foi levantado</h4>{l.resumo && <p>{l.resumo}</p>}
            {l.respostas.length > 0 && <dl className="qa">{l.respostas.map((r, i) => <React.Fragment key={i}><dt>{r.k}</dt><dd>{r.v}</dd></React.Fragment>)}</dl>}</div>}
          <div className="grid2">
            <Field label="Nome da pessoa" hint={l.waNome ? `Nome no WhatsApp: ${l.waNome}` : undefined}><input value={l.contato} placeholder={l.waNome || ''} onChange={(e) => u({ contato: e.target.value })} /></Field>
            <Field label="Loja ou empresa"><input value={l.loja} onChange={(e) => u({ loja: e.target.value })} /></Field>
            <Field label="WhatsApp" hint={l.whatsapp ? fmtPhone(l.whatsapp) : 'Com DDD, ex.: 19 99999-0000'}><input value={l.whatsapp} inputMode="tel" onChange={(e) => u({ whatsapp: e.target.value })} /></Field>
            <Field label="E-mail"><input value={l.email} onChange={(e) => u({ email: e.target.value })} /></Field>
            <Field label="Cidade"><input value={l.cidade} onChange={(e) => u({ cidade: e.target.value })} /></Field>
            <Field label="O que quer"><select value={l.interesse} onChange={(e) => u({ interesse: e.target.value })}>{[...new Set([l.interesse, ...INTERESSES].filter(Boolean))].map((i) => <option key={i}>{i}</option>)}</select></Field>
            <Field label="Valor estimado (R$)"><input defaultValue={l.valor || ''} inputMode="decimal" onBlur={(e) => u({ valor: Number(e.target.value.replace(/\./g, '').replace(',', '.')) || 0 })} /></Field>
            <Field label="Próximo contato"><input type="date" value={l.proximoContato} onChange={(e) => u({ proximoContato: e.target.value })} /></Field>
          </div>
          <div className="row-between wrap" style={{ gap: 8 }}>
            {l.removido ? <button className="btn pri sm" onClick={voltar}><Ico n="plus" s={14} /> Marcar como lead</button>
              : <button className="btn sm" onClick={remover}><Ico n="x" s={14} /> Remover dos leads</button>}
            <button className="btn bad sm" onClick={() => { if (confirm(`Excluir o lead "${l.empresa}" para sempre? As mensagens ligadas a ele também são apagadas. Para só tirar da lista, use "Remover dos leads".`)) { actions.deleteLead(id); onClose(); toast('Lead excluído.'); } }}><Ico n="trash" s={14} /> Excluir para sempre</button>
          </div>
        </div>}

        {tab === 'historico' && <div className="ws-pad stack">
          <div className="needrow"><input className="inp" placeholder="Anotar algo da conversa…" value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && note.trim()) { actions.addNote(id, note.trim()); setNote(''); } }} /><button className="btn pri" onClick={() => { if (note.trim()) { actions.addNote(id, note.trim()); setNote(''); } }}>Anotar</button></div>
          <div className="tl">{[...l.notas].reverse().map((n) => <div key={n.id} className={'n' + (n.kind === 'sistema' ? ' s' : '')}><small>{dataHoraBR(n.at)}</small><span>{n.text}</span></div>)}</div>
          {(l.interesseHist || []).length > 0 && <details className="intcard" style={{ '--c': 'var(--p)' } as React.CSSProperties}><summary>Mudanças de temperatura</summary><ul>{[...(l.interesseHist || [])].reverse().slice(0, 10).map((h, k) => { const t = asTemp(h.nivel); return <li key={k}>{dataHoraBR(h.em)} · {t ? TEMP[t].rotulo : h.nivel} · {h.motivo}</li>; })}</ul></details>}
        </div>}

        {tab === 'reunioes' && <div className="ws-pad stack">
          <button className="btn pri" style={{ alignSelf: 'flex-start' }} onClick={() => setNewMeeting(true)}><Ico n="plus" s={15} /> Agendar reunião</button>
          {meetings.length ? <div className="list">{meetings.map((m) => <button key={m.id} className="li" onClick={() => { onClose(); go('reunioes', m.id); }}><div className="t"><b>{m.title}</b><span>{dataHoraBR(m.starts_at)} · {m.status === 'agendada' ? 'agendada' : m.status}{m.outcome ? ` · ${OUTCOME[m.outcome].label}` : ''}{m.next_step ? ` · ${m.next_step}` : ''}</span></div><Ico n="arrow" s={14} /></button>)}</div> : <Empty icon="cal" title="Nenhuma reunião" text="Agende a demonstração e gere a apresentação a partir dela." />}
        </div>}
      </section>

      {/* negócio e próximo passo */}
      <aside className="ws-r">
        <div className="ws-deal">
          <div className="ws-dh"><b>{l.interesse || 'Negócio'}</b></div>
          <small>Etapa {l.estagioManual ? '(escolhida pela equipe)' : '(automática)'}</small>
          <div className="ws-stages">{STAGES.map((st, i) => <button key={st.id} className={(l.estagio === st.id ? 'on ' : '') + (i < idx && l.estagio !== 'perdido' ? 'done' : '')} onClick={() => (st.id === 'fechado' || st.id === 'perdido') && l.estagio !== st.id ? onDecide(id, st.id) : actions.moveLead(id, st.id)} title={st.hint}>{st.label}</button>)}</div>
          {sug && <SugestaoBar l={l} s={sug} onDecide={onDecide} />}
          <small>Temperatura</small>
          {it ? <div className="ws-temp"><TempChip it={it} /><button className="btn gh sm" onClick={() => setEditInt(true)}><Ico n="edit" s={13} /> {it.manual ? 'Alterar' : 'Corrigir'}</button></div> : <p className="mut">Lendo a conversa…</p>}
          <small>Valor estimado</small>
          <strong>{l.valor ? brl(l.valor) : '—'}</strong>
          <ul className="ws-checks">
            {checks.map(([okk, t]) => <li key={t} className={okk ? 'ok' : ''}><i><Ico n={okk ? 'check' : 'x'} s={11} w={3} /></i>{t}</li>)}
          </ul>
        </div>
        <div className="ws-task">
          <b>Próximo passo</b>
          <p>{it ? it.proximo.replace(/^./, (c) => c.toUpperCase()) : 'Fazer o primeiro contato'}</p>
          <Field label="Retorno em"><input type="date" value={l.proximoContato} onChange={(e) => u({ proximoContato: e.target.value })} /></Field>
          <div className="ws-tb">
            <button className="btn" onClick={() => setTab('conversa')}><Ico n="send" s={15} /> Mensagem</button>
            <button className="btn" onClick={() => { actions.addNote(id, `Feito: ${it?.proximo || 'contato'}`); u({ proximoContato: '' }); toast('Registrado no histórico.'); }}><Ico n="check" s={15} /> Feito</button>
          </div>
        </div>
      </aside>
      {newMeeting && <NewMeeting leadId={id} onClose={() => setNewMeeting(false)} onCreated={(mid) => { setNewMeeting(false); onClose(); go('reunioes', mid); }} />}
      {editInt && it && <TempEdit l={l} it={it} onClose={() => setEditInt(false)} />}
    </div>, document.body);
}

type Vista = 'ativos' | 'aguardando' | 'removidos';
export default function Leads() {
  const db = useDb();
  const { arg, clearArg } = useNav();
  const [mode, setMode] = useState<'quadro' | 'lista'>('quadro');
  const [q, setQ] = useState('');
  const [orig, setOrig] = useState<string>('todos');
  const [vista, setVista] = useState<Vista>('ativos');
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<Stage | null>(null);
  const [decide, setDecide] = useState<{ id: string; stage: 'fechado' | 'perdido' } | null>(null);
  const [conv, setConv] = useState(false);
  const [filaIni, setFilaIni] = useState<Fila | undefined>(undefined);
  const { interest, sugestao } = useLeadInsights(db.leads);
  useEffect(() => {
    if (arg === 'novo') { setCreating(true); clearArg(); }
    else if (arg === 'fila:aguardando') { setVista('aguardando'); clearArg(); }
    else if (arg?.startsWith('conversa:')) { setOpen(arg.slice(9)); setConv(true); setFilaIni('aguardando'); clearArg(); }
    else if (arg && !arg.includes(':')) { setOpen(arg); clearArg(); }
  }, [arg]); // eslint-disable-line
  const moveTo = (id: string, st: Stage) => { const l = db.leads.find((x) => x.id === id); if ((st === 'fechado' || st === 'perdido') && l && l.estagio !== st) setDecide({ id, stage: st }); else actions.moveLead(id, st); };
  const onDecide = (lid: string, stage: 'fechado' | 'perdido') => setDecide({ id: lid, stage });
  const abrir = (id: string) => { setConv(true); setFilaIni(undefined); setOpen(id); };

  const pend = useMemo(() => {
    const m = new Map<string, Conv>();
    db.leads.forEach((l) => { const c = pendenteDo(l.id, db.convs); if (c) m.set(l.id, c); });
    return m;
  }, [db.leads, db.convs]);
  const contagem: Record<Vista, number> = { ativos: db.leads.filter((l) => !l.removido).length, aguardando: db.leads.filter((l) => !l.removido && pend.has(l.id)).length, removidos: db.leads.filter((l) => l.removido).length };
  const list = useMemo(() => db.leads.filter((l) => (vista === 'removidos' ? l.removido : !l.removido && (vista !== 'aguardando' || pend.has(l.id)))
    && (orig === 'todos' || l.origem === orig)
    && (!q || (l.empresa + l.loja + l.contato + (l.waNome || '') + l.whatsapp + l.interesse + l.resumo).toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (vista === 'aguardando' ? (pend.get(a.id)?.awaiting_since || '').localeCompare(pend.get(b.id)?.awaiting_since || '') : 0)), [db.leads, q, orig, vista, pend]);
  const total = list.filter((l) => !['fechado', 'perdido'].includes(l.estagio)).reduce((s, l) => s + l.valor, 0);
  const card = (l: Lead, onDrag?: (id: string | null) => void) => <LeadCard key={l.id} l={l} it={interest.get(l.id)} sug={sugestao.get(l.id)} conv={pend.get(l.id) || convOf(l.id)} onOpen={() => abrir(l.id)} onDrag={onDrag} onDecide={onDecide} />;
  const quadro = vista === 'ativos' && mode === 'quadro';

  return (
    <>
      <div className="ph">
        <div><h1>Leads</h1><p>{list.length} contato(s){vista !== 'removidos' ? ` · ${brl(total)} em negociação` : ' fora da lista de leads'}</p></div>
        <div className="acts">
          <label className="search"><Ico n="search" s={16} /><input placeholder="Buscar nome, loja, telefone…" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <select className="inp" style={{ width: 170 }} value={orig} onChange={(e) => setOrig(e.target.value)} aria-label="Filtrar por origem"><option value="todos">Todas as origens</option>{(Object.keys(ORIGINS) as Origin[]).map((o) => <option key={o} value={o}>{ORIGINS[o]}</option>)}</select>
          <div className="seg"><button className={mode === 'quadro' ? 'on' : ''} onClick={() => setMode('quadro')}><Ico n="grid" s={14} />Quadro</button><button className={mode === 'lista' ? 'on' : ''} onClick={() => setMode('lista')}><Ico n="list" s={14} />Lista</button></div>
          <button className="btn pri" onClick={() => setCreating(true)}><Ico n="plus" s={16} /> Novo lead</button>
        </div>
      </div>
      <div className="kfilter" style={{ marginBottom: 12 }} role="tablist" aria-label="Quais leads mostrar">
        {([['ativos', 'Leads'], ['aguardando', 'Aguardando nossa resposta'], ['removidos', 'Removidos']] as [Vista, string][]).map(([k, t]) => <button key={k} role="tab" aria-selected={vista === k} className={'kf' + (vista === k ? ' on' : '')} onClick={() => setVista(k)}>{t}{contagem[k] > 0 && <span className={'bdg sm' + (k === 'aguardando' ? ' hot' : '')}>{contagem[k]}</span>}</button>)}
      </div>
      {quadro ? (
        <div className="board">
          {STAGES.map((s) => {
            const ls = list.filter((l) => l.estagio === s.id);
            return (
              <div key={s.id} className={'lane' + (over === s.id ? ' over' : '')} style={{ ['--c' as string]: STAGE_COLOR[s.id] }}
                onDragOver={(e) => { e.preventDefault(); setOver(s.id); }} onDragLeave={() => setOver((o) => (o === s.id ? null : o))}
                onDrop={(e) => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain') || drag; if (id) moveTo(id, s.id); setOver(null); setDrag(null); }}>
                <h4><i />{s.label}<em>{ls.length}</em></h4>
                {ls.map((l) => card(l, setDrag))}
                {!ls.length && <small style={{ color: 'var(--mut)', textAlign: 'center', padding: '18px 6px' }}>{s.hint}</small>}
              </div>
            );
          })}
        </div>
      ) : mode === 'quadro' ? (
        list.length ? <div className="lead-grid">{list.map((l) => card(l))}</div>
          : <Empty icon={vista === 'removidos' ? 'box' : 'check'} title={vista === 'removidos' ? 'Nenhum lead removido' : 'Ninguém esperando por nós'} text={vista === 'removidos' ? 'Quem você remover dos leads aparece aqui, com a conversa guardada, para trazer de volta quando quiser.' : 'Quando um lead mandar uma mensagem que pede resposta, ele aparece aqui.'} />
      ) : (
        <div className="card" style={{ padding: 6, overflow: 'auto' }}>
          {list.length ? (
            <table className="tb"><thead><tr><th>Lead</th><th>Temperatura</th><th>Etapa</th><th>Resposta</th><th>Valor</th><th>Chegou</th><th></th></tr></thead><tbody>
              {list.map((l) => { const it = interest.get(l.id); return <tr key={l.id} className="r" onClick={() => abrir(l.id)}>
                <td><LeadIdent l={l} size={34} /></td>
                <td>{it ? <TempChip it={it} /> : '—'}</td>
                <td><StageSelect l={l} onDecide={onDecide} /></td>
                <td><AwaitChip c={pend.get(l.id) || convOf(l.id)} /></td>
                <td>{l.valor ? brl(l.valor) : '—'}</td><td>{ago(l.createdAt)}</td>
                <td onClick={(e) => e.stopPropagation()}>{l.removido ? <button className="btn sm" onClick={() => { actions.restoreLead(l.id); toast('Voltou para os leads.'); }}>Marcar como lead</button> : <button className="btn gh sm" onClick={() => { if (confirm(`Remover ${l.empresa} dos leads? O contato e a conversa continuam guardados.`)) { actions.removeLead(l.id); toast('Removido dos leads.'); } }}>Remover dos leads</button>}</td>
              </tr>; })}
            </tbody></table>
          ) : <Empty icon="inbox" title="Nenhum lead encontrado" text="Cadastre um lead ou aguarde os pedidos que chegam do site e do WhatsApp." action={<button className="btn pri" onClick={() => setCreating(true)}><Ico n="plus" s={16} /> Novo lead</button>} />}
        </div>
      )}
      {open && <Workspace id={open} interest={interest} sugestao={sugestao} focusConv={conv} filaInicial={filaIni} onOpen={(x) => { setConv(true); setOpen(x); }} onClose={() => { setOpen(null); setConv(false); }} onDecide={onDecide} />}
      {decide && db.leads.find((x) => x.id === decide.id) && <DecisionModal l={db.leads.find((x) => x.id === decide.id)!} stage={decide.stage} onClose={() => setDecide(null)} />}
      {creating && <NewLead onClose={() => setCreating(false)} onCreated={(l) => { setCreating(false); setOpen(l.id); }} />}
    </>
  );
}
