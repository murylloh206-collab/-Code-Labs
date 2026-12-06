/**
 * WhatsApp da empresa: todos os contatos e conversas, classificados por tipo e interesse,
 * com resposta direto pelo CRM (sem precisar do celular).
 * Nada é enviado sozinho: o envio é sempre um clique de quem está atendendo.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { Avatar, Empty, Field, Modal } from '../components';
import { Ico } from '../icons';
import { actions, nomeLead, toast, useDb } from '../lib/store';
import { errMsg, sb } from '../lib/supa';
import { rpc } from '../lib/live';
import { dataHoraBR, dataBR } from '../lib/tz';
import { fmtPhone } from '../lib/util';
import { useNav } from '../App';
import { callFn } from './Conversation';
import { CATEGORIA, TEMPERATURA, classifyChat, type Categoria } from '../../supabase/functions/_shared/classify';
import { asTemp } from '../../supabase/functions/_shared/temperature';
import { AwaitBar } from './LeadBits';
import { Midia, legenda, prepararAnexo, subirAnexo, tamanho, type Anexo } from './WaMedia';
import type { Lead } from '../types';

export type Contato = {
  id: string; external_id: string; display_name: string; picture_url: string; lead_id: string | null;
  category: Categoria | ''; category_manual: boolean; interest: string; reason: string; classified_at: string | null;
  awaiting?: '' | 'nos' | 'cliente'; awaiting_since?: string | null;
  last_message_at: string | null; last_preview: string; last_direction: string; unread: number; archived: boolean;
};
type Msg = { id: string; identity_id: string | null; lead_id: string | null; direction: 'in' | 'out'; body: string; status: string; error: string; created_at: string; sender_name: string; is_auto?: boolean;
  media_type?: string; media_path?: string; media_mime?: string; media_name?: string; media_size?: number; media_id?: string; media_error?: string };
type Chat = { jid: string; phone: string; name: string; picture: string; at: number; unread: number };

const STATUS: Record<string, string> = { recebida: 'Recebida', pendente: 'Aguardando envio', enviando: 'Enviando…', enviada: 'Enviada', entregue: 'Entregue', lida: 'Lida', falhou: 'Não foi enviada' };
const TICK: Record<string, string> = { enviada: '✓', entregue: '✓✓', lida: '✓✓' };
const FILTROS: { id: string; label: string }[] = [
  { id: 'todas', label: 'Todas' }, { id: 'aguardando', label: 'Aguardando resposta' }, { id: 'nao_lidas', label: 'Não lidas' },
  ...(Object.keys(CATEGORIA) as Categoria[]).map((c) => ({ id: c, label: CATEGORIA[c].rotulo })),
  { id: 'sem_conversa', label: 'Sem conversa' }, { id: 'arquivadas', label: 'Arquivadas' },
];
let leadsAtuais: Lead[] = [];
/** nome salvo pela equipe (no lead) > loja > nome do perfil do WhatsApp > telefone */
const nomeDe = (c: Contato) => { const l = c.lead_id ? leadsAtuais.find((x) => x.id === c.lead_id) : undefined; return (l && (nomeLead(l) || l.loja)) || c.display_name || fmtPhone(c.external_id); };
const norm = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const quando = (iso: string | null) => {
  if (!iso) return '';
  const d = dataHoraBR(iso); const hoje = dataHoraBR(new Date().toISOString()).slice(0, 10);
  return d.slice(0, 10) === hoje ? d.slice(-5) : d.slice(0, 5);
};
/** número digitado → 55 + DDD + número */
export const toWa = (v: string) => { let d = v.replace(/\D/g, ''); if (d.length === 10 || d.length === 11) d = '55' + d; return d; };

