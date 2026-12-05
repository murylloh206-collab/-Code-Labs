import React, { useEffect, useMemo, useState } from 'react';
import { Avatar, Counter, Empty, Meter } from '../components';
import { Ico, Logo } from '../icons';
import { useNav } from '../App';
import { actions, hardest, overdue, todayTasks, useDb } from '../lib/store';
import { can, firstName, greeting, useAuth } from '../lib/auth';
import { siteStats, useEvents } from '../lib/events';
import { DIFF, ROLE_LABEL, type Profile, type Task } from '../types';
import { brl, dateBR, MONTHS, pct, today } from '../lib/util';
import { useLive, useSetting, useUnread, markRead, rpc, reload } from '../lib/live';
import { summary, type Entry, type Opening, type Payment, type Sale } from '../lib/finance';
import { FinKpis } from './Finance';
import { DayModal, KIND, MiniCalendar, evColor, type Ev } from './Calendar';
import { NotifRow, target } from './Inbox';
import { reais } from '../lib/money';
import { AwaitingSection, LeadsHome } from './LeadBits';
import { useLeadInsights } from '../lib/leadsignals';
import { addDaysYmd, diaCurto, mesLongo, monthEnd, monthStart, spHm, spYmd, weekStart } from '../lib/tz';

const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

export function TaskRow({ t, mine, showWho, onOpen }: { t: Task; mine: boolean; showWho?: string; onOpen?: () => void }) {
  const late = t.status === 'todo' && t.due_date < today();
  return (
    <div className={'trow' + (t.status === 'done' ? ' done' : '') + (late ? ' late' : '')}>
      <button className="tcheck" disabled={!mine} onClick={() => void actions.setDone(t.id, t.status !== 'done')} aria-label={t.status === 'done' ? 'Marcar como não feita' : 'Marcar como feita'} title={mine ? '' : 'Só quem recebeu a task pode marcar'}>
        <Ico n="check" s={14} w={3} />
      </button>
      <button className="tbody" onClick={onOpen}>
        <b>{t.title}</b>
        <span>{showWho ? `${showWho} · ` : ''}{late ? `Atrasada desde ${dateBR(t.due_date)}` : t.due_date === today() ? 'Hoje' : dateBR(t.due_date)}{t.template_id ? ' · repete' : ''}</span>
      </button>
      <span className="dchip" style={{ '--c': DIFF[t.difficulty].color } as React.CSSProperties}>{DIFF[t.difficulty].label}</span>
    </div>
  );
}

