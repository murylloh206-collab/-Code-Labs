/**
 * Tabelas novas (reuniões, agenda, financeiro, avisos, clientes) com cache na memória,
 * atualização em tempo real e recarga das tabelas que dependem umas das outras.
 */
import { useEffect, useSyncExternalStore } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { errMsg, sb } from './supa';
import { toast } from './store';
import { getAuth } from './auth';

export type Key = 'meetings' | 'calendar_events' | 'notifications' | 'notification_reads' | 'sales' | 'fin_entries' | 'fin_payments' | 'fin_recurring' | 'client_orgs' | 'crm_simulations';
const ORDER: Record<Key, [string, boolean]> = {
  meetings: ['starts_at', true], calendar_events: ['starts_at', true], notifications: ['created_at', false], notification_reads: ['read_at', false],
  sales: ['signed_on', false], fin_entries: ['due_date', true], fin_payments: ['paid_on', false], fin_recurring: ['created_at', true], client_orgs: ['name', true], crm_simulations: ['created_at', false],
};
const DEPENDS: Partial<Record<Key, Key[]>> = {
  meetings: ['calendar_events'], calendar_events: ['meetings', 'fin_entries'], fin_entries: ['calendar_events'],
  fin_payments: ['fin_entries', 'calendar_events'], fin_recurring: ['fin_entries', 'calendar_events'], sales: ['fin_entries', 'calendar_events'],
};

type Slot = { rows: Record<string, unknown>[]; loaded: boolean; loading: boolean; error: string };
const slots = new Map<Key, Slot>();
let version = 0;
const subs = new Set<() => void>();
const emit = () => { version++; subs.forEach((f) => f()); };
const slot = (k: Key): Slot => { let s = slots.get(k); if (!s) { s = { rows: [], loaded: false, loading: false, error: '' }; slots.set(k, s); } return s; };

export async function reload(k: Key) {
  const s = slot(k);
  s.loading = true;
  const [col, asc] = ORDER[k];
  let q = sb().from(k).select('*').order(col, { ascending: asc });
  if (k === 'notifications') q = q.limit(300);
  if (k === 'calendar_events' || k === 'fin_entries') q = q.limit(3000);
  const { data, error } = await q;
  s.loading = false; s.loaded = true;
  if (error) s.error = errMsg(error); else { s.rows = data as Record<string, unknown>[]; s.error = ''; }
  emit();
}
const reloadWithDeps = async (k: Key) => { await reload(k); for (const d of DEPENDS[k] || []) if (slot(d).loaded) void reload(d); };

/** Linhas de uma tabela (carrega na primeira vez que uma tela pede). */
export function useLive<T>(k: Key): { rows: T[]; loaded: boolean; error: string } {
  useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => version);
  const s = slot(k);
  useEffect(() => { if (!s.loaded && !s.loading) void reload(k); }, [k]); // eslint-disable-line
  return { rows: s.rows as T[], loaded: s.loaded, error: s.error };
}
export const getRows = <T,>(k: Key) => slot(k).rows as T[];

/* ---------------- gravações ---------------- */
export async function insertRow<T>(k: Key, row: Record<string, unknown>): Promise<T | null> {
  const { data, error } = await sb().from(k).insert(row).select().single();
  if (error) { toast(errMsg(error), 'erro'); return null; }
  await reloadWithDeps(k);
  return data as T;
}
export async function insertRows(k: Key, rows: Record<string, unknown>[]): Promise<boolean> {
  const { error } = await sb().from(k).insert(rows);
  if (error) { toast(errMsg(error), 'erro'); return false; }
  await reloadWithDeps(k);
  return true;
}
export async function updateRow(k: Key, id: string, patch: Record<string, unknown>): Promise<boolean> {
  const { error } = await sb().from(k).update(patch).eq('id', id);
  if (error) { toast(errMsg(error), 'erro'); await reload(k); return false; }
  await reloadWithDeps(k);
  return true;
}
export async function deleteRow(k: Key, id: string): Promise<boolean> {
  const { error } = await sb().from(k).delete().eq('id', id);
  if (error) { toast(errMsg(error), 'erro'); return false; }
  await reloadWithDeps(k);
  return true;
}
export async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T | null> {
  const { data, error } = await sb().rpc(fn, args);
  if (error) { toast(errMsg(error), 'erro'); return null; }
  return data as T;
}

