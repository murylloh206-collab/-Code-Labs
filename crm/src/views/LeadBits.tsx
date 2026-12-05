/**
 * Peças do lead usadas no Início, em Leads e no WhatsApp:
 * foto, nome (com "Adicionar nome"), temperatura com o motivo, etapa, sugestão e "aguardando resposta".
 */
import React, { useState } from 'react';
import { Avatar, Modal, Field, Empty } from '../components';
import { Ico } from '../icons';
import { useNav } from '../App';
import { actions, convOf, nomeLead, toast, useDb } from '../lib/store';
import { rpc } from '../lib/live';
import { ago, fmtPhone } from '../lib/util';
import { dataHoraBR } from '../lib/tz';
import { useAuth } from '../lib/auth';
import { STAGES, type Conv, type Lead, type Stage } from '../types';
import { TEMP, type Interesse, type Sugestao, type Temp } from '../lib/interest';

export const STAGE_COLOR: Record<Stage, string> = { novo: '#7e3bed', conversando: '#3b82f6', proposta: '#e0a100', negociacao: '#ff7a1a', fechado: '#1f9d6b', perdido: '#8a8794' };
const stop = (e: React.SyntheticEvent) => e.stopPropagation();

/** Foto do WhatsApp → iniciais da loja → iniciais do nome → avatar neutro. */
export function LeadAvatar({ l, size = 40 }: { l: Pick<Lead, 'foto' | 'loja' | 'contato' | 'waNome'>; size?: number }) {
  const [erro, setErro] = useState(false);
  if (l.foto && !erro) return <img className="lead-foto" src={l.foto} alt="" width={size} height={size} style={{ width: size, height: size }} referrerPolicy="no-referrer" onError={() => setErro(true)} />;
  const base = (l.loja || '').trim() || nomeLead(l);
  if (base) return <Avatar name={base} size={size} />;
  return <span className="avatar neutro" style={{ width: size, height: size }} aria-hidden="true"><Ico n="user" s={Math.round(size * 0.5)} /></span>;
}

/** Nome da pessoa; sem nome, mostra "Adicionar nome" editável ali mesmo. */
export function LeadName({ l, tag = 'b' }: { l: Lead; tag?: 'b' | 'h2' }) {
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState('');
  const nome = nomeLead(l);
  const Tag = tag;
  if (nome && !edit) return <Tag className="lead-nome" title={nome}>{nome}</Tag>;
  if (!edit) return <button className="add-nome" onClick={(e) => { stop(e); setV(''); setEdit(true); }} onKeyDown={stop}><Ico n="edit" s={13} /> Adicionar nome</button>;
  const salvar = () => { if (v.trim()) { actions.setLeadName(l.id, v); toast('Nome salvo.'); } setEdit(false); };
  return (
    <span className="nome-edit" onClick={stop} onKeyDown={stop}>
      <input autoFocus value={v} onChange={(e) => setV(e.target.value)} placeholder="Nome da pessoa" aria-label="Nome da pessoa"
        onKeyDown={(e) => { if (e.key === 'Enter') salvar(); if (e.key === 'Escape') setEdit(false); }} onBlur={salvar} maxLength={80} />
    </span>
  );
}

/** Nome, loja e telefone (o telefone é sempre secundário). */
export function LeadIdent({ l, size = 40 }: { l: Lead; size?: number }) {
  const fone = l.whatsapp ? fmtPhone(l.whatsapp) : '';
  return (
    <div className="lead-id">
      <LeadAvatar l={l} size={size} />
      <div className="lead-id-t">
        <LeadName l={l} />
        {l.loja && <span className="lead-loja"><Ico n="build" s={11} /> {l.loja}</span>}
        {fone && <small className="lead-fone">{fone}</small>}
      </div>
    </div>
  );
}

export function TempChip({ it, motivo = true }: { it: Interesse; motivo?: boolean }) {
  return (
    <span className="tchip-w" title={`${it.rotulo}${it.manual ? ' (definido pela equipe)' : ''}: ${it.motivo}`}>
      <span className="tchip" style={{ '--c': it.cor } as React.CSSProperties}><i />{it.rotulo}{it.manual && <Ico n="lock" s={10} />}</span>
      {motivo && <small className="tmot">{it.motivo}</small>}
    </span>
  );
}

export function StageChip({ s }: { s: Stage }) {
  return <span className="chip" style={{ background: `color-mix(in srgb,${STAGE_COLOR[s]} 18%,transparent)`, color: STAGE_COLOR[s] }}>{STAGES.find((x) => x.id === s)?.label}</span>;
}