function Ring({ value, total, size = 120 }: { value: number; total: number; size?: number }) {
  const r = size / 2 - 10, c = 2 * Math.PI * r, k = total ? value / total : 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="ring">
      <circle cx={size / 2} cy={size / 2} r={r} className="rg-bg" />
      {k > 0 && <circle cx={size / 2} cy={size / 2} r={r} className="rg-fg" strokeDasharray={`${c * k} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />}
      <text x="50%" y="48%" textAnchor="middle" className="rg-n">{value}/{total}</text>
      <text x="50%" y="64%" textAnchor="middle" className="rg-l">feitas hoje</text>
    </svg>
  );
}

/** Bloco do admin no Início: dinheiro, semana, contas, calendário e avisos. */
function AdminHome() {
  const { go } = useNav();
  const db = useDb();
  const sales = useLive<Sale>('sales');
  const entries = useLive<Entry>('fin_entries');
  const pays = useLive<Payment>('fin_payments');
  const evs = useLive<Ev>('calendar_events');
  const u = useUnread();
  const opening = useSetting<Opening>('financeiro', { saldo_inicial_cents: 0, data_inicial: monthStart(spYmd()) });
  const [day, setDay] = useState<string | null>(null);
  const hoje = spYmd(), mes = monthStart(hoje);
  useEffect(() => { void rpc<number>('fin_generate_month', { p_month: mes }).then((n) => { if (n) { void reload('fin_entries'); void reload('calendar_events'); } }); }, [mes]);
  const s = useMemo(() => summary(sales.rows, entries.rows, pays.rows, opening, { from: mes, to: monthEnd(mes), label: mesLongo(mes) }), [sales.rows, entries.rows, pays.rows, opening, mes]);
  const ws = weekStart(hoje), we = addDaysYmd(ws, 6);
  const semana = evs.rows.filter((e) => { const d = spYmd(e.starts_at); return d >= ws && d <= we && !e.done && (e.kind === 'reuniao' || e.kind === 'acompanhamento'); }).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const contas = entries.rows.filter((e) => e.type === 'pagar' && !e.cancelled && e.status !== 'pago' && e.due_date <= monthEnd(mes) && (e.due_date >= mes || e.due_date < hoje)).sort((a, b) => a.due_date.localeCompare(b.due_date));
  const unreadIds = new Set(u.unread.map((n) => n.id));
  const { interest } = useLeadInsights(db.leads);
  return (
    <>
      <div className="homeleads">
        <AwaitingSection />
        <LeadsHome interest={interest} />
      </div>
      <FinKpis s={s} mesLabel={mesLongo(mes)} compact />
      <div className="homegrid">
        <div className="card">
          <h3><Ico n="cal" s={18} /> Esta semana<em><button className="btn gh sm" onClick={() => go('calendario')}>Calendário</button></em></h3>
          {semana.length ? <div className="agenda">{semana.slice(0, 7).map((e) => { const lead = db.leads.find((l) => l.id === e.lead_id); return (
            <button key={e.id} className="ag-i" style={{ '--c': evColor(e) } as React.CSSProperties} onClick={() => e.meeting_id ? go('reunioes', e.meeting_id) : go('calendario', e.id)}>
              <span className="ag-t">{diaCurto(spYmd(e.starts_at))}<br />{e.all_day ? 'dia todo' : spHm(e.starts_at)}</span>
              <span className="ag-b"><b><Ico n={KIND[e.kind].icon} s={13} /> {e.title}</b><small>{KIND[e.kind].label}{lead ? ` · ${lead.empresa}` : ''}</small></span>
            </button>); })}</div> : <Empty icon="cal" title="Semana livre" text="Nenhuma reunião ou retorno marcado até domingo." />}
        </div>
        <div className="card">
          <h3><Ico n="down" s={18} /> Contas do mês<em><button className="btn gh sm" onClick={() => go('financeiro')}>Financeiro</button></em></h3>
          {contas.length ? <div className="agenda">{contas.slice(0, 6).map((e) => (
            <button key={e.id} className="ag-i" style={{ '--c': e.due_date < hoje ? 'var(--bad)' : KIND.conta.color } as React.CSSProperties} onClick={() => go('financeiro', 'despesa:' + e.id)}>
              <span className="ag-t">{dateBR(e.due_date).slice(0, 5)}</span>
              <span className="ag-b"><b>{e.description}</b><small>{reais(e.amount_cents - e.paid_cents)}{e.due_date < hoje ? ' · vencida' : e.due_date === hoje ? ' · vence hoje' : ''}</small></span>
            </button>))}{contas.length > 6 && <small className="mut">+ {contas.length - 6} conta(s)</small>}</div> : <Empty icon="check" title="Nenhuma conta em aberto" text="As despesas do mês aparecem aqui." />}
        </div>
        <div className="card">
          <h3><Ico n="cal" s={18} /> Calendário</h3>
          <MiniCalendar onDay={setDay} />
        </div>
        <div className="card">
          <h3><Ico n="bell" s={18} /> Avisos não lidos<em><button className="btn gh sm" onClick={() => go('caixa')}>Caixa de entrada</button></em></h3>
          {u.unread.length ? <div className="nlist">{u.unread.slice(0, 5).map((n) => <NotifRow key={n.id} n={n} compact unread={unreadIds.has(n.id)} onOpen={() => { void markRead([n.id]); const [v, a] = target(n); go(v, a); }} />)}</div> : <Empty icon="check" title="Tudo lido" text="Novos leads e respostas de clientes aparecem aqui." />}
        </div>
      </div>
      {day && <DayModal day={day} onClose={() => setDay(null)} />}
    </>
  );
}

function SiteMini() {
  const { events, loading, error } = useEvents(7);
  const st = useMemo(() => siteStats(events), [events]);
  const { go } = useNav();
  return (
    <div className="card">
      <h3><Ico n="chart" s={18} /> Site nos últimos 7 dias<em><button className="btn gh sm" onClick={() => go('metricas')}>Ver métricas</button></em></h3>
      {error ? <p className="mut" style={{ marginTop: 10 }}>Não consegui ler as métricas: {error}</p> : loading ? <p className="mut" style={{ marginTop: 10 }}>Carregando…</p> : !events.length ? <Empty icon="chart" title="Nenhuma visita registrada ainda" text="Assim que o pixel do site estiver ligado, as visitas aparecem aqui." /> : (
        <div className="mini3">
          <div><small>Visitantes</small><b>{st.visitantes.toLocaleString('pt-BR')}</b></div>
          <div><small>Viraram lead</small><b>{pct(st.conv, 1)}</b></div>
          <div><small>Satisfação</small><b>{st.satisfacao.total ? `${st.satisfacao.media.toFixed(1)} / 5` : 'sem notas'}</b></div>
        </div>
      )}
    </div>
  );
}

export default function Dashboard() {
  const db = useDb();
  const { profile: me } = useAuth();
  const { go } = useNav();
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(t); }, []);
  if (!me) return null;
  const mine = db.tasks.filter((t) => t.assignee === me.id);
  const hoje = todayTasks(mine);
  const feitas = hoje.filter((t) => t.status === 'done');
  const atras = overdue(mine);
  const dura = hardest([...hoje, ...atras]);
  const pend = [...atras, ...hoje.filter((t) => t.status === 'todo')];
  const isAdmin = can.admin(me);
  const team = db.team.filter((p) => p.active && p.id !== me.id);

  const ativos = db.leads.filter((l) => !l.removido && !['fechado', 'perdido'].includes(l.estagio));
  const mes = today().slice(0, 7);
  const fechados = db.leads.filter((l) => l.estagio === 'fechado' && l.updatedAt.startsWith(mes));
  const novos = db.leads.filter((l) => !l.lido && !l.removido);
  const esperando = new Set(db.convs.filter((c) => c.awaiting === 'nos' && c.lead_id && !db.leads.find((l) => l.id === c.lead_id)?.removido).map((c) => c.lead_id)).size;

  const resumo = !hoje.length && !atras.length
    ? 'Nenhuma task para você hoje.'
    : pend.length === 0 ? 'Você concluiu todas as tasks de hoje. Mandou bem!' : `Você tem ${pend.length} task${pend.length > 1 ? 's' : ''} para fazer${atras.length ? `, ${atras.length} atrasada${atras.length > 1 ? 's' : ''}` : ''}.`;

  return (
    <>
      <div className="card hero compact">
        <div style={{ position: 'relative' }}>
          <small className="hero-d">{(DIAS[now.getDay()] + ', ' + now.getDate() + ' de ' + MONTHS[now.getMonth()]).replace(/^./, (c) => c.toUpperCase())}</small>
          <h2>{greeting(now)}, {firstName(me)}!</h2>
          <p>{resumo}{isAdmin && esperando ? ` ${esperando === 1 ? 'Tem 1 lead esperando' : `Tem ${esperando} leads esperando`} a nossa resposta.` : isAdmin && novos.length ? ` E tem ${novos.length} lead${novos.length > 1 ? 's' : ''} novo${novos.length > 1 ? 's' : ''}.` : ''}</p>
          <div className="acts">
            <button className="btn lime" onClick={() => go('tasks')}><Ico n="task" s={16} /> Minhas tasks</button>
            {isAdmin && <button className="btn" onClick={() => go('leads')}><Ico n="inbox" s={16} /> Ver leads</button>}
            {can.manageTasks(me) && <button className="btn" onClick={() => go('tasks', 'nova')}><Ico n="plus" s={16} /> Distribuir task</button>}
          </div>
        </div>
        <Logo size={64} chev="var(--chev-dark)" ink="#fff" />
      </div>

      {isAdmin && <AdminHome />}

      <div className="kpis compact">
        <div className="card kpi"><span className="ic"><Ico n="cal" /></span><small>Para hoje</small><b><Counter value={hoje.length} /></b><em>{hoje.length - feitas.length} pendente(s)</em></div>
        <div className="card kpi"><span className="ic"><Ico n="check" /></span><small>Feitas hoje</small><b><Counter value={feitas.length} /></b><em>{hoje.length ? pct((feitas.length / hoje.length) * 100, 0) + ' do dia' : 'nada marcado para hoje'}</em></div>
        <div className="card kpi"><span className="ic"><Ico n="clock" /></span><small>Atrasadas</small><b><Counter value={atras.length} /></b><em>{atras.length ? 'priorize estas primeiro' : 'nenhuma atrasada'}</em></div>
        <div className="card kpi"><span className="ic"><Ico n="flame" /></span><small>Mais difícil</small><b className="kpi-t">{dura ? dura.title : '—'}</b><em>{dura ? `${DIFF[dura.difficulty].label} · ${dura.due_date < today() ? 'atrasada' : 'para hoje'}` : 'sem tasks pendentes'}</em></div>
      </div>

      <div className="cols" style={isAdmin ? undefined : { gridTemplateColumns: '1fr' }}>
        <div className="card">
          <h3><Ico n="task" s={18} /> Meu dia<em>{feitas.length} de {hoje.length} feitas</em></h3>
          <div className="myday">
            <Ring value={feitas.length} total={hoje.length} />
            <div className="tlist">
              {pend.length || feitas.length ? <>
                {pend.slice(0, 6).map((t) => <TaskRow key={t.id} t={t} mine onOpen={() => go('tasks', t.id)} />)}
                {feitas.slice(0, Math.max(0, 6 - pend.length)).map((t) => <TaskRow key={t.id} t={t} mine onOpen={() => go('tasks', t.id)} />)}
              </> : <Empty icon="check" title="Dia livre" text={can.manageTasks(me) ? 'Você ainda não recebeu nem criou tasks para hoje.' : 'O admin geral ainda não distribuiu tasks para você hoje.'} />}
            </div>
          </div>
        </div>
        {!isAdmin ? null : team.length > 0 ? (
          <div className="card">
            <h3><Ico n="team" s={18} /> Equipe hoje</h3>
            <div className="teamday">{team.map((p) => <PersonDay key={p.id} p={p} />)}</div>
          </div>
        ) : (
          <div className="card"><h3><Ico n="team" s={18} /> Equipe hoje</h3><Empty icon="team" title="Só você por aqui" text={can.manageTeam(me) ? 'Crie as contas da equipe na tela Equipe.' : 'Quando houver tasks da equipe, elas aparecem aqui.'} /></div>
        )}
      </div>

      {isAdmin && (
        <div className="cols3">
          <div className="card"><h3><Ico n="inbox" s={18} /> Leads</h3>
            {db.leads.length ? <div className="mini3">
              <div><small>Novos</small><b>{novos.length}</b></div>
              <div><small>Em negociação</small><b>{brl(ativos.reduce((s, l) => s + l.valor, 0))}</b></div>
              <div><small>Fechados no mês</small><b>{fechados.length}</b></div>
            </div> : <Empty icon="inbox" title="Nenhum lead ainda" text="Os pedidos do site e do WhatsApp aparecem aqui." />}
          </div>
          <SiteMini />
          <div className="card"><h3><Ico n="insta" s={18} /> Próximo post</h3>
            {(() => { const p = db.posts.filter((x) => x.data >= today() && x.status !== 'publicado').sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora))[0];
              return p ? <button className="li" onClick={() => go('instagram')}><span className="chip">{dateBR(p.data)} {p.hora}</span><div className="t"><b>{p.titulo || 'Sem título'}</b><span>{p.tipo} · {p.status}</span></div></button> : <Empty icon="insta" title="Nada agendado" text="Planeje os posts na aba Instagram." />; })()}
          </div>
        </div>
      )}
    </>
  );
}

function PersonDay({ p }: { p: Profile }) {
  const db = useDb();
  const ts = db.tasks.filter((t) => t.assignee === p.id);
  const h = todayTasks(ts), f = h.filter((t) => t.status === 'done'), a = overdue(ts), d = hardest([...h, ...a]);
  return (
    <div className="pday">
      <Avatar name={p.name} size={38} />
      <div className="pd-b">
        <div className="pd-h"><b>{p.name}</b><span className="chip n">{ROLE_LABEL[p.role]}</span>{a.length > 0 && <span className="chip r">{a.length} atrasada(s)</span>}</div>
        <Meter value={h.length ? (f.length / h.length) * 100 : 0} color="var(--ok)" />
        <small>{h.length ? `${f.length} de ${h.length} feitas hoje` : 'Sem tasks hoje'}{d ? ` · mais difícil: ${d.title}` : ''}</small>
      </div>
    </div>
  );
}