/* ---------------- ajustes guardados no banco (app_settings) ---------------- */
const settingsCache = new Map<string, unknown>();
export async function getSetting<T>(key: string): Promise<T | null> {
  if (settingsCache.has(key)) return settingsCache.get(key) as T;
  const { data } = await sb().from('app_settings').select('data').eq('key', key).maybeSingle();
  const v = (data?.data as T) ?? null;
  settingsCache.set(key, v);
  return v;
}
export async function setSetting(key: string, value: unknown): Promise<boolean> {
  const { error } = await sb().from('app_settings').upsert({ key, data: value, updated_at: new Date().toISOString() });
  if (error) { toast(errMsg(error), 'erro'); return false; }
  settingsCache.set(key, value);
  emit();
  return true;
}
export function useSetting<T>(key: string, fallback: T): T {
  useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => version);
  useEffect(() => { if (!settingsCache.has(key)) void getSetting(key).then(() => emit()); }, [key]);
  return (settingsCache.get(key) as T) ?? fallback;
}

/* ---------------- avisos: lidos / não lidos ---------------- */
export type Notif = { id: string; kind: string; title: string; body: string; area: 'leads' | 'inbox' | 'calendario' | 'financeiro' | 'reunioes'; link_type: string | null; link_id: string | null; created_at: string };
export function useUnread() {
  const n = useLive<Notif>('notifications');
  const r = useLive<{ notification_id: string }>('notification_reads');
  const read = new Set(r.rows.map((x) => x.notification_id));
  const unread = n.rows.filter((x) => !read.has(x.id));
  const byArea = (a: Notif['area']) => unread.filter((x) => x.area === a).length;
  return { all: n.rows, unread, read, byArea, loaded: n.loaded && r.loaded };
}
export async function markRead(ids: string[], read = true) {
  if (!ids.length) return;
  const me = getAuth().profile?.id;
  if (read) {
    const { error } = await sb().from('notification_reads').upsert(ids.map((id) => ({ notification_id: id, user_id: me })), { onConflict: 'notification_id,user_id', ignoreDuplicates: true });
    if (error) toast(errMsg(error), 'erro');
  } else {
    const { error } = await sb().from('notification_reads').delete().in('notification_id', ids);
    if (error) toast(errMsg(error), 'erro');
  }
  await reload('notification_reads');
}

/* ---------------- tempo real ---------------- */
let channel: RealtimeChannel | null = null;
let timer = 0;
const unsubscribe = () => { if (channel) { void sb().removeChannel(channel); channel = null; } window.clearInterval(timer); };
export function startLive(onNotif?: (n: Notif) => void) {
  unsubscribe();
  const tables: Key[] = ['meetings', 'calendar_events', 'notifications', 'fin_entries'];
  let ch = sb().channel('crm-v3-' + Math.random().toString(36).slice(2));
  tables.forEach((t) => {
    ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: t }, (p) => {
      if (t === 'notifications' && p.eventType === 'INSERT' && onNotif) onNotif(p.new as Notif);
      if (slot(t).loaded) void reloadWithDeps(t);
    });
  });
  channel = ch.subscribe();
  const tick = async () => {
    await sb().rpc('generate_daily_alerts').then(() => undefined, () => undefined);
    if (slot('notifications').loaded) void reload('notifications');
  };
  void tick();
  timer = window.setInterval(tick, 5 * 60 * 1000);
}
/** Ao sair: para o tempo real e esquece os dados (o próximo login carrega de novo). */
export function stopLive() { unsubscribe(); slots.clear(); settingsCache.clear(); emit(); }
