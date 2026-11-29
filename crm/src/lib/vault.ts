/**
 * Cofre de senhas da empresa.
 * Tudo é criptografado AQUI, no aparelho, com AES-256-GCM.
 * A chave vem da senha mestra (PBKDF2-SHA256, 600 mil rodadas) e nunca é enviada ao banco.
 * O banco só guarda texto embaralhado: sem a senha mestra, ninguém lê nada.
 */
import { sb } from './supa';

export type VaultItem = { id: string; titulo: string; categoria: string; usuario: string; senha: string; url: string; notas: string; updatedAt: string };
export const CATEGORIAS = ['E-mail', 'Banco de dados', 'Hospedagem e servidor', 'Domínio', 'Redes sociais', 'Banco e financeiro', 'Ferramentas', 'Outros'];

const CHECK = 'codelabs-cofre-v1';
const ITER = 600000;
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (b: ArrayBuffer | Uint8Array) => { const a = b instanceof Uint8Array ? b : new Uint8Array(b); let s = ''; a.forEach((x) => { s += String.fromCharCode(x); }); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)) as Uint8Array<ArrayBuffer>;

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function seal(key: CryptoKey, text: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text));
  return { iv: b64(iv), ct: b64(ct) };
}
async function open(key: CryptoKey, iv: string, ct: string) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, key, unb64(ct));
  return dec.decode(pt);
}

type Meta = { salt: string; iterations: number; check_iv: string; check_ct: string };
let key: CryptoKey | null = null;
let lockTimer = 0;
const LOCK_MS = 5 * 60 * 1000;
const lockSubs = new Set<() => void>();
export const onLock = (f: () => void) => { lockSubs.add(f); return () => lockSubs.delete(f); };
export const isUnlocked = () => !!key;
export function lock() { key = null; window.clearTimeout(lockTimer); lockSubs.forEach((f) => f()); }
export function touch() { window.clearTimeout(lockTimer); if (key) lockTimer = window.setTimeout(lock, LOCK_MS); }

export async function getMeta(): Promise<Meta | null> {
  const { data, error } = await sb().from('vault_meta').select('*').eq('id', 1).maybeSingle();
  if (error) throw error;
  return data as Meta | null;
}

export async function createVault(password: string) {
  if (password.length < 10) throw new Error('A senha mestra precisa ter pelo menos 10 caracteres.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const k = await derive(password, salt, ITER);
  const c = await seal(k, CHECK);
  const { error } = await sb().from('vault_meta').insert({ id: 1, salt: b64(salt), iterations: ITER, check_iv: c.iv, check_ct: c.ct });
  if (error) throw error;
  key = k; touch();
}

export async function unlock(password: string): Promise<boolean> {
  const m = await getMeta();
  if (!m) throw new Error('O cofre ainda não foi criado.');
  const k = await derive(password, unb64(m.salt), m.iterations);
  try { if ((await open(k, m.check_iv, m.check_ct)) !== CHECK) return false; } catch { return false; }
  key = k; touch();
  return true;
}

export async function listItems(): Promise<VaultItem[]> {
  if (!key) throw new Error('Cofre trancado.');
  touch();
  const { data, error } = await sb().from('vault_items').select('*').order('updated_at', { ascending: false });
  if (error) throw error;
  const out: VaultItem[] = [];
  for (const r of data as { id: string; iv: string; ct: string; updated_at: string }[]) {
    try { out.push({ ...(JSON.parse(await open(key, r.iv, r.ct)) as VaultItem), id: r.id, updatedAt: r.updated_at }); } catch { /* item de outra senha mestra */ }
  }
  return out.sort((a, b) => a.categoria.localeCompare(b.categoria) || a.titulo.localeCompare(b.titulo));
}

export async function saveItem(it: Omit<VaultItem, 'id' | 'updatedAt'> & { id?: string }) {
  if (!key) throw new Error('Cofre trancado.');
  touch();
  const { id, ...rest } = it;
  const c = await seal(key, JSON.stringify(rest));
  const row = { iv: c.iv, ct: c.ct, updated_at: new Date().toISOString() };
  const { error } = id ? await sb().from('vault_items').update(row).eq('id', id) : await sb().from('vault_items').insert(row);
  if (error) throw error;
}
export async function deleteItem(id: string) {
  touch();
  const { error } = await sb().from('vault_items').delete().eq('id', id);
  if (error) throw error;
}

/** Troca a senha mestra: recriptografa todos os itens (só o admin geral). */
export async function changeMaster(current: string, next: string) {
  if (next.length < 10) throw new Error('A nova senha mestra precisa ter pelo menos 10 caracteres.');
  if (!(await unlock(current))) throw new Error('A senha mestra atual está incorreta.');
  const items = await listItems();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const k = await derive(next, salt, ITER);
  const c = await seal(k, CHECK);
  const rows = await Promise.all(items.map(async ({ id, updatedAt: _u, ...rest }) => ({ id, ...(await seal(k, JSON.stringify(rest))) })));
  for (const r of rows) { const { error } = await sb().from('vault_items').update({ iv: r.iv, ct: r.ct }).eq('id', r.id); if (error) throw error; }
  const { error } = await sb().from('vault_meta').update({ salt: b64(salt), iterations: ITER, check_iv: c.iv, check_ct: c.ct, updated_at: new Date().toISOString() }).eq('id', 1);
  if (error) throw error;
  key = k; touch();
}

export function generatePassword(len = 20) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?-_';
  const r = crypto.getRandomValues(new Uint32Array(len));
  return Array.from(r, (x) => chars[x % chars.length]).join('');
}
