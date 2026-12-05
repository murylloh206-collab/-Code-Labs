/**
 * Conversa do lead: histórico de todos os canais, resposta pelo CRM e correção de vínculo.
 * Nada é enviado sozinho: as sugestões só preenchem o campo, e o envio é sempre um clique.
 */
import React, { useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { Empty, Field, Modal } from '../components';
import { Ico } from '../icons';
import { actions, nomeLead, toast, useDb } from '../lib/store';
import { errMsg, getConn, sb } from '../lib/supa';
import { rpc } from '../lib/live';
import { loadSignals } from '../lib/leadsignals';
import { dataHoraBR } from '../lib/tz';
import { fmtPhone } from '../lib/util';
import type { Lead } from '../types';
import type { Interesse } from '../lib/interest';

type Msg = { id: string; lead_id: string; identity_id: string | null; channel: string; direction: 'in' | 'out'; sender_name: string; body: string; status: string; error: string; external_id: string | null; created_at: string; attempts: number; is_auto?: boolean };
type Ident = { id: string; channel: string; external_id: string; display_name: string; username: string; lead_id: string | null };
const CANAL: Record<string, { label: string; icon: string }> = { instagram: { label: 'Instagram', icon: 'insta' }, whatsapp: { label: 'WhatsApp', icon: 'chat' }, site: { label: 'Site', icon: 'link' }, email: { label: 'E-mail', icon: 'mail' }, manual: { label: 'Registro manual', icon: 'edit' } };
const STATUS: Record<string, string> = { recebida: 'Recebida', pendente: 'Aguardando envio', enviando: 'Enviando…', enviada: 'Enviada', entregue: 'Entregue', lida: 'Lida', falhou: 'Não foi enviada' };
const TICK: Record<string, string> = { enviada: '✓', entregue: '✓✓', lida: '✓✓' };
const FN: Record<string, string> = { instagram: 'instagram-send', whatsapp: 'whatsapp-send' };

type SendResult = { ok: boolean; status?: string; error?: string; configured?: boolean; connected?: boolean; provider?: string; account?: string; last_event?: string | null };
/** Chama a função do servidor que envia pelo canal (as credenciais ficam só lá). */
export async function callFn(fn: string, body: Record<string, unknown>): Promise<SendResult> {
  const c = getConn();
  const { data: s } = await sb().auth.getSession();
  if (!c || !s.session) return { ok: false, error: 'Sem sessão.' };
  try {
    const r = await fetch(`${c.url}/functions/v1/${fn}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: c.key, Authorization: `Bearer ${s.session.access_token}` }, body: JSON.stringify(body) });
    if (r.status === 404) return { ok: false, error: `A função ${fn} ainda não foi publicada no Supabase.` };
    const j = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, ...j } : { ok: false, error: j.error || `Erro ${r.status} no envio.` };
  } catch { return { ok: false, error: 'Sem conexão com o servidor de envio.' }; }
}
export const callSend = (body: Record<string, unknown>) => callFn('instagram-send', body);

export default function Conversation({ lead, interest, full }: { lead: Lead; interest?: Interesse; full?: boolean }) {
  const db = useDb();
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [idents, setIdents] = useState<Ident[]>([]);
  const [text, setText] = useState('');
  const [canal, setCanal] = useState('manual');
  const [dir, setDir] = useState<'out' | 'in'>('out');
  const [busy, setBusy] = useState(false);
  const [relink, setRelink] = useState<Ident | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const load = async () => {
    const [m, i] = await Promise.all([
      sb().from('messages').select('*').eq('lead_id', lead.id).order('created_at', { ascending: true }).limit(500),
      sb().from('channel_identities').select('*').eq('lead_id', lead.id),
    ]);
    if (m.error) toast(errMsg(m.error), 'erro');
    setMsgs((m.data as Msg[]) || []); setIdents((i.data as Ident[]) || []);
    const ids = (i.data as Ident[] | null) || [];
    const last = ((m.data as Msg[]) || []).filter((x) => x.channel !== 'manual').pop();
    setCanal((c) => (c !== 'manual' ? c : last?.channel && FN[last.channel] ? last.channel : lead.whatsapp || ids.some((x) => x.channel === 'whatsapp') ? 'whatsapp' : ids.some((x) => x.channel === 'instagram') ? 'instagram' : 'manual'));
  };
  useEffect(() => {
    void load();
    let ch: RealtimeChannel | null = sb().channel('msgs-' + lead.id).on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `lead_id=eq.${lead.id}` }, () => { void load(); void loadSignals(true); }).subscribe();
    return () => { if (ch) void sb().removeChannel(ch); ch = null; };
  }, [lead.id]); // eslint-disable-line
  useEffect(() => { const l = endRef.current?.parentElement; if (l) l.scrollTop = l.scrollHeight; }, [msgs?.length]); // rola só a lista, nunca a página

  const nome = nomeLead(lead) ? nomeLead(lead).split(' ')[0] : '';
  const sugestoes = [
    interest?.proximo?.includes('proposta') ? `Oi${nome ? ' ' + nome : ''}! Preparei a proposta com o que conversamos. Posso te mandar agora?` : '',
    interest?.proximo.includes('reunião') ? `Oi${nome ? ' ' + nome : ''}! Que tal uma demonstração rápida? Tenho horário amanhã às 10h ou às 15h.` : '',
    `Oi${nome ? ' ' + nome : ''}! Passando para saber se ficou alguma dúvida.`,
    'Obrigado pelo retorno! Vou te mandar os detalhes em seguida.',
  ].filter(Boolean);

  const send = async (retry?: Msg) => {
    if (!retry && !text.trim()) return;
    setBusy(true);
    try {
      if (canal === 'manual' && !retry) {
        const { error } = await sb().from('messages').insert({ lead_id: lead.id, channel: 'manual', direction: dir, sender_name: dir === 'in' ? lead.contato || lead.empresa : '', body: text.trim(), status: dir === 'in' ? 'recebida' : 'enviada', client_key: crypto.randomUUID() });
        if (error) throw error;
        setText(''); toast(dir === 'in' ? 'Resposta do cliente registrada.' : 'Mensagem registrada no histórico.');
      } else {
        let id = retry?.id;
        if (!id) {
          const ident = idents.find((x) => x.channel === canal);
          const { data, error } = await sb().from('messages').insert({ lead_id: lead.id, identity_id: ident?.id || null, channel: canal, direction: 'out', body: text.trim(), status: 'pendente', client_key: crypto.randomUUID() }).select('id').single();
          if (error) throw error;
          id = (data as { id: string }).id; setText('');
        }
        const ch = retry?.channel || canal;
        const r = await callFn(FN[ch] || 'instagram-send', { message_id: id });
        if (!r.ok) toast(r.error || 'Não consegui enviar.', 'erro'); else if (r.status === 'enviada') { toast('Mensagem enviada.'); actions.autoStage(lead.id, 'conversando', 'a equipe respondeu pelo CRM'); }
      }
    } catch (e) { toast(errMsg(e), 'erro'); }
    setBusy(false); void load(); void loadSignals(true);
  };

  const canais = [...new Set([...(lead.whatsapp ? ['whatsapp'] : []), ...idents.map((i) => i.channel).filter((c) => FN[c]), 'manual'])];
  const nomeCli = nomeLead(lead) || lead.empresa;
  const enter = (e: React.KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey && (e.ctrlKey || e.metaKey || full)) { e.preventDefault(); void send(); } };
  let dia = '';
  return (
    <div className={'conv' + (full ? ' full' : '')}>
      <div className="conv-h">
        <b><Ico n="chat" s={16} /> {full ? nomeCli : 'Conversa'}</b>
        {lead.whatsapp && !idents.some((i) => i.channel === 'whatsapp') && <span className="chip g"><Ico n="phone" s={11} /> {fmtPhone(lead.whatsapp)}</span>}
        <div className="conv-ids">{idents.map((i) => <button key={i.id} className="chip n" onClick={() => setRelink(i)} title={`Mensagens deste ${CANAL[i.channel]?.label || i.channel} estão ligadas a este lead. Clique para mover para outro lead.`}><Ico n={CANAL[i.channel]?.icon || 'link'} s={12} />{i.channel === 'whatsapp' ? fmtPhone(i.external_id.replace(/^55/, '')) : i.username ? '@' + i.username : i.display_name || i.external_id}<Ico n="edit" s={11} /></button>)}</div>
      </div>
      <div className="conv-list" aria-live="polite">
        {msgs === null ? <p className="mut">Carregando…</p> : msgs.length ? msgs.map((m) => {
          const d = dataHoraBR(m.created_at).slice(0, 10); const novoDia = d !== dia; dia = d;
          return (
            <React.Fragment key={m.id}>
              {novoDia && <div className="conv-day"><span>{d}</span></div>}
              <div className={'bub ' + (m.direction === 'in' ? 'b-in' : 'b-out') + (m.status === 'falhou' ? ' fail' : '') + (m.channel === 'manual' ? ' man' : '')}>
                <div className="bub-h"><Ico n={CANAL[m.channel]?.icon || 'chat'} s={11} />{CANAL[m.channel]?.label || m.channel}{m.direction === 'in' ? ` · ${m.sender_name || nomeCli}` : ''}{m.is_auto ? ' · automática (não conta como resposta)' : ''}</div>
                <p>{m.body}</p>
                <div className="bub-s"><time>{dataHoraBR(m.created_at).slice(-5)}</time>
                  {m.direction === 'out' && m.channel !== 'manual' && <span className={'tick ' + m.status} title={STATUS[m.status] || m.status}>{TICK[m.status] || STATUS[m.status] || m.status}</span>}
                  {m.error && <span className="err">{m.error}</span>}
                  {m.direction === 'out' && (m.status === 'falhou' || m.status === 'pendente') && m.channel !== 'manual' && <button className="btn sm" disabled={busy} onClick={() => void send(m)}><Ico n="refresh" s={12} /> Tentar de novo</button>}
                </div>
              </div>
            </React.Fragment>);
        }) : <Empty icon="chat" title="Nenhuma mensagem ainda" text={lead.whatsapp ? 'Escreva abaixo para começar a conversa pelo WhatsApp.' : 'Cadastre o WhatsApp do lead para conversar por aqui.'} />}
        <div ref={endRef} />
      </div>
      <div className="conv-sug">{sugestoes.map((s) => <button key={s} className="chip-t" onClick={() => setText(s)} title="Coloca o texto no campo para você revisar">{s.length > 60 ? s.slice(0, 58) + '…' : s}</button>)}</div>
      <div className="conv-bar">
        <div className="conv-opts">
          <select value={canal} onChange={(e) => setCanal(e.target.value)} aria-label="Canal">{canais.map((c) => <option key={c} value={c}>{c === 'manual' ? 'Só registrar' : CANAL[c]?.label || c}</option>)}</select>
          {canal === 'manual' && <select value={dir} onChange={(e) => setDir(e.target.value as 'in' | 'out')} aria-label="Quem falou"><option value="out">Nós dissemos</option><option value="in">O cliente disse</option></select>}
        </div>
        <textarea rows={1} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={enter} placeholder={canal === 'manual' ? 'Registre o que foi conversado em outro canal' : `Mensagem para ${nomeCli} (sai só quando você enviar)`} aria-label="Mensagem" />
        <button className="conv-send" disabled={busy || !text.trim()} onClick={() => void send()} aria-label={canal === 'manual' ? 'Registrar' : 'Enviar'} title={canal === 'manual' ? 'Registrar' : 'Enviar (Enter)'}><Ico n={canal === 'manual' ? 'check' : 'send'} s={18} /></button>
      </div>
      {relink && <Modal title="Corrigir vínculo" onClose={() => setRelink(null)} foot={<button className="btn" onClick={() => setRelink(null)}>Fechar</button>}>
        <p className="mut">As mensagens de {relink.username ? '@' + relink.username : relink.external_id} vão para o lead escolhido, inclusive as próximas.</p>
        <Field label="Mover para o lead"><select defaultValue="" onChange={async (e) => { if (!e.target.value) return; await rpc('relink_identity', { p_identity: relink.id, p_lead: e.target.value }); toast('Vínculo corrigido.'); setRelink(null); void load(); }}><option value="">Escolha…</option>{db.leads.filter((l) => l.id !== lead.id).map((l) => <option key={l.id} value={l.id}>{l.empresa}</option>)}</select></Field>
      </Modal>}
    </div>
  );
}
