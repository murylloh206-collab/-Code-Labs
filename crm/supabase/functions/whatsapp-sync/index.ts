// Importa os contatos e o histórico de conversas do WhatsApp da empresa (Evolution API v2).
// Só admins. A tela chama em etapas para caber no tempo da função:
//   { step: "contacts" }               → grava todos os contatos e devolve as conversas, da mais recente para a mais antiga
//   { step: "messages", chats: [...] } → importa as últimas mensagens de até 15 conversas e classifica cada uma
// Deploy: supabase functions deploy whatsapp-sync
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { normPhone, parseWebhook, phoneKey, phoneVariants } from '../_shared/whatsapp.ts';
import { autoTexts, isAutoReply, reclassify } from '../_shared/wadb.ts';

const env = (k: string) => Deno.env.get(k) || '';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const POR_CONVERSA = 60;

type Chat = { jid: string; phone: string; name: string; picture: string; at: number; unread: number };
// deno-lint-ignore no-explicit-any
const phoneOf = (o: any): string => {
  const r = String(o?.remoteJid || o?.id || '');
  if (r.endsWith('@s.whatsapp.net')) return normPhone(r);
  if (r.endsWith('@lid')) { const alt = String(o?.remoteJidAlt || o?.lastMessage?.key?.remoteJidAlt || o?.lastMessage?.key?.senderPn || ''); return alt.endsWith('@s.whatsapp.net') ? normPhone(alt) : ''; }
  return '';
};
const tsOf = (v: unknown) => { const n = typeof v === 'string' && isNaN(Number(v)) ? Date.parse(v) : Number(v); return !n ? 0 : n < 1e12 ? n * 1000 : n; };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'Método não permitido.' }, 405);
  const user = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: req.headers.get('authorization') || '' } }, auth: { persistSession: false } });
  const { data: isAdmin } = await user.rpc('is_admin');
  if (isAdmin !== true) return json({ ok: false, error: 'Você não tem permissão.' }, 403);
  if (env('WA_PROVIDER') === 'meta') return json({ ok: false, error: 'A API oficial da Meta não deixa importar contatos nem conversas antigas. As conversas aparecem aqui a partir das próximas mensagens.' }, 400);
  if ((env('WA_PROVIDER') || 'evolution') !== 'evolution') return json({ ok: false, error: 'A importação de contatos funciona só com a Evolution API.' }, 400);
  if (!env('EVO_URL') || !env('EVO_API_KEY') || !env('EVO_INSTANCE')) return json({ ok: false, error: 'O WhatsApp ainda não está conectado no servidor.' }, 503);
  const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  let body: { step?: string; chats?: Chat[] };
  try { body = await req.json(); } catch { return json({ ok: false, error: 'Pedido inválido.' }, 400); }

  const base = env('EVO_URL').replace(/\/$/, '');
  const inst = encodeURIComponent(env('EVO_INSTANCE'));
  const evo = async (path: string, payload: unknown) => {
    const r = await fetch(`${base}/chat/${path}/${inst}`, { method: 'POST', headers: { apikey: env('EVO_API_KEY'), 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    if (r.status === 401 || r.status === 403) throw new Error('O gateway recusou a chave de acesso. Confira os segredos no Supabase.');
    if (r.status === 404) {
      const t = await r.text().catch(() => '');
      console.error('whatsapp-sync 404:', path, t.slice(0, 300));
      throw new Error(/instance|inst[aâ]ncia/i.test(t) || !t
        ? `A instância "${env('EVO_INSTANCE')}" não existe em ${base}. Confira o segredo EVO_INSTANCE (maiúsculas contam) e o EVO_URL.`
        : `O servidor Evolution não tem a rota /chat/${path}. Confira se o EVO_URL aponta para a Evolution API v2.`);
    }
    if (!r.ok) throw new Error(`O WhatsApp respondeu com erro ${r.status}. Confira se o número está conectado.`);
    return r.json();
  };
  const meu = normPhone(env('WA_NUMBER'));

  try {
    if (body.step === 'contacts') {
      const [contacts, chats] = await Promise.all([evo('findContacts', { where: {} }).catch(() => []), evo('findChats', {})]);
      const byPhone = new Map<string, Chat>();
      for (const c of (Array.isArray(contacts) ? contacts : []) as Record<string, unknown>[]) {
        const phone = phoneOf(c); if (!phone || phone === meu) continue;
        byPhone.set(phone, { jid: String(c.remoteJid || ''), phone, name: String(c.pushName || c.name || ''), picture: String(c.profilePicUrl || ''), at: 0, unread: 0 });
      }
      for (const c of (Array.isArray(chats) ? chats : []) as Record<string, unknown>[]) {
        const phone = phoneOf(c); if (!phone || phone === meu) continue;
        const old = byPhone.get(phone);
        const last = c.lastMessage as Record<string, unknown> | undefined;
        byPhone.set(phone, { jid: String(c.remoteJid || old?.jid || ''), phone, name: old?.name || String(c.pushName || c.name || ''), picture: old?.picture || String(c.profilePicUrl || ''), at: Math.max(tsOf(c.updatedAt), tsOf(last?.messageTimestamp)), unread: Number(c.unreadCount || 0) });
      }
      const all = [...byPhone.values()];
      // grava em lotes; nome e foto só preenchem (não apagam o que já existe)
      const { data: exist } = await sb.from('channel_identities').select('id,external_id,display_name,picture_url,lead_id').eq('channel', 'whatsapp');
      // chave sem o 9 extra: o mesmo número em outro formato reaproveita o contato que já existe
      const map = new Map(((exist || []) as { id: string; external_id: string; display_name: string; picture_url: string; lead_id: string | null }[]).map((e) => [phoneKey(e.external_id), e]));
      const novos = [...new Map(all.filter((c) => !map.has(phoneKey(c.phone))).map((c) => [phoneKey(c.phone), { channel: 'whatsapp', external_id: c.phone, display_name: c.name, picture_url: c.picture }])).values()];
      for (let i = 0; i < novos.length; i += 500) await sb.from('channel_identities').upsert(novos.slice(i, i + 500), { onConflict: 'channel,external_id', ignoreDuplicates: true });
      for (const c of all) {
        const e = map.get(phoneKey(c.phone)); if (!e) continue;
        const patch: Record<string, unknown> = {};
        if (c.name && !e.display_name) patch.display_name = c.name;
        if (c.picture && c.picture !== e.picture_url) patch.picture_url = c.picture;
        if (Object.keys(patch).length) await sb.from('channel_identities').update(patch).eq('id', e.id);
      }
      for (const c of all.filter((x) => x.unread > 0)) await sb.from('channel_identities').update({ unread: c.unread }).eq('channel', 'whatsapp').in('external_id', phoneVariants(c.phone));
      // liga contatos a leads que já têm o mesmo número
      const { data: leads } = await sb.from('leads').select('id,whatsapp').not('whatsapp', 'is', null).limit(5000);
      const porChave = new Map(((leads || []) as { id: string; whatsapp: string }[]).filter((l) => l.whatsapp).map((l) => [phoneKey(l.whatsapp), l.id]));
      const { data: soltos } = await sb.from('channel_identities').select('id,external_id').eq('channel', 'whatsapp').is('lead_id', null);
      let ligados = 0;
      for (const s of (soltos || []) as { id: string; external_id: string }[]) {
        const lid = porChave.get(phoneKey(s.external_id));
        if (lid) { await sb.from('channel_identities').update({ lead_id: lid }).eq('id', s.id); await sb.from('messages').update({ lead_id: lid }).eq('identity_id', s.id).is('lead_id', null); ligados++; }
      }
      const conversas = all.filter((c) => c.at > 0 && c.jid).sort((a, b) => b.at - a.at);
      return json({ ok: true, contacts: all.length, linked: ligados, chats: conversas });
    }

    if (body.step === 'messages') {
      const lote = (body.chats || []).slice(0, 15);
      let importadas = 0;
      const autos = await autoTexts(sb);
      for (const c of lote) {
        const phone = normPhone(c.phone); if (!phone || phone === meu) continue;
        const { data: ident } = await sb.from('channel_identities').select('id,lead_id').eq('channel', 'whatsapp').in('external_id', phoneVariants(phone)).order('created_at', { ascending: true }).limit(1).maybeSingle();
        if (!ident) continue;
        const r = await evo('findMessages', { where: { key: { remoteJid: c.jid } }, page: 1, offset: POR_CONVERSA });
        const recs = (r?.messages?.records || r?.records || (Array.isArray(r) ? r : [])) as Record<string, any>[];
        // o número da conversa vale para todas as mensagens (inclusive as que vêm com "@lid")
        const evs = parseWebhook({ event: 'messages.upsert', data: recs.map((m) => ({ ...m, key: { ...(m.key || {}), remoteJid: phone + '@s.whatsapp.net' } })) });
        const rows = evs.filter((e) => e.type === 'message' && e.text).map((e) => e.type === 'message' && ({
          lead_id: ident.lead_id, identity_id: ident.id, channel: 'whatsapp', direction: e.fromMe ? 'out' : 'in', sender_name: e.name, body: e.text,
          external_id: e.id, status: e.fromMe ? 'enviada' : 'recebida', sent_by: null, provider_at: e.at, created_at: e.at, updated_at: e.at,
        })).filter(Boolean) as { direction: string; body: string; provider_at: string; is_auto?: boolean }[];
        // saudação/ausência automática do WhatsApp Business não conta como resposta da equipe
        rows.sort((a, b) => a.provider_at.localeCompare(b.provider_at));
        rows.forEach((m, i) => {
          if (m.direction !== 'out') { m.is_auto = false; return; }
          const prev = rows.slice(0, i).reverse().find((x) => x.direction === 'in');
          m.is_auto = isAutoReply(m.body, autos, prev ? (Date.parse(m.provider_at) - Date.parse(prev.provider_at)) / 1000 : null);
        });
        if (rows.length) { await sb.from('messages').upsert(rows, { onConflict: 'channel,external_id', ignoreDuplicates: true }); importadas += rows.length; }
        await reclassify(sb, ident.id, { recentDays: 30 });
      }
      return json({ ok: true, done: lote.length, messages: importadas });
    }
    return json({ ok: false, error: 'Etapa desconhecida.' }, 400);
  } catch (e) {
    console.error('whatsapp-sync:', e);
    return json({ ok: false, error: e instanceof Error ? e.message : 'Falha ao importar do WhatsApp.' }, 502);
  }
});
