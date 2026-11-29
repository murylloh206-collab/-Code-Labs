import React, { useEffect, useMemo, useState } from 'react';
import { Avatar, Empty, Field, Modal } from '../components';
import { CLoader, Ico } from '../icons';
import { useNav } from '../App';
import { actions, personName, toast, useDb } from '../lib/store';
import { useAuth } from '../lib/auth';
import { errMsg, sb } from '../lib/supa';
import { insertRow, reload, updateRow, useLive } from '../lib/live';
import { addDaysYmd, dataBR, dataHoraBR, diaCurto, fromSp, spHm, spYmd } from '../lib/tz';
import { reaisCurto } from '../lib/money';
import { draft, faltando, toPublic, valorOpcao, type Conteudo, type OfertaPublica, type Opcao, type Secao } from '../lib/presentation';
import { presentPreview, presentSaved } from '../lib/presenter';
import type { Lead } from '../types';

export type Meeting = {
  id: string; lead_id: string | null; title: string; objective: string; starts_at: string; duration_min: number; location: string;
  status: 'agendada' | 'realizada' | 'cancelada'; needs: string[]; internal_notes: string; simulation_id: string | null;
  outcome: 'avancou' | 'sem_decisao' | 'ganho' | 'perdido' | null; outcome_notes: string; objections: string; next_step: string;
  next_owner: string | null; follow_up_at: string | null; created_at: string;
};
export type SimRow = { id: string; lead_id: string | null; version: number; kind: string; name: string; offer: OfertaPublica; upfront_cents: number; monthly_cents: number; months: number; total_cents: number; created_at: string };
type PresRow = { id: string; version: number; title: string; content: Conteudo; prices: Opcao[]; created_at: string; created_by: string | null };

export const OUTCOME: Record<NonNullable<Meeting['outcome']>, { label: string; tone: string }> = {
  avancou: { label: 'Avançou', tone: 'g' }, sem_decisao: { label: 'Sem decisão', tone: 'y' }, ganho: { label: 'Ganho', tone: 'g' }, perdido: { label: 'Perdido', tone: 'r' },
};
const STATUS: Record<Meeting['status'], string> = { agendada: 'Agendada', realizada: 'Realizada', cancelada: 'Cancelada' };

