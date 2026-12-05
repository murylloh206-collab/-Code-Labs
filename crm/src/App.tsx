import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Avatar, Toasts } from './components';
import { CLoader, Ico, Logo } from './icons';
import { actions, loadAll, resetStore, useDb } from './lib/store';
import { can, initAuth, signOut, useAuth } from './lib/auth';
import { switchTheme, applyTheme } from './lib/theme';
import { api } from './lib/api';
import { lock } from './lib/vault';
import { ROLE_LABEL, type Profile } from './types';
import Login from './views/Login';
import Dashboard from './views/Dashboard';
import Tasks from './views/Tasks';
import Leads from './views/Leads';
import Instagram from './views/Instagram';
import Docs from './views/Docs';
import Metrics from './views/Metrics';
import Simulation from './views/Simulation';
import Vault from './views/Vault';
import Team from './views/Team';
import Settings from './views/Settings';
import Updates from './views/Updates';
import UpdateNotice from './UpdateNotice';
import { watchUpdates } from './lib/update';
import Meetings from './views/Meetings';
import Calendar, { type Ev } from './views/Calendar';
import Finance from './views/Finance';
import Inbox from './views/Inbox';
import WhatsApp from './views/WhatsApp';
import Catalog, { ClientApp } from './views/Catalog';
import Player from './present/Player';
import { closePresentation, usePresenting } from './lib/presenter';
import { getRows, startLive, stopLive, useUnread } from './lib/live';
import { toast } from './lib/store';
import { stopSignals } from './lib/leadsignals';

export type View = 'inicio' | 'caixa' | 'reunioes' | 'calendario' | 'financeiro' | 'clientes' | 'tasks' | 'leads' | 'whatsapp' | 'instagram' | 'docs' | 'metricas' | 'simulacao' | 'cofre' | 'equipe' | 'atualizacoes' | 'ajustes';
type Nav = { go: (v: View, arg?: string) => void; arg: string | null; clearArg: () => void };
const NavCtx = createContext<Nav>({ go: () => {}, arg: null, clearArg: () => {} });
export const useNav = () => useContext(NavCtx);

type Item = { id: View; label: string; icon: string; who: 'all' | 'admin' | 'owner'; group?: string };
const ITEMS: Item[] = [
  { id: 'inicio', label: 'Início', icon: 'dash', who: 'all' },
  { id: 'caixa', label: 'Caixa de entrada', icon: 'bell', who: 'admin' },
  { id: 'tasks', label: 'Tasks', icon: 'task', who: 'all' },
  { id: 'calendario', label: 'Calendário', icon: 'cal', who: 'admin' },
  { id: 'leads', label: 'Leads', icon: 'inbox', who: 'admin', group: 'Vendas' },
  { id: 'whatsapp', label: 'WhatsApp', icon: 'chat', who: 'admin' },
  { id: 'reunioes', label: 'Reuniões', icon: 'present', who: 'admin' },
  { id: 'clientes', label: 'Clientes · Catálogo', icon: 'build', who: 'admin' },
  { id: 'metricas', label: 'Métricas do site', icon: 'chart', who: 'admin' },
  { id: 'instagram', label: 'Instagram', icon: 'insta', who: 'admin' },
  { id: 'docs', label: 'Documentos PDF', icon: 'file', who: 'admin' },
  { id: 'financeiro', label: 'Financeiro', icon: 'money', who: 'admin', group: 'Empresa' },
  { id: 'simulacao', label: 'Simulação', icon: 'pie', who: 'admin' },
  { id: 'cofre', label: 'Cofre de senhas', icon: 'shield', who: 'admin' },
  { id: 'equipe', label: 'Equipe', icon: 'team', who: 'owner' },
  { id: 'atualizacoes', label: 'Atualizações', icon: 'box', who: 'owner' },
  { id: 'ajustes', label: 'Ajustes', icon: 'gear', who: 'all' },
];
const allowed = (it: Item, p: Profile | null) => it.who === 'all' || (it.who === 'admin' ? can.admin(p) : can.manageTeam(p));

