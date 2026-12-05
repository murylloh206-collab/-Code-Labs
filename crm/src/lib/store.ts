/**
 * Dados do CRM, guardados no Supabase e compartilhados pela equipe.
 * A tela mostra a mudança na hora e o banco é atualizado em seguida.
 * Se o banco recusar, a lista é recarregada e aparece um aviso.
 */
import { useSyncExternalStore } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { STAGES, type Conv, type Db, type DocData, type Empresa, type Lead, type Note, type Origin, type Post, type Profile, type Settings, type Stage, type Task, type TaskTemplate } from '../types';
import { api } from './api';
import { errMsg, sb } from './supa';
import { getAuth } from './auth';
import { fmtPhone, today, uid } from './util';

export const DEFAULT_EMPRESA: Empresa = { nome: '<Code> Labs', razao: '', cnpj: '', cidade: 'Divinolândia - SP', whatsapp: '', email: '', instagram: '@startcodelabs', responsavel: 'Muryllo', site: 'startcodelabs.com' };
const PREFS = 'codelabs-crm-prefs';
type Prefs = Omit<Settings, 'empresa'>;
const loadPrefs = (): Prefs => { try { return { theme: 'claro', notify: true, intro: true, ...JSON.parse(localStorage.getItem(PREFS) || '{}') }; } catch { return { theme: 'claro', notify: true, intro: true }; } };

const empty = (): Db => ({ leads: [], convs: [], posts: [], docs: [], tasks: [], templates: [], team: [], settings: { ...loadPrefs(), empresa: DEFAULT_EMPRESA }, loaded: false });
let db: Db = empty();
let version = 0;
const subs = new Set<() => void>();
const emit = () => { version++; subs.forEach((f) => f()); };
const commit = (next: Db) => { db = next; emit(); };
export const getDb = () => db;
export function useDb(): Db { useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => version); return db; }

const me = () => getAuth().profile;
const isAdmin = () => ['owner', 'admin'].includes(me()?.role || '');
const isOwner = () => me()?.role === 'owner';
const fail = (e: unknown, reload?: () => Promise<void>) => { toast(errMsg(e), 'erro'); if (reload) void reload(); };

/* ================= leads ================= */
type LeadCrm = Partial<Pick<Lead, 'estagio' | 'valor' | 'proximoContato' | 'notas' | 'lido' | 'interesseManual' | 'interesseHist' | 'estagioManual' | 'sugIgnorada' | 'propostaEnviadaEm'>>;
type LeadRow = { id: string; created_at: string; updated_at?: string; removed_at?: string | null; empresa: string | null; contato: string | null; whatsapp: string | null; email: string | null; origem: string | null; interesse: string | null; resumo: string | null; dados: { respostas?: { k: string; v: string }[]; cores?: string[]; modelo?: string; cidade?: string } | null; crm: LeadCrm | null };
const ORIG: Origin[] = ['estudio', 'orcamento', 'quiz', 'whatsapp', 'instagram', 'indicacao', 'manual'];

/** Nome da pessoa: o que a equipe salvou vem antes do nome do perfil do WhatsApp. */
export const nomeLead = (l: Pick<Lead, 'contato' | 'waNome'>) => (l.contato || '').trim() || (l.waNome || '').trim();
/** Como o lead aparece nas outras telas: loja > nome > telefone. */
export const rotuloLead = (l: Pick<Lead, 'loja' | 'contato' | 'waNome' | 'whatsapp'>) => (l.loja || '').trim() || nomeLead(l) || (l.whatsapp ? fmtPhone(l.whatsapp) : '') || 'Sem nome';
const withLabel = (l: Lead): Lead => ({ ...l, empresa: rotuloLead(l) });