export default function Meetings() {
  const { arg, clearArg } = useNav();
  const { rows, loaded, error } = useLive<Meeting>('meetings');
  const [open, setOpen] = useState<string | null>(null);
  const [novo, setNovo] = useState<string | null>(null); // lead id ('' = sem lead)
  const [tab, setTab] = useState<'proximas' | 'realizadas' | 'todas'>('proximas');
  const [startTab, setStartTab] = useState<Tab>('prep');
  useEffect(() => {
    if (!arg) return;
    if (arg.startsWith('nova')) setNovo(arg.split(':')[1] || '');
    else if (arg.startsWith('apresentar:')) { setOpen(arg.split(':')[1]); setStartTab('apresentacao'); }
    else setOpen(arg);
    clearArg();
  }, [arg]); // eslint-disable-line
  const db = useDb();
  const agora = new Date().toISOString();
  const list = rows.filter((m) => (tab === 'proximas' ? m.status === 'agendada' : tab === 'realizadas' ? m.status !== 'agendada' : true))
    .sort((a, b) => (tab === 'proximas' ? a.starts_at.localeCompare(b.starts_at) : b.starts_at.localeCompare(a.starts_at)));
  const cur = rows.find((m) => m.id === open);
  if (cur) return <MeetingDetail m={cur} onBack={() => { setOpen(null); setStartTab('prep'); }} startTab={startTab} />;

  return (
    <>
      <div className="ph">
        <div><h1>Reuniões</h1><p>Prepare, apresente no tablet e registre o resultado de cada conversa com cliente.</p></div>
        <div className="acts"><button className="btn pri" onClick={() => setNovo('')}><Ico n="plus" s={16} /> Nova reunião</button></div>
      </div>
      <div className="tbar"><div className="seg">{(['proximas', 'realizadas', 'todas'] as const).map((t) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{{ proximas: 'Próximas', realizadas: 'Realizadas e canceladas', todas: 'Todas' }[t]}</button>)}</div></div>
      {error && <div className="banner bad"><Ico n="alert" s={18} /><span>Não consegui carregar as reuniões. {error}</span></div>}
      <div className="card" style={{ padding: 0 }}>
        {!loaded ? <div className="center-pad"><CLoader size={36} /></div> : list.length ? (
          <div className="mlist">{list.map((m) => {
            const lead = db.leads.find((l) => l.id === m.lead_id);
            const atrasada = m.status === 'agendada' && m.starts_at < agora;
            return (
              <button key={m.id} className="mrow" onClick={() => setOpen(m.id)}>
                <div className="mdate"><b>{spHm(m.starts_at)}</b><small>{diaCurto(m.starts_at)}</small></div>
                <div className="mrbody"><b>{m.title}</b><span>{lead?.empresa || 'Sem cliente'}{m.location ? ` · ${m.location}` : ''}</span></div>
                <div className="mtags">
                  {atrasada && <span className="chip r">Passou do horário</span>}
                  <span className={'chip ' + (m.status === 'agendada' ? '' : 'n')}>{STATUS[m.status]}</span>
                  {m.outcome && <span className={'chip ' + OUTCOME[m.outcome].tone}>{OUTCOME[m.outcome].label}</span>}
                </div>
                <Ico n="arrow" s={16} />
              </button>
            );
          })}</div>
        ) : <Empty icon="cal" title={tab === 'proximas' ? 'Nenhuma reunião marcada' : 'Nada por aqui ainda'} text="Agende uma reunião a partir de um lead ou pelo botão Nova reunião." action={<button className="btn pri" onClick={() => setNovo('')}><Ico n="plus" s={16} /> Nova reunião</button>} />}
      </div>
      {novo !== null && <NewMeeting leadId={novo} onClose={() => setNovo(null)} onCreated={(id) => { setNovo(null); setOpen(id); }} />}
    </>
  );
}

export function NewMeeting({ leadId, onClose, onCreated }: { leadId: string; onClose: () => void; onCreated: (id: string) => void }) {
  const db = useDb();
  const lead = db.leads.find((l) => l.id === leadId);
  const [f, setF] = useState({ lead: leadId, title: lead ? `Reunião com ${lead.empresa}` : '', objective: '', date: addDaysYmd(spYmd(), 1), time: '10:00', duration: 60, location: '' });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!f.title.trim()) { toast('Dê um nome para a reunião.', 'erro'); return; }
    if (!f.lead) { toast('Escolha o cliente (lead) da reunião.', 'erro'); return; }
    setBusy(true);
    const r = await insertRow<Meeting>('meetings', { lead_id: f.lead, title: f.title.trim(), objective: f.objective.trim(), starts_at: fromSp(f.date, f.time), duration_min: f.duration, location: f.location.trim() });
    setBusy(false);
    if (r) { toast('Reunião agendada. Ela já aparece no calendário.'); onCreated(r.id); }
  };
  return (
    <Modal title="Nova reunião" onClose={onClose} foot={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn pri" disabled={busy} onClick={() => void save()}><Ico n="check" s={16} /> Agendar</button></>}>
      <Field label="Cliente (lead) *"><select value={f.lead} onChange={(e) => { const l = db.leads.find((x) => x.id === e.target.value); setF({ ...f, lead: e.target.value, title: f.title || (l ? `Reunião com ${l.empresa}` : '') }); }}><option value="">Escolha…</option>{db.leads.filter((l) => l.estagio !== 'perdido').map((l) => <option key={l.id} value={l.id}>{l.empresa}{l.contato ? ` · ${l.contato}` : ''}</option>)}</select></Field>
      <Field label="Nome da reunião *"><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={200} /></Field>
      <Field label="Objetivo" hint="Aparece na abertura da apresentação."><input value={f.objective} onChange={(e) => setF({ ...f, objective: e.target.value })} placeholder="Ex.: mostrar o site catálogo e o CRM de vendas" /></Field>
      <div className="grid3">
        <Field label="Dia"><input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Horário (24 h)"><input type="time" value={f.time} step={300} onChange={(e) => setF({ ...f, time: e.target.value })} /></Field>
        <Field label="Duração"><select value={f.duration} onChange={(e) => setF({ ...f, duration: Number(e.target.value) })}>{[30, 45, 60, 90, 120].map((n) => <option key={n} value={n}>{n} min</option>)}</select></Field>
      </div>
      <Field label="Local"><input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder="Ex.: na loja, por vídeo" /></Field>
    </Modal>
  );
}