export default function App() {
  const auth = useAuth();
  const db = useDb();
  useEffect(() => { applyTheme(db.settings.theme); }, [db.settings.theme]);
  useEffect(() => { void initAuth(); }, []);
  if (auth.status === 'loading') return <div className="splash"><CLoader size={84} label="Carregando" /></div>;
  if (auth.status === 'in' && !auth.profile && auth.client) return <><ClientApp client={auth.client} /><Toasts /></>;
  if (auth.status !== 'in' || !auth.profile) return <><Login /><Toasts /></>;
  return <Shell key={auth.profile.id} me={auth.profile} />;
}

function Shell({ me }: { me: Profile }) {
  const db = useDb();
  const [view, setView] = useState<View>('inicio');
  const [arg, setArg] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [splash, setSplash] = useState(() => db.settings.intro && !sessionStorage.getItem('crm-intro'));
  const [out, setOut] = useState(false);
  const dbRef = useRef(db); dbRef.current = db;

  const go = useCallback((v: View, a?: string) => { setView(v); setArg(a ?? null); setMenu(false); }, []);
  useEffect(() => { void loadAll(); return () => { resetStore(); stopSignals(); lock(); }; }, []);
  useEffect(() => {
    if (!splash) return; sessionStorage.setItem('crm-intro', '1');
    const a = setTimeout(() => setOut(true), 1500), b = setTimeout(() => setSplash(false), 2200);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [splash]);
  useEffect(() => { if (view !== 'cofre') lock(); }, [view]);
  useEffect(() => watchUpdates(), []);
  const presenting = usePresenting();
  const unread = useUnread();

  // tempo real dos avisos, reuniões, agenda e financeiro (só quem vê vendas)
  useEffect(() => {
    if (!can.admin(me)) return;
    startLive((n) => { toast(`${n.title}: ${n.body}`); if (dbRef.current.settings.notify) void api.notify(n.title, n.body); });
    return () => stopLive();
  }, [me]);

  // lembretes da agenda: avisa X minutos antes (remind_min) uma vez por evento
  useEffect(() => {
    if (!can.admin(me)) return;
    const done = new Set<string>(JSON.parse(sessionStorage.getItem('crm-lembrados') || '[]'));
    const tick = () => {
      const now = Date.now();
      getRows<Ev>('calendar_events').forEach((e) => {
        if (e.done || e.all_day || !e.remind_min || done.has(e.id + e.starts_at)) return;
        const at = new Date(e.starts_at).getTime();
        if (now >= at - e.remind_min * 60000 && now < at) {
          done.add(e.id + e.starts_at); sessionStorage.setItem('crm-lembrados', JSON.stringify([...done]));
          const min = Math.max(1, Math.round((at - now) / 60000));
          toast(`${e.title} em ${min} min`);
          if (dbRef.current.settings.notify) void api.notify('Lembrete', `${e.title} em ${min} min`);
        }
      });
    };
    tick(); const t = setInterval(tick, 30000); return () => clearInterval(t);
  }, [me]);

  // lembretes: hora de postar no Instagram (admins)
  useEffect(() => {
    if (!can.admin(me)) return;
    const tick = () => {
      const d = dbRef.current; if (!d.settings.notify) return;
      const now = Date.now();
      d.posts.forEach((p) => {
        if (p.status !== 'agendado' || p.lembrado) return;
        const at = new Date(`${p.data}T${p.hora || '09:00'}`).getTime();
        if (now >= at && now - at < 6 * 3600000) { void api.notify('Hora de postar no Instagram', p.titulo || 'Post agendado'); actions.savePost({ ...p, lembrado: true }); }
      });
    };
    const t = setInterval(tick, 30000); return () => clearInterval(t);
  }, [me]);

  const toggleTheme = (e: React.MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const next = db.settings.theme === 'claro' ? 'escuro' : 'claro';
    void switchTheme(next, { x: r.left + r.width / 2, y: r.top + r.height / 2 }, () => actions.setSettings({ theme: next }));
  };

  const items = ITEMS.filter((it) => allowed(it, me));
  const cur = items.find((i) => i.id === view) ? view : 'inicio';
  const novos = db.leads.filter((l) => !l.lido && !l.removido).length;
  const minhas = db.tasks.filter((t) => t.assignee === me.id && t.status === 'todo' && t.due_date <= new Date().toISOString().slice(0, 10)).length;
  const dark = db.settings.theme === 'escuro';

  return (
    <NavCtx.Provider value={{ go, arg, clearArg: () => setArg(null) }}>
      <div className="bgfx" aria-hidden="true" />
      <div className={'app' + (menu ? ' menu-open' : '')}>
        <header className="topbar">
          <button className="ib" onClick={() => setMenu(true)} aria-label="Abrir menu"><Ico n="menu" /></button>
          <Logo size={22} chev="var(--chev-dark)" ink="#fff" />
          <span className="tb-t">{items.find((i) => i.id === cur)?.label}</span>
          <Avatar name={me.name} size={34} />
        </header>
        <div className="scrim" onClick={() => setMenu(false)} />
        <aside className="sb">
          <div className="brand"><Logo size={26} chev="var(--chev-dark)" ink="#fff" /><div className="bt"><b>&lt;Code&gt; Labs</b><small>CRM interno</small></div></div>
          <nav className="nav" aria-label="Menu principal">
            {items.map((it) => (
              <React.Fragment key={it.id}>
                {it.group && <span className="ngr">{it.group}</span>}
                <button className={'nv' + (cur === it.id ? ' on' : '')} onClick={() => go(it.id)} aria-current={cur === it.id ? 'page' : undefined} title={it.label}>
                  <Ico n={it.icon} s={19} /><span className="nl">{it.label}</span>
                  {it.id === 'leads' && novos + unread.byArea('leads') > 0 && <span className="bdg">{Math.max(novos, unread.byArea('leads'))}</span>}
                  {it.id === 'caixa' && unread.unread.length > 0 && <span className="bdg">{unread.unread.length}</span>}
                  {it.id === 'calendario' && unread.byArea('calendario') > 0 && <span className="bdg">{unread.byArea('calendario')}</span>}
                  {it.id === 'reunioes' && unread.byArea('reunioes') > 0 && <span className="bdg">{unread.byArea('reunioes')}</span>}
                  {it.id === 'financeiro' && unread.byArea('financeiro') > 0 && <span className="bdg">{unread.byArea('financeiro')}</span>}
                  {it.id === 'tasks' && minhas > 0 && <span className="bdg">{minhas}</span>}
                </button>
              </React.Fragment>
            ))}
          </nav>
          <div className="sbf">
            <button className="theme" onClick={toggleTheme} aria-label="Alternar entre modo claro e escuro" title={dark ? 'Modo verde e preto' : 'Modo claro'}>
              <span className="nl">{dark ? 'Modo verde e preto' : 'Modo claro'}</span>
              <span className="sw"><i><Ico n={dark ? 'moon' : 'sun'} s={14} /></i></span>
            </button>
            <div className="me">
              <Avatar name={me.name} size={36} />
              <div className="nl"><b>{me.name}</b><small>{ROLE_LABEL[me.role]}</small></div>
              <button className="ib" onClick={() => { if (confirm('Sair do CRM neste aparelho?')) void signOut(); }} aria-label="Sair" title="Sair"><Ico n="logout" s={17} /></button>
            </div>
          </div>
        </aside>
        <main className="main" id="main">
          <UpdateNotice />
          <div key={cur} className="page">
            {cur === 'inicio' && <Dashboard />}
            {cur === 'caixa' && <Inbox />}
            {cur === 'reunioes' && <Meetings />}
            {cur === 'calendario' && <Calendar />}
            {cur === 'financeiro' && <Finance />}
            {cur === 'clientes' && <Catalog />}
            {cur === 'tasks' && <Tasks />}
            {cur === 'leads' && <Leads />}
            {cur === 'whatsapp' && <WhatsApp />}
            {cur === 'instagram' && <Instagram />}
            {cur === 'docs' && <Docs />}
            {cur === 'metricas' && <Metrics />}
            {cur === 'simulacao' && <Simulation />}
            {cur === 'cofre' && <Vault />}
            {cur === 'equipe' && <Team />}
            {cur === 'atualizacoes' && <Updates />}
            {cur === 'ajustes' && <Settings />}
          </div>
        </main>
      </div>
      <Toasts />
      {presenting && <Player data={presenting} onClose={closePresentation} />}
      {splash && <div className={'splash' + (out ? ' out' : '')}><CLoader size={84} label="Carregando" /></div>}
    </NavCtx.Provider>
  );
}
