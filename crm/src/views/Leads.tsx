import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Avatar, Drawer, Empty, Field, Meter, Modal } from '../components';
import { Ico } from '../icons';
import { useNav } from '../App';
import { actions, heat, toast, useDb } from '../lib/store';
import { api } from '../lib/api';
import { ORIGINS, STAGES, type Lead, type Origin, type Stage } from '../types';
import { ago, brl, dateBR, fmtPhone, waLink } from '../lib/util';
import { useInterest } from '../lib/leadsignals';
import { frase, NIVEL, type Interesse, type Nivel } from '../lib/interest';
import { markRead, useUnread } from '../lib/live';
import { dataBR, dataHoraBR } from '../lib/tz';
import { NewMeeting, OUTCOME, useLeadMeetings } from './Meetings';
import Conversation from './Conversation';
import { useAuth } from '../lib/auth';

const STAGE_COLOR: Record<Stage, string> = { novo: '#7e3bed', conversando: '#3b82f6', proposta: '#e0a100', negociacao: '#ff7a1a', fechado: '#1f9d6b', perdido: '#8a8794' };
const INTERESSES = ['Site institucional', 'Landing page', 'Cardápio e delivery', 'Loja online', 'Sistema / CRM', 'Automação', 'Outro'];

function LeadCard({ l, onOpen, onDrag, it }: { l: Lead; onOpen: () => void; onDrag: (id: string | null) => void; it?: Interesse }) {
  const h = heat(l);
  return (
    <div className={'lead' + (!l.lido ? ' novo-n' : '')} draggable onDragStart={(e) => { e.dataTransfer.setData('text/plain', l.id); e.dataTransfer.effectAllowed = 'move'; onDrag(l.id); }} onDragEnd={() => onDrag(null)} onClick={onOpen} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen()}>
      <div className="top"><Avatar name={l.empresa} size={34} /><div style={{ minWidth: 0 }}><b>{l.empresa}</b><br /><small>{l.interesse || ORIGINS[l.origem]}</small></div></div>
      {it && <InterestChip it={it} />}
      {l.resumo && <small style={{ lineHeight: 1.4, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{l.resumo}</small>}
      <Meter value={h.score} color={h.color} />
      <div className="row"><span style={{ color: h.color, fontWeight: 700 }}>{h.label}</span><span>{l.valor ? brl(l.valor) : ago(l.createdAt)}</span></div>
    </div>
  );
}

export function InterestChip({ it, full }: { it: Interesse; full?: boolean }) {
  const n = NIVEL[it.nivel];
  return <span className={'ichip' + (full ? ' full' : '')} style={{ '--c': n.cor } as React.CSSProperties} title={frase(it)}><Ico n={n.icone} s={12} />{full ? frase(it) : `${it.rotulo} · ${it.proximo}`}{it.travado && <Ico n="lock" s={11} />}</span>;
}

/** Fechar ou perder um negócio exige registrar a decisão. */
function DecisionModal({ l, stage, onClose }: { l: Lead; stage: 'fechado' | 'perdido'; onClose: () => void }) {
  const [t, setT] = useState('');
  return (
    <Modal title={stage === 'fechado' ? `Fechar negócio: ${l.empresa}` : `Marcar como perdido: ${l.empresa}`} onClose={onClose} foot={<><button className="btn" onClick={onClose}>Cancelar</button><button className={'btn ' + (stage === 'fechado' ? 'pri' : 'bad')} onClick={() => { if (t.trim().length < 5) { toast('Escreva a decisão do cliente (pelo menos uma frase).', 'erro'); return; } actions.updateLead(l.id, { estagio: stage, lido: true }, `${stage === 'fechado' ? 'Fechado' : 'Perdido'}: ${t.trim()}`); toast(stage === 'fechado' ? 'Negócio fechado! Registre a venda no Financeiro.' : 'Registrado como perdido.'); onClose(); }}>Confirmar</button></>}>
      <Field label={stage === 'fechado' ? 'O que o cliente decidiu (escopo, valor, condição) *' : 'Motivo informado pelo cliente *'}><textarea value={t} onChange={(e) => setT(e.target.value)} autoFocus placeholder={stage === 'fechado' ? 'Ex.: fechou Site + CRM Profissional, 6 meses' : 'Ex.: vai esperar o próximo ano'} /></Field>
    </Modal>
  );
}

function InterestEdit({ l, it, onClose }: { l: Lead; it: Interesse; onClose: () => void }) {
  const { profile: me } = useAuth();
  const [f, setF] = useState({ nivel: it.nivel, motivo: it.motivo, proximo: it.proximo, travado: true });
  return (
    <Modal title="Corrigir interesse" onClose={onClose} foot={<>{l.interesseManual && <button className="btn" style={{ marginRight: 'auto' }} onClick={() => { actions.updateLead(l.id, { interesseManual: null }, 'Interesse voltou para o automático'); onClose(); }}>Voltar ao automático</button>}<button className="btn" onClick={onClose}>Cancelar</button><button className="btn pri" onClick={() => { actions.updateLead(l.id, { interesseManual: { ...f, em: new Date().toISOString(), por: me?.name || '' } }, `Interesse definido à mão: ${NIVEL[f.nivel].rotulo} · ${f.motivo}`); toast('Interesse atualizado.'); onClose(); }}>Salvar</button></>}>
      <Field label="Classificação"><select value={f.nivel} onChange={(e) => setF({ ...f, nivel: e.target.value as Nivel })}>{(Object.keys(NIVEL) as Nivel[]).map((n) => <option key={n} value={n}>{NIVEL[n].rotulo}</option>)}</select></Field>
      <Field label="Por quê"><input value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} /></Field>
      <Field label="Próximo passo"><input value={f.proximo} onChange={(e) => setF({ ...f, proximo: e.target.value })} /></Field>
      <label className="check"><input type="checkbox" checked={f.travado} onChange={(e) => setF({ ...f, travado: e.target.checked })} /><span><b>Travar esta decisão</b><small>O automático não muda enquanto estiver travado.</small></span></label>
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
    if (!f.empresa.trim()) { toast('Coloque o nome da empresa.', 'erro'); return; }
    const resp = ((window as unknown as { __resp?: { k: string; v: string }[] }).__resp) || [];
    const l = actions.addLead({ ...f, valor: Number(String(f.valor).replace(/\./g, '').replace(',', '.')) || 0, respostas: resp });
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
        <Field label="Empresa ou negócio *"><input value={f.empresa} onChange={(e) => set('empresa', e.target.value)} autoFocus /></Field>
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

/** Tela de atendimento do lead: fila à esquerda, conversa no meio, negócio e próximo passo à direita. */
function Workspace({ id, onClose, interest, onDecide, onOpen, focusConv }: { id: string; onClose: () => void; interest: Map<string, Interesse>; onDecide: (id: string, stage: 'fechado' | 'perdido') => void; onOpen: (id: string) => void; focusConv?: boolean }) {
  const db = useDb();
  const { go } = useNav();
  const l = db.leads.find((x) => x.id === id);
  const it = interest.get(id);
  const [tab, setTab] = useState<WTab>('conversa');
  const [note, setNote] = useState('');
  const [newMeeting, setNewMeeting] = useState(false);
  const [editInt, setEditInt] = useState(false);
  const [fila, setFila] = useState<'todos' | 'novos' | 'msgs' | 'retorno'>('todos');
  const meetings = useLeadMeetings(id);
  const unread = useUnread();
  const ref = React.useRef<HTMLDivElement>(null);
  useEffect(() => { if (focusConv) setTab('conversa'); }, [focusConv]);
  useEffect(() => { if (l && !l.lido) actions.updateLead(id, { lido: true }); }, [id]); // eslint-disable-line
  useEffect(() => { const ids = unread.unread.filter((n) => n.link_id === id).map((n) => n.id); if (ids.length) void markRead(ids); }, [id, unread.unread.length]); // eslint-disable-line
  useEffect(() => {
    if (!l || !it || it.travado) return;
    const last = (l.interesseHist || [])[(l.interesseHist || []).length - 1];
    if (!last || last.nivel !== it.nivel) actions.updateLead(id, { interesseHist: [...(l.interesseHist || []), { nivel: it.nivel, motivo: it.motivo, sinais: it.sinais.map((x) => x.texto), em: new Date().toISOString() }] });
  }, [id, it?.nivel]); // eslint-disable-line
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
  const unreadLeads = new Set(unread.unread.filter((n) => n.area === 'inbox' || n.link_type === 'conversa').map((n) => n.link_id));
  const ativos = db.leads.filter((x) => x.estagio !== 'perdido');
  const contagem = { novos: ativos.filter((x) => !x.lido).length, msgs: ativos.filter((x) => unreadLeads.has(x.id)).length, retorno: ativos.filter((x) => x.proximoContato && x.proximoContato <= hoje && x.estagio !== 'fechado').length, todos: ativos.length };
  const prio = (x: Lead) => (unreadLeads.has(x.id) ? 0 : !x.lido ? 1 : x.proximoContato && x.proximoContato <= hoje ? 2 : interest.get(x.id)?.nivel === 'alto' ? 3 : 4);
  const lista = ativos.filter((x) => fila === 'todos' || (fila === 'novos' ? !x.lido : fila === 'msgs' ? unreadLeads.has(x.id) : x.proximoContato && x.proximoContato <= hoje && x.estagio !== 'fechado'))
    .sort((a, b) => prio(a) - prio(b) || b.updatedAt.localeCompare(a.updatedAt)).slice(0, 60);
  const prox = meetings.find((m) => m.status === 'agendada');
  const sinaisOk = it ? it.sinais.map((x) => x.texto) : [];
  const checks: [boolean, string][] = [
    [!!l.whatsapp, 'WhatsApp cadastrado'], [meetings.length > 0, prox ? `Reunião ${dataHoraBR(prox.starts_at)}` : 'Reunião feita ou marcada'],
    [l.valor > 0, 'Valor estimado'], [!!l.proximoContato && l.proximoContato >= hoje, l.proximoContato ? `Retorno em ${dateBR(l.proximoContato)}` : 'Data de retorno'],
  ];
  const timeline = [
    ...l.notas.filter((n) => n.kind !== 'sistema').slice(-3).map((n) => ({ at: n.at, t: 'Anotação', d: n.text, ic: 'edit' })),
    ...meetings.slice(0, 2).map((m) => ({ at: m.starts_at, t: m.title, d: `${m.status === 'agendada' ? 'Agendada' : m.outcome ? OUTCOME[m.outcome].label : m.status}${m.next_step ? ' · ' + m.next_step : ''}`, ic: 'cal' })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 3);

  return createPortal(
    <div className="ws" role="dialog" aria-modal="true" aria-label={`Atendimento: ${l.empresa}`} ref={ref} tabIndex={-1}>
      {/* fila */}
      <aside className="ws-q">
        <div className="ws-tiles">
          {([['novos', 'Novos', contagem.novos, 'inbox'], ['msgs', 'Mensagens', contagem.msgs, 'chat'], ['retorno', 'Retornos', contagem.retorno, 'clock'], ['todos', 'Todos', contagem.todos, 'users']] as const).map(([k, t, n, ic]) => (
            <button key={k} className={'ws-tile' + (fila === k ? ' on' : '')} onClick={() => setFila(k)}><span><Ico n={ic} s={14} /> {t}</span><b>{n}</b></button>))}
        </div>
        <div className="ws-ql">
          {lista.map((x) => { const xi = interest.get(x.id); return (
            <button key={x.id} className={'ws-qi' + (x.id === id ? ' on' : '')} onClick={() => onOpen(x.id)}>
              <div className="ws-qh"><Avatar name={x.empresa} size={36} /><div><b>{x.empresa}</b><small>{x.contato || ORIGINS[x.origem]}</small></div>{unreadLeads.has(x.id) ? <i className="dot" title="Mensagem não lida" /> : !x.lido ? <i className="dot n" title="Novo" /> : null}</div>
              {xi && <div className="ws-qn"><Ico n="target" s={13} /><span>{xi.proximo}</span><em style={{ '--c': NIVEL[xi.nivel].cor } as React.CSSProperties}>{xi.rotulo.replace('Interesse ', '')}</em></div>}
            </button>); })}
          {!lista.length && <p className="mut center-pad">Nada aqui.</p>}
        </div>
      </aside>

      {/* centro */}
      <section className="ws-c">
        <header className="ws-h">
          <button className="ib ws-x" onClick={onClose} aria-label="Fechar atendimento"><Ico n="x" /></button>
          <Avatar name={l.empresa} size={64} />
          <div className="ws-id">
            <h2>{l.empresa}</h2>
            <p>{[l.contato, l.interesse, l.cidade].filter(Boolean).join(' · ') || ORIGINS[l.origem]}</p>
            <p className="mut">{[l.whatsapp && fmtPhone(l.whatsapp), l.email].filter(Boolean).join(' · ') || 'Sem contato cadastrado'}</p>
          </div>
          {it && <div className="ws-tags"><span className="ichip" style={{ '--c': NIVEL[it.nivel].cor } as React.CSSProperties}><Ico n={NIVEL[it.nivel].icone} s={12} />{it.rotulo}</span><span className="chip" style={{ background: `color-mix(in srgb,${STAGE_COLOR[l.estagio]} 18%,transparent)`, color: STAGE_COLOR[l.estagio] }}>{STAGES[idx]?.label}</span></div>}
        </header>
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
          {timeline.length > 0 && <div className="ws-tl">{timeline.map((x, k) => <div key={k} className="ws-tli"><span className="ws-tld"><Ico n={x.ic} s={14} /><small>{dataBR(x.at).slice(0, 5)}</small></span><div><b>{x.t}</b><p>{x.d}</p></div></div>)}</div>}
          <Conversation lead={l} interest={it} full />
        </div>}

        {tab === 'ficha' && <div className="ws-pad stack">
          {(l.resumo || l.respostas.length > 0) && <div className="bot"><h4><Ico n="spark" s={16} /> O que o site já levantou</h4>{l.resumo && <p>{l.resumo}</p>}
            {l.respostas.length > 0 && <dl className="qa">{l.respostas.map((r, i) => <React.Fragment key={i}><dt>{r.k}</dt><dd>{r.v}</dd></React.Fragment>)}</dl>}</div>}
          <div className="grid2">
            <Field label="Empresa"><input value={l.empresa} onChange={(e) => u({ empresa: e.target.value })} /></Field>
            <Field label="Nome da pessoa"><input value={l.contato} onChange={(e) => u({ contato: e.target.value })} /></Field>
            <Field label="WhatsApp" hint={l.whatsapp ? fmtPhone(l.whatsapp) : 'Com DDD, ex.: 19 99999-0000'}><input value={l.whatsapp} inputMode="tel" onChange={(e) => u({ whatsapp: e.target.value })} /></Field>
            <Field label="E-mail"><input value={l.email} onChange={(e) => u({ email: e.target.value })} /></Field>
            <Field label="Cidade"><input value={l.cidade} onChange={(e) => u({ cidade: e.target.value })} /></Field>
            <Field label="O que quer"><select value={l.interesse} onChange={(e) => u({ interesse: e.target.value })}>{[...new Set([l.interesse, ...INTERESSES].filter(Boolean))].map((i) => <option key={i}>{i}</option>)}</select></Field>
            <Field label="Valor estimado (R$)"><input defaultValue={l.valor || ''} inputMode="decimal" onBlur={(e) => u({ valor: Number(e.target.value.replace(/\./g, '').replace(',', '.')) || 0 })} /></Field>
            <Field label="Próximo contato"><input type="date" value={l.proximoContato} onChange={(e) => u({ proximoContato: e.target.value })} /></Field>
          </div>
          <button className="btn bad sm" style={{ alignSelf: 'flex-start' }} onClick={() => { if (confirm(`Excluir o lead "${l.empresa}"? Isso não dá para desfazer.`)) { actions.deleteLead(id); onClose(); toast('Lead excluído.'); } }}><Ico n="trash" s={14} /> Excluir lead</button>
        </div>}

        {tab === 'historico' && <div className="ws-pad stack">
          <div className="needrow"><input className="inp" placeholder="Anotar algo da conversa…" value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && note.trim()) { actions.addNote(id, note.trim()); setNote(''); } }} /><button className="btn pri" onClick={() => { if (note.trim()) { actions.addNote(id, note.trim()); setNote(''); } }}>Anotar</button></div>
          <div className="tl">{[...l.notas].reverse().map((n) => <div key={n.id} className={'n' + (n.kind === 'sistema' ? ' s' : '')}><small>{dataHoraBR(n.at)}</small><span>{n.text}</span></div>)}</div>
          {(l.interesseHist || []).length > 0 && <details className="intcard" style={{ '--c': 'var(--p)' } as React.CSSProperties}><summary>Mudanças de interesse</summary><ul>{[...(l.interesseHist || [])].reverse().slice(0, 10).map((h, k) => <li key={k}>{dataHoraBR(h.em)} · {NIVEL[h.nivel as Nivel]?.rotulo || h.nivel} · {h.sinais.join('; ') || h.motivo}</li>)}</ul></details>}
        </div>}

        {tab === 'reunioes' && <div className="ws-pad stack">
          <button className="btn pri" style={{ alignSelf: 'flex-start' }} onClick={() => setNewMeeting(true)}><Ico n="plus" s={15} /> Agendar reunião</button>
          {meetings.length ? <div className="list">{meetings.map((m) => <button key={m.id} className="li" onClick={() => { onClose(); go('reunioes', m.id); }}><div className="t"><b>{m.title}</b><span>{dataHoraBR(m.starts_at)} · {m.status === 'agendada' ? 'agendada' : m.status}{m.outcome ? ` · ${OUTCOME[m.outcome].label}` : ''}{m.next_step ? ` · ${m.next_step}` : ''}</span></div><Ico n="arrow" s={14} /></button>)}</div> : <Empty icon="cal" title="Nenhuma reunião" text="Agende a demonstração e gere a apresentação a partir dela." />}
        </div>}
      </section>

      {/* negócio e próximo passo */}
      <aside className="ws-r">
        <div className="ws-deal">
          <div className="ws-dh"><b>{l.interesse || 'Negócio'}</b>{it && <button className="ib sm" onClick={() => setEditInt(true)} aria-label="Corrigir interesse" title="Corrigir interesse"><Ico n="edit" s={14} /></button>}</div>
          <div className="ws-stages">{STAGES.map((st, i) => <button key={st.id} className={(l.estagio === st.id ? 'on ' : '') + (i < idx && l.estagio !== 'perdido' ? 'done' : '')} onClick={() => (st.id === 'fechado' || st.id === 'perdido') && l.estagio !== st.id ? onDecide(id, st.id) : actions.moveLead(id, st.id)} title={st.hint}>{st.label}</button>)}</div>
          <small>Valor estimado</small>
          <strong>{l.valor ? brl(l.valor) : '—'}</strong>
          {it && <p className="ws-why">{it.motivo}{it.travado ? ' (definido à mão)' : ''}</p>}
          <ul className="ws-checks">
            {checks.map(([okk, t]) => <li key={t} className={okk ? 'ok' : ''}><i><Ico n={okk ? 'check' : 'x'} s={11} w={3} /></i>{t}</li>)}
            {sinaisOk.slice(0, 2).map((t) => <li key={t} className="ok"><i><Ico n="check" s={11} w={3} /></i>{t}</li>)}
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
      {editInt && it && <InterestEdit l={l} it={it} onClose={() => setEditInt(false)} />}
    </div>, document.body);
}