type Tab = 'prep' | 'apresentacao' | 'resultado';
function MeetingDetail({ m, onBack, startTab }: { m: Meeting; onBack: () => void; startTab: Tab }) {
  const db = useDb();
  const { go } = useNav();
  const lead = db.leads.find((l) => l.id === m.lead_id);
  const [tab, setTab] = useState<Tab>(startTab);
  const [when, setWhen] = useState({ date: spYmd(m.starts_at), time: spHm(m.starts_at) });
  useEffect(() => setWhen({ date: spYmd(m.starts_at), time: spHm(m.starts_at) }), [m.starts_at]);
  const changed = when.date !== spYmd(m.starts_at) || when.time !== spHm(m.starts_at);

  return (
    <>
      <button className="btn gh sm back" onClick={onBack}><Ico n="arrow" s={14} style={{ transform: 'rotate(180deg)' }} /> Reuniões</button>
      <div className="ph">
        <div><h1>{m.title}</h1><p>{lead ? <button className="linkbtn" onClick={() => go('leads', lead.id)}>{lead.empresa}</button> : 'Sem cliente'} · {dataHoraBR(m.starts_at)} · {m.duration_min} min{m.location ? ` · ${m.location}` : ''}</p></div>
        <div className="acts">
          <div className="resched"><input type="date" value={when.date} onChange={(e) => setWhen({ ...when, date: e.target.value })} aria-label="Novo dia" /><input type="time" value={when.time} onChange={(e) => setWhen({ ...when, time: e.target.value })} aria-label="Novo horário" />
            {changed && <button className="btn sm pri" onClick={async () => { if (await updateRow('meetings', m.id, { starts_at: fromSp(when.date, when.time) })) toast('Reunião remarcada no calendário, no início e no lead.'); }}>Remarcar</button>}</div>
          {m.status === 'agendada' && <button className="btn sm bad" onClick={async () => { if (confirm('Cancelar esta reunião? Ela sai do calendário.')) await updateRow('meetings', m.id, { status: 'cancelada' }); }}>Cancelar reunião</button>}
        </div>
      </div>
      <div className="seg tabs-lg" role="tablist">
        {([['prep', 'Preparação', 'edit'], ['apresentacao', 'Apresentação', 'present'], ['resultado', 'Resultado', 'check']] as [Tab, string, string][]).map(([k, l, i]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><Ico n={i} s={15} />{l}</button>)}
      </div>
      {tab === 'prep' && <Prep m={m} lead={lead} onGo={() => setTab('apresentacao')} />}
      {tab === 'apresentacao' && <Builder m={m} lead={lead} />}
      {tab === 'resultado' && <Outcome m={m} lead={lead} />}
    </>
  );
}

function Prep({ m, lead, onGo }: { m: Meeting; lead?: Lead; onGo: () => void }) {
  const { go } = useNav();
  const sims = useLive<SimRow>('crm_simulations').rows.filter((s) => s.lead_id === m.lead_id);
  const [f, setF] = useState({ objective: m.objective, needs: m.needs.length ? m.needs : [''], internal_notes: m.internal_notes, simulation_id: m.simulation_id || '' });
  const dirty = JSON.stringify(f) !== JSON.stringify({ objective: m.objective, needs: m.needs.length ? m.needs : [''], internal_notes: m.internal_notes, simulation_id: m.simulation_id || '' });
  const save = async () => updateRow('meetings', m.id, { objective: f.objective.trim(), needs: f.needs.map((x) => x.trim()).filter(Boolean), internal_notes: f.internal_notes, simulation_id: f.simulation_id || null });
  return (
    <div className="cols" style={{ gridTemplateColumns: '1.2fr 1fr' }}>
      <div className="card stack">
        <h3><Ico n="target" s={18} /> O que o cliente quer</h3>
        <Field label="Objetivo da reunião"><input value={f.objective} onChange={(e) => setF({ ...f, objective: e.target.value })} placeholder="Ex.: mostrar como o site e o CRM resolvem o atendimento dos vendedores" /></Field>
        <div className="fld"><span>Necessidades confirmadas (com as palavras do cliente)</span>
          {f.needs.map((n, i) => <div key={i} className="needrow"><input className="inp" value={n} placeholder="Ex.: perder menos clientes que chamam no WhatsApp" onChange={(e) => setF({ ...f, needs: f.needs.map((x, k) => (k === i ? e.target.value : x)) })} /><button className="ib" aria-label="Remover" onClick={() => setF({ ...f, needs: f.needs.filter((_, k) => k !== i) })}><Ico n="trash" s={15} /></button></div>)}
          <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => setF({ ...f, needs: [...f.needs, ''] })}><Ico n="plus" s={14} /> Adicionar necessidade</button>
        </div>
        {lead?.resumo && <div className="bot"><h4><Ico n="chat" s={15} /> O que o cliente contou</h4><p>{lead.resumo}</p></div>}
      </div>
      <div className="stack">
        <div className="card stack">
          <h3><Ico n="pie" s={18} /> Simulação da oferta</h3>
          {sims.length ? <Field label="Usar a simulação"><select value={f.simulation_id} onChange={(e) => setF({ ...f, simulation_id: e.target.value })}><option value="">Nenhuma</option>{sims.map((s) => <option key={s.id} value={s.id}>v{s.version} · {s.name} · {reaisCurto(s.total_cents)}</option>)}</select></Field>
            : <p className="mut">Ainda não há simulação para este cliente.</p>}
          <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => go('simulacao', `crm:${m.lead_id || ''}:${m.id}`)}><Ico n="plus" s={14} /> Simular CRM para este cliente</button>
        </div>
        <div className="card stack internal">
          <h3><Ico n="lock" s={18} /> Notas internas<em>não vão para a apresentação</em></h3>
          <Field label="Custos, margem, estratégia, cuidados"><textarea value={f.internal_notes} onChange={(e) => setF({ ...f, internal_notes: e.target.value })} placeholder="Ex.: o sócio decide sozinho; aceitar até 10% de desconto no Profissional" /></Field>
        </div>
        <div className="row-end"><button className="btn pri" disabled={!dirty} onClick={async () => { if (await save()) toast('Preparação salva.'); }}><Ico n="check" s={16} /> {dirty ? 'Salvar preparação' : 'Salvo'}</button><button className="btn" onClick={async () => { if (dirty) await save(); onGo(); }}><Ico n="present" s={16} /> Montar apresentação</button></div>
      </div>
    </div>
  );
}

