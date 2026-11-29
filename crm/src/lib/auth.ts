/** Login: quem está usando o CRM e o que pode fazer. */
import { useSyncExternalStore } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { Profile } from '../types';
import { errMsg, getConn, sb } from './supa';

/** Login de lojista (cliente da Code Labs): só vê o painel de veículos da própria loja. */
export type ClientCtx = { org_id: string; name: string; org: { id: string; name: string; slug: string; catalog_active: boolean; hosting_until: string | null; crm_active: boolean; crm_plan: string | null } | null };
type State = { status: 'setup' | 'loading' | 'out' | 'in'; session: Session | null; profile: Profile | null; client?: ClientCtx | null };
let st: State = { status: getConn() ? 'loading' : 'setup', session: null, profile: null, client: null };
const subs = new Set<() => void>();
const set = (p: Partial<State>) => { st = { ...st, ...p }; subs.forEach((f) => f()); };
export const getAuth = () => st;
export function useAuth(): State { return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => st); }

async function loadProfile(session: Session): Promise<Profile | null> {
  const { data, error } = await sb().from('profiles').select('*').eq('id', session.user.id).maybeSingle();
  if (error) throw error;
  return (data as Profile) || null;
}
async function loadClient(session: Session): Promise<ClientCtx | null> {
  const { data } = await sb().from('client_members').select('org_id,name').eq('user_id', session.user.id).maybeSingle();
  if (!data) return null;
  const { data: org } = await sb().from('client_orgs').select('id,name,slug,catalog_active,hosting_until,crm_active,crm_plan').eq('id', (data as { org_id: string }).org_id).maybeSingle();
  return { ...(data as { org_id: string; name: string }), org: (org as ClientCtx['org']) || null };
}
export async function refreshClient() { if (st.session && st.client) { const c = await loadClient(st.session); if (c) set({ client: c }); } }

let started = false;
export async function initAuth() {
  if (!getConn()) { set({ status: 'setup' }); return; }
  if (started) return;
  started = true;
  sb().auth.onAuthStateChange((ev, session) => {
    if (ev === 'SIGNED_OUT') set({ status: 'out', session: null, profile: null });
    else if (session && ev === 'TOKEN_REFRESHED') set({ session });
  });
  try {
    const { data } = await sb().auth.getSession();
    if (!data.session) { set({ status: 'out' }); return; }
    const profile = await loadProfile(data.session);
    if (!profile) { const client = await loadClient(data.session); if (client) { set({ status: 'in', session: data.session, profile: null, client }); return; } }
    if (!profile || !profile.active) { await sb().auth.signOut(); set({ status: 'out' }); return; }
    set({ status: 'in', session: data.session, profile, client: null });
  } catch { set({ status: 'out' }); }
}
export function restartAuth() { started = false; set({ status: getConn() ? 'loading' : 'setup', session: null, profile: null }); void initAuth(); }

/** Aceita "muryllo" ou "muryllo@codelabs.com". */
export const fullEmail = (s: string) => { const t = s.trim().toLowerCase(); return t.includes('@') ? t : `${t}@codelabs.com`; };

export async function signIn(email: string, password: string): Promise<string | null> {
  try {
    const { data, error } = await sb().auth.signInWithPassword({ email: fullEmail(email), password });
    if (error) return errMsg(error);
    const profile = await loadProfile(data.session!);
    if (!profile) {
      const client = await loadClient(data.session!);
      if (client) { set({ status: 'in', session: data.session, profile: null, client }); return null; }
      await sb().auth.signOut(); return 'Sua conta existe, mas não tem acesso ao CRM. Fale com o admin geral.';
    }
    if (!profile.active) { await sb().auth.signOut(); return 'Esta conta está desativada. Fale com o admin geral.'; }
    set({ status: 'in', session: data.session, profile, client: null });
    return null;
  } catch (e) { return errMsg(e); }
}
export async function signOut() { try { await sb().auth.signOut(); } catch { /* sem rede */ } set({ status: 'out', session: null, profile: null, client: null }); }
export function patchProfile(p: Partial<Profile>) { if (st.profile) set({ profile: { ...st.profile, ...p } }); }

export async function changeMyPassword(current: string, next: string): Promise<string | null> {
  if (next.length < 8) return 'A nova senha precisa ter pelo menos 8 caracteres.';
  try {
    const email = st.profile?.email || '';
    const chk = await sb().auth.signInWithPassword({ email, password: current });
    if (chk.error) return 'A senha atual está incorreta.';
    const { error } = await sb().auth.updateUser({ password: next });
    return error ? errMsg(error) : null;
  } catch (e) { return errMsg(e); }
}

/** Saudação pelo horário. */
export function greeting(d = new Date()) { const h = d.getHours(); return h >= 5 && h < 12 ? 'Bom dia' : h >= 12 && h < 18 ? 'Boa tarde' : 'Boa noite'; }
export const firstName = (p: Profile | null) => (p?.name || p?.email || '').trim().split(/[\s@]/)[0] || '';

export const can = {
  manageTasks: (p: Profile | null) => p?.role === 'owner',
  manageTeam: (p: Profile | null) => p?.role === 'owner',
  admin: (p: Profile | null) => p?.role === 'owner' || p?.role === 'admin',
};