export default function Leads() {
  const db = useDb();
  const { arg, clearArg } = useNav();
  const [mode, setMode] = useState<'quadro' | 'lista'>('quadro');
  const [q, setQ] = useState('');
  const [orig, setOrig] = useState<string>('todos');
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<Stage | null>(null);
  const [decide, setDecide] = useState<{ id: string; stage: 'fechado' | 'perdido' } | null>(null);
  const [conv, setConv] = useState(false);
  const interest = useInterest(db.leads);
  useEffect(() => { if (arg === 'novo') { setCreating(true); clearArg(); } else if (arg?.startsWith('conversa:')) { setOpen(arg.slice(9)); setConv(true); clearArg(); } else if (arg && !arg.includes(':')) { setOpen(arg); clearArg(); } }, [arg]); // eslint-disable-line
  const moveTo = (id: string, st: Stage) => { const l = db.leads.find((x) => x.id === id); if ((st === 'fechado' || st === 'perdido') && l && l.estagio !== st) setDecide({ id, stage: st }); else actions.moveLead(id, st); };

  const list = useMemo(() => db.leads.filter((l) => (orig === 'todos' || l.origem === orig) && (!q || (l.empresa + l.contato + l.interesse + l.resumo).toLowerCase().includes(q.toLowerCase()))), [db.leads, q, orig]);
  const total = list.filter((l) => !['fechado', 'perdido'].includes(l.estagio)).reduce((s, l) => s + l.valor, 0);

  return (
    <>
      <div className="ph">
        <div><h1>Leads</h1><p>{list.length} contato(s) · {brl(total)} em negociação</p></div>
        <div className="acts">
          <label className="search"><Ico n="search" s={16} /><input placeholder="Buscar empresa, nome…" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <select className="inp" style={{ width: 170 }} value={orig} onChange={(e) => setOrig(e.target.value)} aria-label="Filtrar por origem"><option value="todos">Todas as origens</option>{(Object.keys(ORIGINS) as Origin[]).map((o) => <option key={o} value={o}>{ORIGINS[o]}</option>)}</select>
          <div className="seg"><button className={mode === 'quadro' ? 'on' : ''} onClick={() => setMode('quadro')}><Ico n="grid" s={14} />Quadro</button><button className={mode === 'lista' ? 'on' : ''} onClick={() => setMode('lista')}><Ico n="list" s={14} />Lista</button></div>
          <button className="btn pri" onClick={() => setCreating(true)}><Ico n="plus" s={16} /> Novo lead</button>
        </div>
      </div>
      {mode === 'quadro' ? (
        <div className="board">
          {STAGES.map((s) => {
            const ls = list.filter((l) => l.estagio === s.id);
            return (
              <div key={s.id} className={'lane' + (over === s.id ? ' over' : '')} style={{ ['--c' as string]: STAGE_COLOR[s.id] }}
                onDragOver={(e) => { e.preventDefault(); setOver(s.id); }} onDragLeave={() => setOver((o) => (o === s.id ? null : o))}
                onDrop={(e) => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain') || drag; if (id) moveTo(id, s.id); setOver(null); setDrag(null); }}>
                <h4><i />{s.label}<em>{ls.length}</em></h4>
                {ls.map((l) => <LeadCard key={l.id} l={l} it={interest.get(l.id)} onOpen={() => { setConv(false); setOpen(l.id); }} onDrag={setDrag} />)}
                {!ls.length && <small style={{ color: 'var(--mut)', textAlign: 'center', padding: '18px 6px' }}>{s.hint}</small>}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="card" style={{ padding: 6, overflow: 'auto' }}>
          {list.length ? (
            <table className="tb"><thead><tr><th>Empresa</th><th>Quer</th><th>Etapa</th><th>Interesse e próximo passo</th><th>Valor</th><th>Chegou</th></tr></thead><tbody>
              {list.map((l) => { const h = heat(l); return <tr key={l.id} className="r" onClick={() => setOpen(l.id)}><td><div style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Avatar name={l.empresa} size={32} /><div><b>{l.empresa}</b><br /><small style={{ color: 'var(--mut)' }}>{l.contato || '—'}</small></div></div></td><td>{l.interesse || '—'}</td><td><span className="chip" style={{ background: `color-mix(in srgb,${STAGE_COLOR[l.estagio]} 18%,transparent)`, color: STAGE_COLOR[l.estagio] }}>{STAGES.find((s) => s.id === l.estagio)?.label}</span></td><td>{interest.get(l.id) ? <InterestChip it={interest.get(l.id)!} /> : <span style={{ color: h.color, fontWeight: 700 }}>{h.label}</span>}</td><td>{l.valor ? brl(l.valor) : '—'}</td><td>{ago(l.createdAt)}</td></tr>; })}
            </tbody></table>
          ) : <Empty icon="inbox" title="Nenhum lead encontrado" text="Cadastre um lead ou aguarde os pedidos que chegam do site." action={<button className="btn pri" onClick={() => setCreating(true)}><Ico n="plus" s={16} /> Novo lead</button>} />}
        </div>
      )}
      {open && <Workspace id={open} interest={interest} focusConv={conv} onOpen={(x) => { setConv(false); setOpen(x); }} onClose={() => { setOpen(null); setConv(false); }} onDecide={(lid, stage) => setDecide({ id: lid, stage })} />}
      {decide && db.leads.find((x) => x.id === decide.id) && <DecisionModal l={db.leads.find((x) => x.id === decide.id)!} stage={decide.stage} onClose={() => setDecide(null)} />}
      {creating && <NewLead onClose={() => setCreating(false)} onCreated={(l) => { setCreating(false); setOpen(l.id); }} />}
    </>
  );
}