function Builder({ m, lead }: { m: Meeting; lead?: Lead }) {
  const db = useDb();
  const sims = useLive<SimRow>('crm_simulations').rows;
  const sim = sims.find((s) => s.id === m.simulation_id);
  const [versions, setVersions] = useState<PresRow[] | null>(null);
  const [c, setC] = useState<Conteudo | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    const { data, error } = await sb().from('presentations').select('*').eq('meeting_id', m.id).order('version', { ascending: false });
    if (error) { toast(errMsg(error), 'erro'); setVersions([]); return; }
    setVersions(data as PresRow[]);
    if (!c && data.length) setC((data[0] as PresRow).content);
  };
  useEffect(() => { void load(); }, [m.id]); // eslint-disable-line
  const gerar = () => {
    if (c && !confirm('Gerar de novo a partir da preparação? As edições desta tela que não foram salvas se perdem.')) return;
    setC(draft(lead, { title: m.title, objective: m.objective, needs: m.needs }, sim?.offer || null, db.settings.empresa.nome || '<Code> Labs'));
  };
  const falta = c ? faltando(lead, { title: m.title, objective: m.objective, needs: m.needs }, c) : [];
  const upd = (id: string, p: Partial<Secao>) => setC((x) => x && { secoes: x.secoes.map((s) => (s.id === id ? { ...s, ...p } : s)) });
  const move = (id: string, d: number) => setC((x) => {
    if (!x) return x;
    const arr = [...x.secoes].sort((a, b) => a.ordem - b.ordem);
    const i = arr.findIndex((s) => s.id === id), j = i + d;
    if (j < 0 || j >= arr.length) return x;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    return { secoes: arr.map((s, k) => ({ ...s, ordem: k + 1 })) };
  });
  const prices = (cc: Conteudo) => cc.secoes.filter((s) => s.visivel && (s.tipo === 'precos' || s.tipo === 'comparacao')).flatMap((s) => s.opcoes || []).filter((o, i, a) => a.findIndex((x) => x.nome === o.nome) === i);
  const salvar = async () => {
    if (!c) return;
    setBusy(true);
    const { error } = await sb().from('presentations').insert({ meeting_id: m.id, title: `${lead?.empresa || m.title}`, content: c, prices: prices(c) });
    setBusy(false);
    if (error) { toast(errMsg(error), 'erro'); return; }
    toast('Versão salva com os preços mostrados.');
    void load();
  };
  const empresa = db.settings.empresa;
  const preview = () => c && presentPreview(toPublic(c, { titulo: lead?.empresa || m.title, cliente: lead?.empresa || '', empresa: { nome: empresa.nome, site: empresa.site, whatsapp: empresa.whatsapp, instagram: empresa.instagram } }));
  const ofertas = sim?.offer?.opcoes || [];

  if (!versions) return <div className="center-pad"><CLoader size={36} /></div>;
  return (
    <div className="builder">
      <div className="stack">
        {!c ? (
          <div className="card"><Empty icon="present" title="Nenhuma apresentação ainda" text="Gere um rascunho com o que foi anotado na preparação e com a simulação escolhida. Depois é só ajustar." action={<button className="btn pri" onClick={gerar}><Ico n="spark" s={16} /> Gerar apresentação</button>} /></div>
        ) : (
          <>
            <div className="card row-between">
              <div><b>Rascunho</b><small className="mut" style={{ display: 'block' }}>Edite os textos, esconda ou reordene as telas e escolha as opções de preço.</small></div>
              <div className="acts"><button className="btn sm" onClick={gerar}><Ico n="refresh" s={14} /> Gerar de novo</button><button className="btn sm" onClick={preview}><Ico n="eye" s={14} /> Pré-visualizar</button><button className="btn sm pri" disabled={busy} onClick={() => void salvar()}><Ico n="check" s={14} /> Salvar versão</button></div>
            </div>
            {falta.length > 0 && <div className="warn" role="status"><Ico n="alert" s={16} /><span><b>Falta preencher:</b> {falta.join(' ')}</span></div>}
            {[...c.secoes].sort((a, b) => a.ordem - b.ordem).map((s, k, arr) => (
              <div key={s.id} className={'card secedit' + (s.visivel ? '' : ' off')}>
                <div className="se-h">
                  <span className="se-n">{k + 1}</span><b>{SEC_LABEL[s.tipo]}{s.demo ? ` · ${DEMO_LABEL[s.demo]}` : ''}</b>
                  <div className="acts">
                    <button className="ib" onClick={() => move(s.id, -1)} disabled={k === 0} aria-label="Subir"><Ico n="up" s={15} /></button>
                    <button className="ib" onClick={() => move(s.id, 1)} disabled={k === arr.length - 1} aria-label="Descer"><Ico n="down" s={15} /></button>
                    <label className="switch"><input type="checkbox" checked={s.visivel} onChange={(e) => upd(s.id, { visivel: e.target.checked })} /><span>{s.visivel ? 'Mostrar' : 'Escondida'}</span></label>
                  </div>
                </div>
                {s.visivel && <div className="se-b">
                  <input className="inp" value={s.titulo || ''} onChange={(e) => upd(s.id, { titulo: e.target.value })} placeholder="Título" aria-label="Título da tela" />
                  {(s.tipo === 'abertura') && <input className="inp" value={s.subtitulo || ''} onChange={(e) => upd(s.id, { subtitulo: e.target.value })} placeholder="Objetivo da reunião" aria-label="Subtítulo" />}
                  {['abertura', 'demo', 'proximo'].includes(s.tipo) && <textarea className="inp" value={s.texto || ''} onChange={(e) => upd(s.id, { texto: e.target.value })} placeholder="Texto" aria-label="Texto" />}
                  {['necessidade', 'incluso'].includes(s.tipo) && <textarea className="inp" rows={4} value={(s.itens || []).join('\n')} onChange={(e) => upd(s.id, { itens: e.target.value.split('\n') })} placeholder="Um item por linha" aria-label="Itens, um por linha" />}
                  {s.tipo === 'demo' && <textarea className="inp" rows={3} value={(s.passos || []).join('\n')} onChange={(e) => upd(s.id, { passos: e.target.value.split('\n').filter(Boolean) })} placeholder="Passos da demonstração, um por linha" aria-label="Passos" />}
                  {s.tipo === 'etapas' && <textarea className="inp" rows={4} value={(s.etapas || []).map((e) => `${e.nome} | ${e.prazo}`).join('\n')} onChange={(e) => upd(s.id, { etapas: e.target.value.split('\n').filter(Boolean).map((ln) => { const [nome, prazo] = ln.split('|'); return { nome: (nome || '').trim(), prazo: (prazo || '').trim() }; }) })} placeholder="Etapa | prazo (uma por linha)" aria-label="Etapas" />}
                  {(s.tipo === 'precos' || s.tipo === 'comparacao') && (
                    <div className="optpick">
                      {ofertas.length ? ofertas.map((o) => { const on = !!s.opcoes?.some((x) => x.nome === o.nome); return (
                        <label key={o.nome} className={'opt' + (on ? ' on' : '')}><input type="checkbox" checked={on} onChange={(e) => upd(s.id, { opcoes: e.target.checked ? [...(s.opcoes || []), o] : (s.opcoes || []).filter((x) => x.nome !== o.nome) })} /><span><b>{o.nome}</b><small>{valorOpcao(o)} · total {reaisCurto(o.total)}</small></span></label>); })
                        : (s.opcoes || []).length ? (s.opcoes || []).map((o) => <div key={o.nome} className="opt on"><span><b>{o.nome}</b><small>{valorOpcao(o)} · total {reaisCurto(o.total)}</small></span></div>)
                        : <p className="mut">Escolha uma simulação na preparação para trazer as opções de preço.</p>}
                    </div>
                  )}
                </div>}
              </div>
            ))}
          </>
        )}
      </div>
      <div className="stack">
        <div className="card stack">
          <h3><Ico n="present" s={18} /> Apresentar</h3>
          <p className="mut">Abre só o que é para o cliente, sem custos nem notas internas. No tablet, use “Entrar em tela cheia” dentro da apresentação.</p>
          {versions.length ? <button className="btn pri big" onClick={() => void presentSaved(versions[0].id, true)}><Ico n="present" s={18} /> Apresentar versão {versions[0].version}</button> : <p className="mut">Salve uma versão para apresentar.</p>}
        </div>
        <div className="card">
          <h3><Ico n="list" s={18} /> Versões salvas</h3>
          {versions.length ? <div className="list">{versions.map((v) => (
            <div key={v.id} className="li vrow">
              <div className="t"><b>Versão {v.version}</b><span>{dataHoraBR(v.created_at)} · {personName(v.created_by)}</span>
                <span className="vprices">{(v.prices || []).map((o) => `${o.nome}: ${reaisCurto(o.total)}`).join(' · ') || 'sem preços'}</span></div>
              <button className="btn sm" onClick={() => setC(v.content)}>Editar a partir desta</button>
              <button className="btn sm" onClick={() => void presentSaved(v.id, true)}><Ico n="present" s={14} /> Apresentar</button>
            </div>))}</div> : <Empty icon="list" title="Nenhuma versão" text="Cada versão guarda o texto e os preços mostrados naquele dia." />}
        </div>
      </div>
    </div>
  );
}
const SEC_LABEL: Record<Secao['tipo'], string> = { abertura: 'Abertura', necessidade: 'O que querem resolver', demo: 'Demonstração', incluso: 'O que está incluso', comparacao: 'Comparação de opções', precos: 'Valores', etapas: 'Etapas de entrega', proximo: 'Próximo passo' };
const DEMO_LABEL: Record<string, string> = { site_catalogo: 'site e busca', site_painel: 'painel da loja', crm_fluxo: 'fluxo do CRM', whatsapp_crm: 'conversas no CRM', sob_medida: 'sob medida' };