function rowToLead(r: LeadRow, conv?: Conv): Lead {
  const d = r.dados || {}, c = r.crm || {};
  const fromSite = !c.notas;
  return withLabel({
    id: r.id, createdAt: r.created_at, updatedAt: r.updated_at || r.created_at,
    empresa: '', loja: r.empresa || '', contato: r.contato || '', whatsapp: r.whatsapp || '', email: r.email || '', cidade: d.cidade || '',
    waNome: conv?.display_name || '', foto: conv?.picture_url || '', removido: !!r.removed_at,
    origem: (ORIG.includes(r.origem as Origin) ? r.origem : 'orcamento') as Origin,
    interesse: r.interesse || '', resumo: r.resumo || '', respostas: d.respostas || [], cores: d.cores, modelo: d.modelo,
    estagio: c.estagio || 'novo', valor: c.valor || 0, proximoContato: c.proximoContato || '',
    notas: c.notas || [{ id: 'chegada', at: r.created_at, kind: 'sistema', text: r.origem === 'whatsapp' ? 'Lead chegou pelo WhatsApp.' : 'Lead chegou pelo site.' }],
    lido: fromSite ? false : c.lido ?? true,
    interesseManual: c.interesseManual || null, interesseHist: c.interesseHist || [],
    estagioManual: !!c.estagioManual, sugIgnorada: c.sugIgnorada || '', propostaEnviadaEm: c.propostaEnviadaEm || '',
  });
}
const leadToRow = (l: Lead) => ({
  id: l.id, empresa: l.loja.trim() || null, contato: l.contato, whatsapp: l.whatsapp, email: l.email, origem: l.origem, interesse: l.interesse, resumo: l.resumo,
  dados: { respostas: l.respostas, cores: l.cores || [], modelo: l.modelo || null, cidade: l.cidade },
  crm: { estagio: l.estagio, valor: l.valor, proximoContato: l.proximoContato, notas: l.notas, lido: l.lido, interesseManual: l.interesseManual || null, interesseHist: (l.interesseHist || []).slice(-30), estagioManual: !!l.estagioManual, sugIgnorada: l.sugIgnorada || '', propostaEnviadaEm: l.propostaEnviadaEm || '' },
  updated_at: new Date().toISOString(),
});

/* conversas ligadas aos leads (nome/foto do WhatsApp e "aguardando nossa resposta") */
const CONV_COLS = 'id,lead_id,channel,external_id,display_name,picture_url,awaiting,awaiting_since,awaiting_preview,last_reply_at,last_message_at,unread';
async function loadConvs(): Promise<Conv[]> {
  const q = (cols: string) => sb().from('channel_identities').select(cols).not('lead_id', 'is', null).in('channel', ['whatsapp', 'instagram']).limit(5000);
  let r = await q(CONV_COLS);
  // banco ainda sem a v5: funciona sem o "aguardando resposta"
  if (r.error) r = await q('id,lead_id,channel,external_id,display_name,picture_url,last_message_at,unread');
  if (r.error) return [];
  return (r.data as unknown as Conv[]).map((c) => ({ ...c, awaiting: c.awaiting || '', awaiting_since: c.awaiting_since || null, awaiting_preview: c.awaiting_preview || '', last_reply_at: c.last_reply_at || null, picture_url: c.picture_url || '', display_name: c.display_name || '' }));
}
/** A conversa principal do lead: WhatsApp antes de Instagram, a mais recente primeiro. */
export function convOf(leadId: string, convs = db.convs): Conv | undefined {
  return convs.filter((c) => c.lead_id === leadId).sort((a, b) => (a.channel === 'whatsapp' ? 0 : 1) - (b.channel === 'whatsapp' ? 0 : 1) || (b.last_message_at || '').localeCompare(a.last_message_at || ''))[0];
}
async function loadLeads() {
  const [lr, convs] = await Promise.all([sb().from('leads').select('*').order('created_at', { ascending: false }).limit(1000), loadConvs()]);
  if (lr.error) throw lr.error;
  // edição local ainda não gravada vence o que veio do banco
  const local = new Map(db.leads.filter((l) => pending.has(l.id)).map((l) => [l.id, l]));
  // nome e foto do perfil: da conversa principal, ou de outra conversa do mesmo lead que tenha (ex.: número com e sem o 9)
  const perfil = (id: string): Pick<Conv, 'display_name' | 'picture_url'> | undefined => {
    const cs = convs.filter((c) => c.lead_id === id); if (!cs.length) return undefined;
    const main = convOf(id, convs)!;
    return { display_name: main.display_name || cs.find((c) => c.display_name)?.display_name || '', picture_url: main.picture_url || cs.find((c) => c.picture_url)?.picture_url || '' };
  };
  const leads = (lr.data as LeadRow[]).map((r) => {
    const p = perfil(r.id);
    const loc = local.get(r.id);
    return loc ? withLabel({ ...loc, waNome: p?.display_name || '', foto: p?.picture_url || '', removido: !!r.removed_at }) : rowToLead(r, p as Conv | undefined);
  });
  commit({ ...db, leads, convs });
}
const pending = new Map<string, number>();
function saveLeadSoon(id: string) {
  window.clearTimeout(pending.get(id));
  pending.set(id, window.setTimeout(async () => {
    const l = db.leads.find((x) => x.id === id);
    if (!l) { pending.delete(id); return; }
    const { error } = await sb().from('leads').update(leadToRow(l)).eq('id', id);
    pending.delete(id);
    if (error) fail(error, loadLeads);
  }, 500));
}
let leadsTimer = 0;
const reloadLeadsSoon = () => { window.clearTimeout(leadsTimer); leadsTimer = window.setTimeout(() => { void loadLeads().catch(() => undefined); }, 400); };

