/** Conexão com o Supabase (banco, login e tempo real). */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type Conn = { url: string; key: string };
const KEY = 'codelabs-crm-conexao';

const envConn = (): Conn | null => {
  const url = import.meta.env.VITE_SUPABASE_URL, key = import.meta.env.VITE_SUPABASE_ANON_KEY;
  return url && key ? { url, key } : null;
};
export const connFromBuild = !!envConn();

export function getConn(): Conn | null {
  const e = envConn();
  if (e) return e;
  try {
    const j = JSON.parse(localStorage.getItem(KEY) || 'null') as Conn | null;
    return j && j.url && j.key ? j : null;
  } catch { return null; }
}
export function saveConn(c: Conn | null) {
  if (c) localStorage.setItem(KEY, JSON.stringify({ url: c.url.trim().replace(/\/+$/, ''), key: c.key.trim() }));
  else localStorage.removeItem(KEY);
  client = null;
}

let client: SupabaseClient | null = null;
export function sb(): SupabaseClient {
  if (client) return client;
  const c = getConn();
  if (!c) throw new Error('O CRM ainda não foi conectado ao banco de dados.');
  client = createClient(c.url, c.key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'codelabs-crm-sessao' } });
  return client;
}

/** Testa se o endereço e a chave abrem o banco do CRM. */
export async function testConn(c: Conn): Promise<{ ok: boolean; msg: string }> {
  try {
    const r = await fetch(`${c.url.replace(/\/+$/, '')}/rest/v1/profiles?select=id&limit=1`, { headers: { apikey: c.key, Authorization: `Bearer ${c.key}` } });
    if (r.ok) return { ok: true, msg: 'Banco conectado.' };
    if (r.status === 404) return { ok: false, msg: 'Conectou, mas as tabelas do CRM não existem. Rode o arquivo supabase.sql no Supabase.' };
    if (r.status === 401) return { ok: false, msg: 'A chave não foi aceita. Use a chave "anon public" do projeto.' };
    return { ok: false, msg: `O banco respondeu com erro ${r.status}.` };
  } catch { return { ok: false, msg: 'Não consegui falar com o banco. Confira o endereço e a internet.' }; }
}

/** Traduz os erros do Supabase para algo que dá para entender. */
export function errMsg(e: unknown): string {
  const m = String((e as { message?: string })?.message || e || '');
  if (/Invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.';
  if (/banned/i.test(m)) return 'Esta conta está desativada. Fale com o admin geral.';
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Sem conexão com a internet ou com o banco.';
  if (/row-level security/i.test(m)) return 'Você não tem permissão para fazer isso.';
  if (/JWT expired/i.test(m)) return 'Sua sessão expirou. Entre de novo.';
  if (/Password should be at least/i.test(m)) return 'A senha precisa ter pelo menos 8 caracteres.';
  if (/same_password|should be different/i.test(m)) return 'A nova senha precisa ser diferente da atual.';
  return m.replace(/^.*?ERROR:\s*/, '') || 'Algo deu errado.';
}