/** Mover de etapa direto no card (Fechado e Perdido pedem a decisão do cliente). */
export function StageSelect({ l, onDecide }: { l: Lead; onDecide: (id: string, s: 'fechado' | 'perdido') => void }) {
  return (
    <select className="stsel" value={l.estagio} aria-label="Etapa do funil" title={l.estagioManual ? 'Etapa escolhida pela equipe' : 'Etapa automática'}
      style={{ '--c': STAGE_COLOR[l.estagio] } as React.CSSProperties} onClick={stop} onKeyDown={stop}
      onChange={(e) => { const s = e.target.value as Stage; if ((s === 'fechado' || s === 'perdido') && l.estagio !== s) onDecide(l.id, s); else actions.moveLead(l.id, s); }}>
      {STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
    </select>
  );
}

export function SugestaoBar({ l, s, onDecide }: { l: Lead; s: Sugestao; onDecide: (id: string, st: 'fechado' | 'perdido') => void }) {
  const label = STAGES.find((x) => x.id === s.estagio)?.label;
  const aceitar = () => { if (s.estagio === 'fechado' || s.estagio === 'perdido') onDecide(l.id, s.estagio); else { actions.acceptSuggestion(l.id, s.estagio, s.motivo); toast(`Movido para "${label}".`); } };
  return (
    <div className="sug" onClick={stop} onKeyDown={stop}>
      <Ico n="spark" s={13} />
      <span><b>Sugestão: {label}</b><small>{s.motivo}</small></span>
      <button className="btn sm" onClick={aceitar}>Aceitar</button>
      <button className="btn gh sm" onClick={() => actions.ignoreSuggestion(l.id, s.chave)}>Ignorar</button>
    </div>
  );
}

/** Conversa do lead que está esperando a gente (a mais antiga), se houver. */
export function pendenteDo(leadId: string, convs: Conv[]): Conv | undefined {
  return convs.filter((c) => c.lead_id === leadId && c.awaiting === 'nos').sort((a, b) => (a.awaiting_since || '').localeCompare(b.awaiting_since || ''))[0];
}
export const esperando = (iso: string | null) => (iso ? ago(iso).replace(/^há /, '') : '');

export function AwaitChip({ c, curto }: { c?: Conv; curto?: boolean }) {
  if (!c || !c.awaiting) return null;
  return c.awaiting === 'nos'
    ? <span className="await-chip nos" title={`Aguardando nossa resposta${c.awaiting_since ? ` desde ${dataHoraBR(c.awaiting_since)}` : ''}`}><Ico n="chat" s={11} /> {curto ? 'Esperando' : 'Aguardando nossa resposta'}{c.awaiting_since ? ` · ${esperando(c.awaiting_since)}` : ''}</span>
    : <span className="await-chip cli"><Ico n="clock" s={11} /> Aguardando cliente</span>;
}

/** Estado da conversa com as ações "Marcar como resolvido" e "Aguardando cliente". */
export function AwaitBar({ c, onChanged }: { c: Pick<Conv, 'id' | 'awaiting' | 'awaiting_since'>; onChanged?: () => void }) {
  const [busy, setBusy] = useState(false);
  const set = async (st: 'resolvido' | 'cliente') => {
    setBusy(true);
    const ok = await rpc('conv_set_state', { p_identity: c.id, p_state: st });
    setBusy(false);
    if (ok !== null) { toast(st === 'resolvido' ? 'Conversa marcada como resolvida.' : 'Marcada como aguardando o cliente.'); void actions.reloadLeads(); onChanged?.(); }
  };
  if (c.awaiting === 'nos') return (
    <div className="awaitbar nos" role="status">
      <Ico n="chat" s={15} /><span><b>Aguardando nossa resposta</b>{c.awaiting_since ? ` há ${esperando(c.awaiting_since)}` : ''}<small>Sai daqui quando a resposta for enviada ou quando você marcar como resolvido.</small></span>
      <button className="btn sm" disabled={busy} onClick={() => void set('cliente')}>Aguardando cliente</button>
      <button className="btn sm" disabled={busy} onClick={() => void set('resolvido')}><Ico n="check" s={13} /> Marcar como resolvido</button>
    </div>);
  if (c.awaiting === 'cliente') return (
    <div className="awaitbar cli" role="status"><Ico n="clock" s={15} /><span><b>Aguardando cliente</b><small>A próxima mensagem do cliente que pedir resposta volta para "Aguardando nossa resposta".</small></span>
      <button className="btn gh sm" disabled={busy} onClick={() => void set('resolvido')}>Marcar como resolvido</button></div>);
  return null;
}

/** Corrigir a temperatura à mão ou voltar para a automática. */
export function TempEdit({ l, it, onClose }: { l: Lead; it: Interesse; onClose: () => void }) {
  const { profile: me } = useAuth();
  const [temp, setTemp] = useState<Temp>(it.temp);
  const [motivo, setMotivo] = useState(it.manual ? it.motivo : '');
  const salvar = () => {
    actions.updateLead(l.id, { interesseManual: { nivel: temp, motivo: motivo.trim() || 'Definido pela equipe', proximo: '', travado: true, em: new Date().toISOString(), por: me?.name || '' } }, `Temperatura definida à mão: ${TEMP[temp].rotulo}${motivo.trim() ? ' · ' + motivo.trim() : ''}`);
    toast('Temperatura atualizada.'); onClose();
  };
  return (
    <Modal title="Temperatura do lead" onClose={onClose} foot={<>
      {l.interesseManual && <button className="btn" style={{ marginRight: 'auto' }} onClick={() => { actions.updateLead(l.id, { interesseManual: null }, 'Temperatura voltou para a automática'); toast('Voltou para a classificação automática.'); onClose(); }}>Voltar ao automático</button>}
      <button className="btn" onClick={onClose}>Cancelar</button><button className="btn pri" onClick={salvar}>Salvar</button></>}>
      <p className="mut" style={{ fontSize: 13 }}>Leitura automática da conversa: <b style={{ color: TEMP[it.auto.temp].cor }}>{TEMP[it.auto.temp].rotulo}</b> · {it.auto.motivo}</p>
      <div className="chips" role="radiogroup" aria-label="Temperatura">
        {(Object.keys(TEMP) as Temp[]).map((t) => <button key={t} role="radio" aria-checked={temp === t} className={'chip-t' + (temp === t ? ' on' : '')} onClick={() => setTemp(t)}>{TEMP[t].rotulo}</button>)}
      </div>
      <Field label="Por quê (opcional)"><input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: falou por telefone que vai fechar este mês" /></Field>
      <p className="mut" style={{ fontSize: 12 }}>Enquanto estiver definida à mão, mensagens novas não mudam a temperatura.</p>
    </Modal>
  );
}

/** Seção do Início: quem está esperando a nossa resposta, os mais antigos primeiro. */
export function AwaitingSection() {
  const db = useDb();
  const { go } = useNav();
  const vistos = new Set<string>();
  const lista = db.convs.filter((c) => c.awaiting === 'nos' && c.lead_id)
    .sort((a, b) => (a.awaiting_since || '').localeCompare(b.awaiting_since || ''))
    .map((c) => ({ c, l: db.leads.find((x) => x.id === c.lead_id) }))
    .filter((x): x is { c: Conv; l: Lead } => !!x.l && !x.l.removido && !vistos.has(x.l.id) && !!vistos.add(x.l.id));
  const cliente = new Set(db.convs.filter((c) => c.awaiting === 'cliente' && c.lead_id && !db.leads.find((l) => l.id === c.lead_id)?.removido).map((c) => c.lead_id)).size;
  return (
    <div className={'card await-sec' + (lista.length ? ' has' : '')}>
      <h3><Ico n="chat" s={18} /> Aguardando nossa resposta {lista.length > 0 && <span className="bdg">{lista.length}</span>}
        <em>{lista.length ? 'mais antigas primeiro' : ''}{cliente ? `${lista.length ? ' · ' : ''}${cliente} aguardando cliente` : ''}</em></h3>
      {lista.length ? <div className="await-list">{lista.slice(0, 8).map(({ c, l }) => (
        <div key={c.id} className="await-i">
          <button className="await-open" onClick={() => go('leads', 'conversa:' + l.id)} aria-label={`Abrir a conversa com ${l.empresa}`}>
            <LeadAvatar l={l} size={44} />
            <span className="await-t">
              <b>{l.empresa} respondeu</b>
              {l.loja && nomeLead(l) && <small className="mut">{nomeLead(l)}</small>}
              <span className="await-prev">“{c.awaiting_preview || '…'}”</span>
            </span>
            <span className="await-tempo" title={c.awaiting_since ? dataHoraBR(c.awaiting_since) : ''}><Ico n="clock" s={12} /> {esperando(c.awaiting_since)}</span>
          </button>
          <button className="btn pri sm" onClick={() => go('leads', 'conversa:' + l.id)}><Ico n="send" s={13} /> Responder agora</button>
        </div>))}
        {lista.length > 8 && <button className="btn gh sm" onClick={() => go('leads', 'fila:aguardando')}>Ver todas ({lista.length})</button>}
      </div> : <Empty icon="check" title="Ninguém esperando por nós" text="Quando um lead mandar uma mensagem que pede resposta, ele aparece aqui." />}
    </div>
  );
}

/** Lista curta de leads para o Início (abre a conversa). */
export function LeadsHome({ interest }: { interest: Map<string, Interesse> }) {
  const db = useDb();
  const { go } = useNav();
  const ativos = db.leads.filter((l) => !l.removido && !['fechado', 'perdido'].includes(l.estagio))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 6);
  return (
    <div className="card">
      <h3><Ico n="inbox" s={18} /> Leads em andamento<em><button className="btn gh sm" onClick={() => go('leads')}>Ver leads</button></em></h3>
      {ativos.length ? <div className="lh-list">{ativos.map((l) => { const it = interest.get(l.id); return (
        <div key={l.id} className="lh-i" role="button" tabIndex={0} onClick={() => go('leads', 'conversa:' + l.id)} onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && go('leads', 'conversa:' + l.id)}>
          <LeadIdent l={l} size={38} />
          <div className="lh-tags">{it && <TempChip it={it} motivo={false} />}<StageChip s={l.estagio} /><AwaitChip curto c={pendenteDo(l.id, db.convs) || convOf(l.id)} /></div>
        </div>); })}</div>
        : <Empty icon="inbox" title="Nenhum lead em andamento" text="Os pedidos do site e as conversas do WhatsApp aparecem aqui." />}
    </div>
  );
}