/* ================= tasks e equipe ================= */
async function loadTasks() {
  const since = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10);
  const { data, error } = await sb().from('tasks').select('*').or(`due_date.gte.${since},status.eq.todo`).order('due_date', { ascending: true }).limit(2000);
  if (error) throw error;
  commit({ ...db, tasks: data as Task[] });
}
async function loadTemplates() {
  if (!isOwner()) return;
  const { data, error } = await sb().from('task_templates').select('*').order('created_at');
  if (error) throw error;
  commit({ ...db, templates: data as TaskTemplate[] });
}
export async function loadTeam() {
  const { data, error } = await sb().from('profiles').select('*').order('created_at');
  if (error) throw error;
  commit({ ...db, team: data as Profile[] });
}
async function loadJson(table: 'posts' | 'documents') {
  const { data, error } = await sb().from(table).select('data').order('updated_at', { ascending: false });
  if (error) throw error;
  return (data as { data: unknown }[]).map((r) => r.data);
}
async function loadEmpresa() {
  const { data } = await sb().from('app_settings').select('data').eq('key', 'empresa').maybeSingle();
  if (data) commit({ ...db, settings: { ...db.settings, empresa: { ...DEFAULT_EMPRESA, ...(data.data as Empresa) } } });
}

/* ================= carregar e ouvir mudanças ================= */
let channel: RealtimeChannel | null = null;
let poll = 0;
export async function loadAll() {
  try {
    await sb().rpc('generate_daily_tasks');
    const jobs: Promise<unknown>[] = [loadTeam(), loadTasks(), loadTemplates()];
    if (isAdmin()) jobs.push(loadLeads(), loadEmpresa(), loadJson('posts').then((p) => commit({ ...db, posts: p as Post[] })), loadJson('documents').then((d) => commit({ ...db, docs: d as DocData[] })));
    await Promise.all(jobs);
  } catch (e) { toast(errMsg(e), 'erro'); }
  commit({ ...db, loaded: true });
  listen();
}
function listen() {
  stopListening();
  const uidMe = me()?.id;
  channel = sb().channel('crm-' + uid())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, (p) => {
      const n = p.new as Partial<Task>;
      if (p.eventType === 'INSERT' && n.assignee === uidMe && n.created_by !== uidMe && db.settings.notify) void api.notify('Nova task para você', n.title || '');
      void loadTasks().catch(() => undefined);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'leads' }, (p) => {
      if (!isAdmin()) return;
      if (p.eventType === 'INSERT' && db.settings.notify) { const n = p.new as LeadRow; if (!db.leads.some((l) => l.id === n.id) && !n.removed_at) void api.notify('Novo lead', `${n.empresa || n.contato || (n.whatsapp ? fmtPhone(n.whatsapp) : 'Novo contato')} · ${n.interesse || 'quer um orçamento'}`); }
      reloadLeadsSoon();
    })
    // nome, foto e "aguardando resposta" das conversas ligadas aos leads
    .on('postgres_changes', { event: '*', schema: 'public', table: 'channel_identities' }, () => { if (isAdmin()) reloadLeadsSoon(); })
    .subscribe();
  poll = window.setInterval(() => { void loadTasks().catch(() => undefined); if (isAdmin()) void loadLeads().catch(() => undefined); }, 90000);
}
export function stopListening() { if (channel) { void sb().removeChannel(channel); channel = null; } window.clearInterval(poll); }
export function resetStore() { stopListening(); commit(empty()); }
export async function refresh() { await loadAll(); }