function Outcome({ m, lead }: { m: Meeting; lead?: Lead }) {
  const db = useDb();
  const { profile: me } = useAuth();
  const [f, setF] = useState({
    outcome: m.outcome || '', outcome_notes: m.outcome_notes, objections: m.objections, next_step: m.next_step,
    next_owner: m.next_owner || me?.id || '', fdate: m.follow_up_at ? spYmd(m.follow_up_at) : addDaysYmd(spYmd(), 2), ftime: m.follow_up_at ? spHm(m.follow_up_at) : '10:00', follow: !!m.follow_up_at || !m.outcome,
  });
  const [busy, setBusy] = useState(false);
  const decisao = f.outcome === 'ganho' || f.outcome === 'perdido';
  const save = async () => {
    if (!f.outcome) { toast('Escolha como terminou a reunião.', 'erro'); return; }
    if (decisao && f.outcome_notes.trim().length < 5) { toast(f.outcome === 'ganho' ? 'Registre o que foi fechado (escopo, valor, condição).' : 'Registre o motivo da perda.', 'erro'); return; }
    if (!decisao && !f.next_step.trim()) { toast('Escreva qual é o próximo passo.', 'erro'); return; }
    setBusy(true);
    const ok = await updateRow('meetings', m.id, {
      status: 'realizada', outcome: f.outcome, outcome_notes: f.outcome_notes.trim(), objections: f.objections.trim(), next_step: f.next_step.trim(),
      next_owner: f.next_owner || null, follow_up_at: f.follow && !decisao ? fromSp(f.fdate, f.ftime) : null,
    });
    if (ok && lead) {
      if (f.outcome === 'ganho') actions.updateLead(lead.id, { estagio: 'fechado', lido: true }, `Fechado na reunião "${m.title}": ${f.outcome_notes.trim()}`);
      else if (f.outcome === 'perdido') actions.updateLead(lead.id, { estagio: 'perdido', lido: true }, `Perdido na reunião "${m.title}": ${f.outcome_notes.trim()}`);
      else actions.updateLead(lead.id, { proximoContato: f.follow ? f.fdate : lead.proximoContato, estagio: lead.estagio === 'novo' || lead.estagio === 'conversando' ? 'proposta' : lead.estagio }, `Reunião "${m.title}": ${OUTCOME[f.outcome as 'avancou'].label}. Próximo passo: ${f.next_step.trim()}`);
    }
    setBusy(false);
    if (ok) { toast('Resultado registrado.' + (f.follow && !decisao ? ' O retorno já está no calendário.' : '')); void reload('calendar_events'); }
  };
  return (
    <div className="cols" style={{ gridTemplateColumns: '1.2fr 1fr' }}>
      <div className="card stack">
        <h3><Ico n="check" s={18} /> Como terminou</h3>
        <div className="outs">{(Object.keys(OUTCOME) as (keyof typeof OUTCOME)[]).map((k) => <button key={k} className={'out ' + OUTCOME[k].tone + (f.outcome === k ? ' on' : '')} onClick={() => setF({ ...f, outcome: k })}>{OUTCOME[k].label}</button>)}</div>
        {decisao && <Field label={f.outcome === 'ganho' ? 'Decisão registrada: o que foi fechado *' : 'Decisão registrada: motivo da perda *'}><textarea value={f.outcome_notes} onChange={(e) => setF({ ...f, outcome_notes: e.target.value })} placeholder={f.outcome === 'ganho' ? 'Ex.: Site + CRM Profissional, 6 meses, entrada no Pix' : 'Ex.: achou caro; vai esperar o fim do ano'} /></Field>}
        <Field label="Objeções que apareceram"><textarea value={f.objections} onChange={(e) => setF({ ...f, objections: e.target.value })} placeholder="Ex.: preço da mensalidade, medo de a equipe não usar" /></Field>
        {!decisao && <Field label="Próximo passo *"><input value={f.next_step} onChange={(e) => setF({ ...f, next_step: e.target.value })} placeholder="Ex.: enviar a proposta por escrito" /></Field>}
        {!decisao && f.outcome !== '' && <Field label="Observações"><textarea value={f.outcome_notes} onChange={(e) => setF({ ...f, outcome_notes: e.target.value })} /></Field>}
      </div>
      <div className="stack">
        {!decisao && <div className="card stack">
          <h3><Ico n="clock" s={18} /> Acompanhamento</h3>
          <Field label="Responsável"><select value={f.next_owner} onChange={(e) => setF({ ...f, next_owner: e.target.value })}>{db.team.filter((p) => p.active && p.role !== 'member').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <label className="check"><input type="checkbox" checked={f.follow} onChange={(e) => setF({ ...f, follow: e.target.checked })} /><span><b>Marcar retorno no calendário</b><small>Aparece no início, no calendário e na caixa de entrada no dia.</small></span></label>
          {f.follow && <div className="grid2"><Field label="Dia"><input type="date" value={f.fdate} onChange={(e) => setF({ ...f, fdate: e.target.value })} /></Field><Field label="Horário"><input type="time" value={f.ftime} onChange={(e) => setF({ ...f, ftime: e.target.value })} /></Field></div>}
        </div>}
        {m.outcome && <div className="card"><h3><Ico n="clock" s={18} /> Registrado</h3><p className="mut" style={{ marginTop: 8 }}>{OUTCOME[m.outcome].label}{m.next_step ? ` · próximo passo: ${m.next_step}` : ''}{m.follow_up_at ? ` · retorno em ${dataHoraBR(m.follow_up_at)}` : ''}{m.next_owner ? ` · com ${personName(m.next_owner)}` : ''}</p></div>}
        <div className="row-end"><button className="btn pri" disabled={busy} onClick={() => void save()}><Ico n="check" s={16} /> Salvar resultado</button></div>
      </div>
    </div>
  );
}

/** Reuniões de um lead (para a ficha do lead). */
export function useLeadMeetings(leadId: string) {
  const { rows } = useLive<Meeting>('meetings');
  return useMemo(() => rows.filter((m) => m.lead_id === leadId).sort((a, b) => b.starts_at.localeCompare(a.starts_at)), [rows, leadId]);
}