function Foto({ c, size = 42 }: { c: Contato; size?: number }) {
  const [erro, setErro] = useState(false);
  if (c.picture_url && !erro) return <img className="wa-foto" src={c.picture_url} alt="" width={size} height={size} onError={() => setErro(true)} referrerPolicy="no-referrer" />;
  return <Avatar name={nomeDe(c)} size={size} />;
}
function CatChip({ c }: { c: Contato }) {
  if (!c.category) return null;
  const k = CATEGORIA[c.category];
  return <span className="wa-cat" style={{ '--c': k.cor } as React.CSSProperties}>{k.rotulo}</span>;
}
function TempDot({ c }: { c: Contato }) {
  const k = asTemp(c.interest);
  if (!k) return null;
  const t = TEMPERATURA[k];
  return <span className="wa-temp" style={{ '--c': t.cor } as React.CSSProperties} title={`${t.rotulo}${c.reason ? ' · ' + c.reason : ''}`}><i />{t.rotulo}</span>;
}

export default function WhatsApp() {
  const db = useDb();
  leadsAtuais = db.leads;
  const { arg, clearArg, go } = useNav();
  const [list, setList] = useState<Contato[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [filtro, setFiltro] = useState('todas');
  const [busca, setBusca] = useState('');
  const [sync, setSync] = useState<string | null>(null);
  const [nova, setNova] = useState(false);
  const [conn, setConn] = useState<Conn | null>(null);

  const load = async () => {
    const { data, error } = await sb().from('channel_identities').select('*').eq('channel', 'whatsapp').order('last_message_at', { ascending: false, nullsFirst: false }).limit(5000);
    if (error) { toast(errMsg(error), 'erro'); setList([]); return; }
    setList((data as Contato[]) || []);
  };
  useEffect(() => {
    void load();
    void callFn('whatsapp-send', { status: true }).then((r) => setConn(r.ok ? r : { configured: false }));
    let t: ReturnType<typeof setTimeout> | null = null;
    const later = () => { if (t) clearTimeout(t); t = setTimeout(() => void load(), 400); };
    let ch: RealtimeChannel | null = sb().channel('wa-contatos').on('postgres_changes', { event: '*', schema: 'public', table: 'channel_identities' }, later).subscribe();
    return () => { if (t) clearTimeout(t); if (ch) void sb().removeChannel(ch); ch = null; };
  }, []);
  useEffect(() => { if (arg) { setSel(arg); clearArg(); } }, [arg]); // eslint-disable-line

  const conta = useMemo(() => {
    const r: Record<string, number> = {};
    for (const c of list || []) {
      if (c.archived) { r.arquivadas = (r.arquivadas || 0) + 1; continue; }
      if (!c.last_message_at) { r.sem_conversa = (r.sem_conversa || 0) + 1; continue; }
      r.todas = (r.todas || 0) + 1;
      if (c.unread > 0) r.nao_lidas = (r.nao_lidas || 0) + 1;
      if (c.awaiting === 'nos') r.aguardando = (r.aguardando || 0) + 1;
      if (c.category) r[c.category] = (r[c.category] || 0) + 1;
    }
    return r;
  }, [list]);
  const shown = useMemo(() => {
    const q = norm(busca.trim()); const qd = busca.replace(/\D/g, '');
    return (list || []).filter((c) => {
      if (q && !(norm(c.display_name).includes(q) || (qd.length >= 3 && c.external_id.includes(qd)) || norm(c.last_preview).includes(q))) return false;
      if (q) return true; // a busca procura em tudo
      if (filtro === 'arquivadas') return c.archived;
      if (c.archived) return false;
      if (filtro === 'sem_conversa') return !c.last_message_at;
      if (!c.last_message_at) return false;
      if (filtro === 'nao_lidas') return c.unread > 0;
      if (filtro === 'aguardando') return c.awaiting === 'nos';
      if (filtro !== 'todas') return c.category === filtro;
      return true;
    });
  }, [list, filtro, busca]);
  const atual = (list || []).find((c) => c.id === sel) || null;

  const sincronizar = async () => {
    setSync('Buscando contatos no WhatsApp…');
    try {
      const r1 = await callFn('whatsapp-sync', { step: 'contacts' }) as unknown as { ok: boolean; error?: string; contacts: number; chats: Chat[] };
      if (!r1.ok) { toast(r1.error || 'Não consegui buscar os contatos.', 'erro'); setSync(null); return; }
      const chats = r1.chats || [];
      let msgs = 0;
      for (let i = 0; i < chats.length; i += 10) {
        setSync(`Importando conversas ${Math.min(i + 10, chats.length)} de ${chats.length}…`);
        const r2 = await callFn('whatsapp-sync', { step: 'messages', chats: chats.slice(i, i + 10) }) as unknown as { ok: boolean; error?: string; messages: number };
        if (!r2.ok) { toast(r2.error || 'A importação parou no meio. Tente de novo.', 'erro'); break; }
        msgs += r2.messages || 0;
      }
      toast(`${r1.contacts} contatos e ${chats.length} conversas atualizados (${msgs} mensagens).`);
    } catch (e) { toast(errMsg(e), 'erro'); }
    setSync(null); void load();
  };

  return (
    <div className={'wa' + (atual ? ' has-sel' : '')}>
      <section className="wa-side">
        <div className="wa-top">
          <div className="wa-tt"><h1><Ico n="chat" s={20} /> WhatsApp</h1>
            <span className={'chip ' + (conn?.connected ? 'g' : 'n')} title={conn?.connected ? 'Número conectado no servidor' : 'Confira a conexão em Ajustes'}>{conn === null ? '…' : conn.connected ? 'conectado' : conn.configured ? 'desconectado' : 'não configurado'}</span>
          </div>
          <div className="wa-acts">
            {conn?.provider !== 'meta' && <button className="btn sm" onClick={() => void sincronizar()} disabled={!!sync} title="Traz todos os contatos e as últimas mensagens de cada conversa"><Ico n="refresh" s={14} /> {sync ? 'Importando…' : 'Sincronizar'}</button>}
            <button className="btn sm pri" onClick={() => setNova(true)}><Ico n="plus" s={14} /> Nova conversa</button>
          </div>
          {sync && <p className="wa-sync" role="status">{sync}</p>}
          <div className="wa-search"><Ico n="search" s={15} /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nome, número ou mensagem" aria-label="Buscar contato" /></div>
          <div className="wa-filtros" role="tablist" aria-label="Filtrar conversas">
            {FILTROS.map((f) => <button key={f.id} role="tab" aria-selected={filtro === f.id} className={'wa-f' + (filtro === f.id ? ' on' : '')} onClick={() => setFiltro(f.id)}>{f.label}{conta[f.id] ? <b>{conta[f.id]}</b> : null}</button>)}
          </div>
        </div>
        <div className="wa-list">
          {list === null ? <p className="mut" style={{ padding: 16 }}>Carregando…</p> : shown.length ? shown.map((c) => (
            <button key={c.id} className={'wa-item' + (c.id === sel ? ' on' : '') + (c.unread ? ' un' : '')} onClick={() => setSel(c.id)}>
              <Foto c={c} />
              <span className="wa-it-m">
                <span className="wa-it-r"><b>{nomeDe(c)}</b><time>{quando(c.last_message_at)}</time></span>
                <span className="wa-it-r"><small>{c.last_direction === 'out' ? 'Você: ' : ''}{c.last_preview || (c.last_message_at ? '' : fmtPhone(c.external_id))}</small>{c.unread > 0 && <i className="wa-un">{c.unread}</i>}</span>
                <span className="wa-it-t">{c.awaiting === 'nos' && <span className="wa-esp"><Ico n="chat" s={10} /> aguardando resposta</span>}<CatChip c={c} /><TempDot c={c} />{c.lead_id && !db.leads.find((l) => l.id === c.lead_id)?.removido && <span className="wa-lead"><Ico n="inbox" s={10} /> lead</span>}</span>
              </span>
            </button>
          )) : <Empty icon="chat" title={list.length ? 'Nada neste filtro' : 'Nenhum contato ainda'} text={list.length ? 'Escolha outro filtro ou limpe a busca.' : conn?.provider === 'meta' ? 'As conversas aparecem aqui assim que alguém mandar mensagem para o número da empresa.' : 'Clique em Sincronizar para trazer os contatos e as conversas do WhatsApp da empresa.'} />}
        </div>
      </section>
      <section className="wa-main">
        {atual ? <Chat key={atual.id} c={atual} conn={conn} onBack={() => setSel(null)} onLead={(id) => go('leads', 'conversa:' + id)} lead={db.leads.find((l) => l.id === atual.lead_id)} onChanged={() => void load()} />
          : <div className="wa-empty"><Ico n="chat" s={44} /><h2>Escolha uma conversa</h2><p className="mut">As mensagens saem pelo número da empresa. Você não precisa estar com o celular.</p></div>}
      </section>
      {nova && <NovaConversa onClose={() => setNova(false)} onOpen={(id) => { setNova(false); setSel(id); void load(); }} />}
    </div>
  );
}

type Conn = { configured?: boolean; connected?: boolean; provider?: string; template?: string; template_lang?: string };

function Chat({ c, conn, onBack, onLead, lead, onChanged }: { c: Contato; conn: Conn | null; onBack: () => void; onLead: (id: string) => void; lead?: Lead; onChanged: () => void }) {
  const leadNome = lead?.empresa;
  const oficial = conn?.provider === 'meta';
  const [tpl, setTpl] = useState({ name: conn?.template || 'hello_world', lang: conn?.template_lang || 'en_US', var1: '' });
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [anexo, setAnexo] = useState<Anexo | null>(null);
  const [arrasta, setArrasta] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const load = async () => {
    const { data, error } = await sb().from('messages').select('*').eq('identity_id', c.id).order('created_at', { ascending: false }).limit(400);
    if (error) toast(errMsg(error), 'erro');
    setMsgs(((data as Msg[]) || []).reverse());
  };
  useEffect(() => {
    void load();
    if (c.unread > 0) void rpc('wa_mark_read', { p_identity: c.id });
    let ch: RealtimeChannel | null = sb().channel('wa-msgs-' + c.id).on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `identity_id=eq.${c.id}` }, () => { void load(); }).subscribe();
    return () => { if (ch) void sb().removeChannel(ch); ch = null; };
  }, [c.id]); // eslint-disable-line
  useEffect(() => { if (c.unread > 0 && msgs) void rpc('wa_mark_read', { p_identity: c.id }); }, [c.unread]); // eslint-disable-line
  useEffect(() => { const l = endRef.current?.parentElement; if (l) l.scrollTop = l.scrollHeight; }, [msgs?.length]);

  // API oficial: texto livre só até 24 h depois da última mensagem do cliente
  const ultimaIn = (msgs || []).filter((m) => m.direction === 'in').pop();
  const janela = !oficial || (!!ultimaIn && Date.now() - new Date(ultimaIn.created_at).getTime() < 24 * 3600 * 1000);
  const sendTemplate = async () => {
    if (!tpl.name.trim()) return;
    setBusy(true);
    try {
      const { data, error } = await sb().from('messages').insert({ lead_id: c.lead_id, identity_id: c.id, channel: 'whatsapp', direction: 'out', body: `Modelo “${tpl.name.trim()}”${tpl.var1.trim() ? ` · ${tpl.var1.trim()}` : ''}`, status: 'pendente', client_key: crypto.randomUUID() }).select('id').single();
      if (error) throw error;
      const r = await callFn('whatsapp-send', { message_id: (data as { id: string }).id, template: tpl.name.trim(), lang: tpl.lang.trim(), var1: tpl.var1.trim() || undefined });
      if (!r.ok) toast(r.error || 'Não consegui enviar o modelo.', 'erro'); else toast('Modelo enviado. Quando o cliente responder, a conversa abre por 24 h.');
    } catch (e) { toast(errMsg(e), 'erro'); }
    setBusy(false); void load();
  };
  const anexar = async (f?: File | null) => {
    if (!f) return;
    const r = await prepararAnexo(f);
    if (!r.ok) { toast(r.error, 'erro'); return; }
    setAnexo((old) => { if (old?.preview) URL.revokeObjectURL(old.preview); return r.a; });
  };
  const tirarAnexo = () => setAnexo((old) => { if (old?.preview) URL.revokeObjectURL(old.preview); return null; });
  const rebaixar = async (m: Msg) => {
    const r = await callFn('whatsapp-send', { media_retry: m.id });
    if (!r.ok) toast(r.error || 'Não consegui baixar o arquivo.', 'erro');
    void load();
  };
  const send = async (retry?: Msg) => {
    const body = text.trim();
    if (!retry && !body && !anexo) return;
    setBusy(true);
    try {
      let id = retry?.id;
      if (!id) {
        const extra = anexo ? await subirAnexo(anexo, body) : { body };
        const { data, error } = await sb().from('messages').insert({ lead_id: c.lead_id, identity_id: c.id, channel: 'whatsapp', direction: 'out', ...extra, status: 'pendente', client_key: crypto.randomUUID() }).select('id').single();
        if (error) throw error;
        id = (data as { id: string }).id; setText(''); tirarAnexo();
      }
      const r = await callFn('whatsapp-send', { message_id: id });
      if (!r.ok) toast(r.error || 'Não consegui enviar.', 'erro');
      else if (c.lead_id && r.status === 'enviada') actions.autoStage(c.lead_id, 'conversando', 'a equipe respondeu pelo CRM');
    } catch (e) { toast(errMsg(e), 'erro'); }
    setBusy(false); void load();
  };
  const setCat = async (v: string) => {
    let patch: Record<string, unknown>;
    if (v === 'auto') {
      const k = classifyChat(msgs || [], {});
      patch = { category: k.categoria, interest: k.interesse, reason: k.motivo, category_manual: false, classified_at: new Date().toISOString() };
    } else patch = { category: v, category_manual: true };
    const { error } = await sb().from('channel_identities').update(patch).eq('id', c.id);
    if (error) toast(errMsg(error), 'erro'); else toast(v === 'auto' ? 'Classificação automática.' : 'Tipo da conversa atualizado.');
  };
  const marcarLead = async () => {
    const id = await rpc<string>('wa_to_lead', { p_identity: c.id });
    if (id) { toast(lead?.removido ? 'Voltou para os leads, com o histórico.' : 'Marcado como lead.'); await actions.reloadLeads(); onChanged(); }
  };
  const removerLead = () => {
    if (!lead) return;
    if (confirm(`Remover ${nomeDe(c)} dos leads? A conversa continua aqui e ele não volta sozinho se mandar mensagem.`)) { actions.removeLead(lead.id); toast('Removido dos leads. A conversa continua guardada.'); }
  };
  const arquivar = async () => {
    const { error } = await sb().from('channel_identities').update({ archived: !c.archived }).eq('id', c.id);
    if (error) toast(errMsg(error), 'erro'); else toast(c.archived ? 'Conversa de volta à lista.' : 'Conversa arquivada. Volta sozinha se o contato escrever.');
  };
  const enter = (e: React.KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } };
  let dia = '';
  return (
    <div className={'wa-chat' + (arrasta ? ' drop' : '')}
      onDragOver={(e) => { if (oficial && janela && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setArrasta(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setArrasta(false); }}
      onDrop={(e) => { setArrasta(false); if (oficial && janela && e.dataTransfer.files[0]) { e.preventDefault(); void anexar(e.dataTransfer.files[0]); } }}>
      <header className="wa-ch">
        <button className="ib wa-back" onClick={onBack} aria-label="Voltar para a lista"><Ico n="arrow" s={18} /></button>
        <Foto c={c} size={40} />
        <div className="wa-ch-n"><b>{nomeDe(c)}</b><small>{fmtPhone(c.external_id)}{lead && !lead.removido && leadNome ? ` · lead ${leadNome}` : lead?.removido ? ' · fora dos leads' : ''}{c.display_name && c.display_name !== nomeDe(c) ? ` · no WhatsApp: ${c.display_name}` : ''}</small></div>
        <div className="wa-ch-a">
          <select value={c.category_manual ? c.category : 'auto'} onChange={(e) => void setCat(e.target.value)} aria-label="Tipo da conversa" title={c.category_manual ? 'Escolhido à mão' : `Automático: ${c.category ? CATEGORIA[c.category].rotulo : 'sem classificação'}`}>
            <option value="auto">Automático{!c.category_manual && c.category ? ` · ${CATEGORIA[c.category].rotulo}` : ''}</option>
            {(Object.keys(CATEGORIA) as Categoria[]).map((k) => <option key={k} value={k}>{CATEGORIA[k].rotulo}</option>)}
          </select>
          {lead && !lead.removido ? <>
            <button className="btn sm" onClick={() => onLead(lead.id)}><Ico n="inbox" s={14} /> Abrir lead</button>
            <button className="btn sm gh" onClick={removerLead}><Ico n="x" s={14} /> Remover dos leads</button>
          </> : <button className="btn sm pri" onClick={() => void marcarLead()}><Ico n="plus" s={14} /> Marcar como lead</button>}
          <button className="ib" onClick={() => void arquivar()} aria-label={c.archived ? 'Desarquivar' : 'Arquivar'} title={c.archived ? 'Desarquivar' : 'Arquivar'}><Ico n="box" s={17} /></button>
        </div>
      </header>
      {c.awaiting && <AwaitBar c={{ id: c.id, awaiting: c.awaiting, awaiting_since: c.awaiting_since || null }} onChanged={onChanged} />}
      {(c.interest || c.reason) && <div className="wa-why"><TempDot c={c} />{c.category && <CatChip c={c} />}<span>{c.reason}{c.classified_at ? ` · ${dataBR(c.classified_at)}` : ''}</span></div>}
      <div className="wa-msgs conv-list" aria-live="polite">
        {msgs === null ? <p className="mut">Carregando…</p> : msgs.length ? msgs.map((m) => {
          const d = dataHoraBR(m.created_at).slice(0, 10); const novo = d !== dia; dia = d;
          return (
            <React.Fragment key={m.id}>
              {novo && <div className="conv-day"><span>{d}</span></div>}
              <div className={'bub ' + (m.direction === 'in' ? 'b-in' : 'b-out') + (m.status === 'falhou' ? ' fail' : '')}>
                {m.is_auto && <div className="bub-h">Automática · não conta como resposta</div>}
                {m.media_type && <Midia m={m} onRetry={() => void rebaixar(m)} />}
                {(m.media_type ? legenda(m) : m.body) && <p>{m.media_type ? legenda(m) : m.body}</p>}
                <div className="bub-s"><time>{dataHoraBR(m.created_at).slice(-5)}</time>
                  {m.direction === 'out' && <span className={'tick ' + m.status} title={STATUS[m.status] || m.status}>{TICK[m.status] || STATUS[m.status] || m.status}</span>}
                  {m.error && <span className="err">{m.error}</span>}
                  {m.direction === 'out' && (m.status === 'falhou' || m.status === 'pendente') && <button className="btn sm" disabled={busy} onClick={() => void send(m)}><Ico n="refresh" s={12} /> Tentar de novo</button>}
                </div>
              </div>
            </React.Fragment>);
        }) : <Empty icon="chat" title="Nenhuma mensagem" text="Escreva abaixo para começar a conversa." />}
        <div ref={endRef} />
      </div>
      {!janela && msgs !== null ? <div className="wa-tpl">
        <p><Ico n="clock" s={15} /><span>{ultimaIn ? 'O cliente não escreve há mais de 24 h.' : 'Este contato ainda não escreveu para a empresa.'} Pela API oficial, primeiro vai um <b>modelo aprovado</b>; quando ele responder, a conversa fica livre por 24 h.</span></p>
        <div className="wa-tpl-f">
          <input value={tpl.name} onChange={(e) => setTpl({ ...tpl, name: e.target.value })} aria-label="Nome do modelo" placeholder="nome_do_modelo" />
          <input value={tpl.lang} onChange={(e) => setTpl({ ...tpl, lang: e.target.value })} aria-label="Idioma do modelo" placeholder="pt_BR" className="wa-tpl-l" />
          <input value={tpl.var1} onChange={(e) => setTpl({ ...tpl, var1: e.target.value })} aria-label="Texto da variável {{1}} (se o modelo tiver)" placeholder="{{1}} (opcional)" />
          <button className="btn sm pri" disabled={busy || !tpl.name.trim()} onClick={() => void sendTemplate()}><Ico n="send" s={14} /> Enviar modelo</button>
        </div>
      </div> : <>
        {anexo && <div className="wa-anx" role="group" aria-label="Arquivo para enviar">
          {anexo.preview ? <img src={anexo.preview} alt="" /> : <span className="wa-anx-i"><Ico n={anexo.kind === 'image' ? 'image' : 'file'} s={20} /></span>}
          <span className="wa-anx-n"><b>{anexo.name}</b><small>{tamanho(anexo.blob.size)}{anexo.kind === 'audio' ? ' · áudio não leva legenda' : ' · escreva a legenda abaixo (opcional)'}</small></span>
          <button className="ib" onClick={tirarAnexo} aria-label="Tirar arquivo" title="Tirar arquivo"><Ico n="x" s={16} /></button>
        </div>}
        <div className="conv-bar wa-bar">
          <input ref={fileRef} type="file" hidden accept="image/*,video/mp4,video/3gpp,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt" onChange={(e) => { void anexar(e.target.files?.[0]); e.target.value = ''; }} />
          {oficial && <button className="ib wa-clip" onClick={() => fileRef.current?.click()} disabled={busy} aria-label="Anexar arquivo" title="Anexar foto, vídeo, áudio ou PDF"><Ico n="clip" s={19} /></button>}
          <textarea rows={1} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={enter} placeholder={anexo ? 'Legenda (opcional)' : `Mensagem para ${nomeDe(c)}`} aria-label="Mensagem"
            onPaste={(e) => { const f = oficial ? Array.from(e.clipboardData.files)[0] : undefined; if (f) { e.preventDefault(); void anexar(f); } }} />
          <button className="conv-send" disabled={busy || (!text.trim() && !anexo)} onClick={() => void send()} aria-label="Enviar" title="Enviar (Enter) · Shift+Enter pula linha"><Ico n="send" s={18} /></button>
        </div>
      </>}
    </div>
  );
}

function NovaConversa({ onClose, onOpen }: { onClose: () => void; onOpen: (id: string) => void }) {
  const [tel, setTel] = useState('');
  const [nome, setNome] = useState('');
  const [busy, setBusy] = useState(false);
  const num = toWa(tel);
  const valido = num.startsWith('55') && (num.length === 12 || num.length === 13);
  const abrir = async () => {
    setBusy(true);
    try {
      let { data } = await sb().from('channel_identities').select('id').eq('channel', 'whatsapp').eq('external_id', num).maybeSingle();
      if (!data) {
        const r = await sb().from('channel_identities').insert({ channel: 'whatsapp', external_id: num, display_name: nome.trim() }).select('id').single();
        if (r.error) throw r.error;
        data = r.data;
      }
      onOpen((data as { id: string }).id);
    } catch (e) { toast(errMsg(e), 'erro'); }
    setBusy(false);
  };
  return (
    <Modal title="Nova conversa" onClose={onClose} foot={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn pri" disabled={!valido || busy} onClick={() => void abrir()}>Abrir conversa</button></>}>
      <Field label="WhatsApp do contato *" hint={tel && !valido ? 'Digite DDD + número, ex.: (19) 99999-0000' : undefined}><input value={tel} onChange={(e) => setTel(e.target.value)} placeholder="(19) 99999-0000" inputMode="tel" autoFocus /></Field>
      <Field label="Nome (opcional)"><input value={nome} onChange={(e) => setNome(e.target.value)} /></Field>
      <p className="mut" style={{ fontSize: 13 }}>Para evitar bloqueio do número, mande mensagem só para quem conhece a empresa ou pediu contato.</p>
    </Modal>
  );
}