const sys = (text: string): Note => ({ id: uid(), at: new Date().toISOString(), kind: 'sistema', text: `${text}${me() ? ` (${me()!.name})` : ''}` });
const STAGE_LABEL: Record<Stage, string> = { novo: 'Novo', conversando: 'Conversando', proposta: 'Proposta enviada', negociacao: 'Negociando', fechado: 'Fechado', perdido: 'Perdido' };

/* ================= ações ================= */
export const actions = {
  /* leads */
  addLead(p: Partial<Lead>): Lead {
    const now = new Date().toISOString();
    const l: Lead = withLabel({ id: crypto.randomUUID(), createdAt: now, updatedAt: now, empresa: '', loja: '', contato: '', whatsapp: '', email: '', cidade: '', origem: 'manual', interesse: '', resumo: '', respostas: [], estagio: 'novo', valor: 0, proximoContato: '', notas: [sys('Lead cadastrado')], lido: true, ...p });
    commit({ ...db, leads: [l, ...db.leads] });
    void sb().from('leads').insert({ ...leadToRow(l), created_at: now }).then(({ error }) => error && fail(error, loadLeads));
    return l;
  },
  updateLead(id: string, p: Partial<Lead>, note?: string) {
    commit({ ...db, leads: db.leads.map((l) => (l.id === id ? withLabel({ ...l, ...p, updatedAt: new Date().toISOString(), notas: note ? [...l.notas, sys(note)] : l.notas }) : l)) });
    saveLeadSoon(id);
  },
  /** Mudança feita pela equipe: a etapa fica travada (o CRM passa a só sugerir). */
  moveLead(id: string, estagio: Stage, motivo?: string) {
    const l = db.leads.find((x) => x.id === id);
    if (!l || l.estagio === estagio) return;
    actions.updateLead(id, { estagio, lido: true, estagioManual: true }, `Movido para "${STAGE_LABEL[estagio]}"${motivo ? ` · ${motivo}` : ''}`);
  },
  /**
   * Ação registrada no CRM que confirma a etapa (ex.: proposta enviada). Só avança, nunca volta,
   * não mexe em Fechado/Perdido e respeita a etapa escolhida à mão (aí vira sugestão).
   */
  autoStage(id: string, estagio: Stage, motivo: string): boolean {
    const l = db.leads.find((x) => x.id === id);
    if (!l || l.estagioManual || ['fechado', 'perdido'].includes(l.estagio)) return false;
    const ix = (s: Stage) => STAGES.findIndex((x) => x.id === s);
    if (ix(estagio) <= ix(l.estagio)) return false;
    commit({ ...db, leads: db.leads.map((x) => (x.id === id ? { ...x, estagio, updatedAt: new Date().toISOString(), notas: [...x.notas, { id: uid(), at: new Date().toISOString(), kind: 'sistema', text: `Etapa atualizada para "${STAGE_LABEL[estagio]}": ${motivo}` }] } : x)) });
    saveLeadSoon(id);
    return true;
  },
  /** Aceitar a sugestão do CRM vale como decisão da equipe. */
  acceptSuggestion(id: string, estagio: Stage, motivo: string) { actions.moveLead(id, estagio, `sugestão aceita: ${motivo}`); },
  ignoreSuggestion(id: string, chave: string) { actions.updateLead(id, { sugIgnorada: chave }); },
  /** Proposta enviada pelo CRM: registra no histórico e avança a etapa (ou sugere, se a etapa foi escolhida à mão). */
  registerProposal(id: string, titulo: string) {
    actions.updateLead(id, { propostaEnviadaEm: new Date().toISOString() }, `Proposta enviada ao cliente: ${titulo}`);
    return actions.autoStage(id, 'proposta', 'proposta enviada pelo CRM');
  },
  setLeadName(id: string, nome: string) {
    const n = nome.trim(); if (!n) return;
    actions.updateLead(id, { contato: n }, `Nome salvo: ${n}`);
  },
  /** Tira da lista de leads sem apagar contato, conversa nem anotações. Não volta sozinho. */
  removeLead(id: string) {
    const l = db.leads.find((x) => x.id === id); if (!l) return;
    actions.updateLead(id, { removido: true }, 'Removido dos leads');
    void sb().from('leads').update({ removed_at: new Date().toISOString(), removed_by: me()?.id || null }).eq('id', id).then(({ error }) => error && fail(error, loadLeads));
  },
  restoreLead(id: string) {
    const l = db.leads.find((x) => x.id === id); if (!l) return;
    actions.updateLead(id, { removido: false }, 'Voltou para os leads');
    void sb().from('leads').update({ removed_at: null, removed_by: null }).eq('id', id).then(({ error }) => error && fail(error, loadLeads));
  },
  reloadLeads: () => loadLeads().catch((e) => toast(errMsg(e), 'erro')),
  addNote(id: string, text: string) {
    const by = me()?.name ? `${me()!.name}: ` : '';
    commit({ ...db, leads: db.leads.map((l) => (l.id === id ? { ...l, updatedAt: new Date().toISOString(), notas: [...l.notas, { id: uid(), at: new Date().toISOString(), kind: 'nota', text: by + text }] } : l)) });
    saveLeadSoon(id);
  },
  deleteLead(id: string) {
    commit({ ...db, leads: db.leads.filter((l) => l.id !== id) });
    void sb().from('leads').delete().eq('id', id).then(({ error }) => error && fail(error, loadLeads));
  },

  /* instagram */
  savePost(p: Post) {
    commit({ ...db, posts: db.posts.some((x) => x.id === p.id) ? db.posts.map((x) => (x.id === p.id ? p : x)) : [...db.posts, p] });
    void sb().from('posts').upsert({ id: p.id, data: p, updated_at: new Date().toISOString() }).then(({ error }) => error && toast(errMsg(error), 'erro'));
  },
  deletePost(id: string) {
    commit({ ...db, posts: db.posts.filter((x) => x.id !== id) });
    void sb().from('posts').delete().eq('id', id).then(({ error }) => error && toast(errMsg(error), 'erro'));
  },
  addPosts(ps: Post[]) { ps.forEach((p) => actions.savePost(p)); },

  /* documentos */
  saveDoc(d: DocData) {
    commit({ ...db, docs: db.docs.some((x) => x.id === d.id) ? db.docs.map((x) => (x.id === d.id ? d : x)) : [d, ...db.docs] });
    void sb().from('documents').upsert({ id: d.id, data: d, updated_at: new Date().toISOString() }).then(({ error }) => error && toast(errMsg(error), 'erro'));
  },
  deleteDoc(id: string) {
    commit({ ...db, docs: db.docs.filter((x) => x.id !== id) });
    void sb().from('documents').delete().eq('id', id).then(({ error }) => error && toast(errMsg(error), 'erro'));
  },

  /* preferências deste aparelho e dados da empresa */
  setSettings(p: Partial<Prefs>) {
    const { empresa, ...prefs } = { ...db.settings, ...p };
    localStorage.setItem(PREFS, JSON.stringify(prefs));
    commit({ ...db, settings: { ...prefs, empresa } });
  },
  setEmpresa(p: Partial<Empresa>) {
    commit({ ...db, settings: { ...db.settings, empresa: { ...db.settings.empresa, ...p } } });
    window.clearTimeout(pending.get('empresa'));
    pending.set('empresa', window.setTimeout(() => { void sb().from('app_settings').upsert({ key: 'empresa', data: db.settings.empresa, updated_at: new Date().toISOString() }).then(({ error }) => error && toast(errMsg(error), 'erro')); }, 600));
  },

  /* tasks */
  async createTask(t: Pick<Task, 'title' | 'description' | 'assignee' | 'difficulty' | 'due_date'>) {
    const { data, error } = await sb().from('tasks').insert({ ...t, created_by: me()?.id }).select().single();
    if (error) { fail(error); return false; }
    commit({ ...db, tasks: [...db.tasks, data as Task] });
    return true;
  },
  async updateTask(id: string, p: Partial<Task>) {
    commit({ ...db, tasks: db.tasks.map((t) => (t.id === id ? { ...t, ...p } : t)) });
    const { error } = await sb().from('tasks').update(p).eq('id', id);
    if (error) { fail(error, loadTasks); return false; }
    return true;
  },
  async setDone(id: string, done: boolean, note?: string) {
    const p: Partial<Task> = { status: done ? 'done' : 'todo', done_at: done ? new Date().toISOString() : null };
    if (note !== undefined) p.note = note;
    commit({ ...db, tasks: db.tasks.map((t) => (t.id === id ? { ...t, ...p } : t)) });
    const { status, note: n } = p;
    const { error } = await sb().from('tasks').update(n !== undefined ? { status, note: n } : { status }).eq('id', id);
    if (error) { fail(error, loadTasks); return false; }
    return true;
  },
  async deleteTask(id: string) {
    commit({ ...db, tasks: db.tasks.filter((t) => t.id !== id) });
    const { error } = await sb().from('tasks').delete().eq('id', id);
    if (error) fail(error, loadTasks);
  },
  async createTemplate(t: Pick<TaskTemplate, 'title' | 'description' | 'assignee' | 'difficulty' | 'repeat'>) {
    const { error } = await sb().from('task_templates').insert({ ...t, created_by: me()?.id });
    if (error) { fail(error); return false; }
    await sb().rpc('generate_daily_tasks');
    await Promise.all([loadTemplates(), loadTasks()]);
    return true;
  },
  async toggleTemplate(id: string, active: boolean) {
    const { error } = await sb().from('task_templates').update({ active }).eq('id', id);
    if (error) fail(error); await loadTemplates();
  },
  async deleteTemplate(id: string) {
    const { error } = await sb().from('task_templates').delete().eq('id', id);
    if (error) fail(error); await loadTemplates();
  },

  /* equipe (só o admin geral) */
  async createUser(email: string, password: string, name: string, role: 'admin' | 'member', hidden: boolean) {
    const { error } = await sb().rpc('admin_create_user', { p_email: email, p_password: password, p_name: name, p_role: role, p_hidden: hidden });
    if (error) return errMsg(error);
    await loadTeam(); return null;
  },
  async updateProfile(id: string, p: Partial<Pick<Profile, 'name' | 'role' | 'hidden'>>) {
    const { error } = await sb().from('profiles').update(p).eq('id', id);
    if (error) { fail(error); return false; }
    await loadTeam(); return true;
  },
  async setPassword(id: string, password: string) {
    const { error } = await sb().rpc('admin_set_password', { p_user: id, p_password: password });
    return error ? errMsg(error) : null;
  },
  async setActive(id: string, active: boolean) {
    const { error } = await sb().rpc('admin_set_active', { p_user: id, p_active: active });
    if (error) { fail(error); return false; }
    await loadTeam(); return true;
  },

  exportJson: () => JSON.stringify({ exportadoEm: new Date().toISOString(), leads: db.leads, posts: db.posts, docs: db.docs, tasks: db.tasks, equipe: db.team.map(({ id, name, email, role }) => ({ id, name, email, role })) }, null, 2),
};

/* ================= ajudas para tasks ================= */
export const tasksOf = (userId: string, list = db.tasks) => list.filter((t) => t.assignee === userId);
export const todayTasks = (list: Task[]) => list.filter((t) => t.due_date === today() || (t.status === 'done' && t.done_at && t.done_at.slice(0, 10) === today() && t.due_date <= today()));
export const overdue = (list: Task[]) => list.filter((t) => t.status === 'todo' && t.due_date < today());
export const hardest = (list: Task[]) => [...list].filter((t) => t.status === 'todo').sort((a, b) => b.difficulty - a.difficulty || a.due_date.localeCompare(b.due_date))[0];
export const personName = (id: string | null) => db.team.find((p) => p.id === id)?.name || 'Alguém';

/* ================= avisos na tela ================= */
type Toast = { id: string; text: string; tone: 'ok' | 'erro' };
let toasts: Toast[] = [];
const tsubs = new Set<() => void>();
let tver = 0;
export function toast(text: string, tone: Toast['tone'] = 'ok') {
  const t = { id: uid(), text, tone };
  toasts = [...toasts, t]; tver++; tsubs.forEach((f) => f());
  setTimeout(() => { toasts = toasts.filter((x) => x.id !== t.id); tver++; tsubs.forEach((f) => f()); }, 4200);
}
export function useToasts() { useSyncExternalStore((f) => { tsubs.add(f); return () => tsubs.delete(f); }, () => tver); return toasts; }
