// Recebe os eventos de mensagem do Instagram (webhook da Meta).
// Segredos (supabase secrets set): IG_APP_SECRET, IG_VERIFY_TOKEN, IG_ACCOUNT_ID.
// Deploy sem verificação de JWT (a Meta não manda login): supabase functions deploy instagram-webhook --no-verify-jwt
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { parseEvents, verifyChallenge, verifySignature } from '../_shared/instagram.ts';

const env = (k: string) => Deno.env.get(k) || '';
const db = () => createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

async function profileName(igsid: string): Promise<{ name: string; username: string }> {
  const token = env('IG_ACCESS_TOKEN'); if (!token) return { name: '', username: '' };
  try {
    const v = env('IG_GRAPH_VERSION') || 'v25.0';
    const r = await fetch(`https://graph.instagram.com/${v}/${encodeURIComponent(igsid)}?fields=name,username`, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) return { name: '', username: '' };
    const j = await r.json();
    return { name: String(j.name || ''), username: String(j.username || '') };
  } catch { return { name: '', username: '' }; }
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === 'GET') {
    const ch = verifyChallenge(url.searchParams, env('IG_VERIFY_TOKEN'));
    return ch ? new Response(ch, { status: 200 }) : new Response('forbidden', { status: 403 });
  }
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });

  const raw = await req.text();
  if (!(await verifySignature(raw, req.headers.get('x-hub-signature-256'), env('IG_APP_SECRET')))) {
    console.warn('instagram-webhook: assinatura inválida');
    return new Response('invalid signature', { status: 401 });
  }
  let body: unknown; try { body = JSON.parse(raw); } catch { return new Response('bad json', { status: 400 }); }

  const sb = db();
  const me = env('IG_ACCOUNT_ID');
  for (const ev of parseEvents(body)) {
    try {
      if (ev.type === 'read') {
        await sb.from('messages').update({ status: 'lida', updated_at: new Date().toISOString() }).eq('channel', 'instagram').eq('external_id', ev.mid).in('status', ['enviada', 'entregue']);
        continue;
      }
      if (ev.type === 'deleted') {
        await sb.from('messages').update({ body: '(mensagem apagada pelo cliente)', updated_at: new Date().toISOString() }).eq('channel', 'instagram').eq('external_id', ev.mid);
        continue;
      }
      // eco = mensagem que a própria conta enviou (pelo CRM ou pelo app do Instagram)
      const contato = ev.echo ? ev.to : ev.from;
      if (me && contato === me) continue;
      let { data: ident } = await sb.from('channel_identities').select('id,lead_id').eq('channel', 'instagram').eq('external_id', contato).maybeSingle();
      if (!ident) {
        const p = await profileName(contato);
        const { data: created, error } = await sb.from('channel_identities').insert({ channel: 'instagram', external_id: contato, display_name: p.name, username: p.username }).select('id,lead_id').single();
        if (error) { const again = await sb.from('channel_identities').select('id,lead_id').eq('channel', 'instagram').eq('external_id', contato).single(); ident = again.data; } else ident = created;
      }
      if (!ident) continue;
      // contato novo que escreveu primeiro vira lead (regra: só mensagens recebidas criam lead)
      if (!ident.lead_id && !ev.echo) {
        const { data: idrow } = await sb.from('channel_identities').select('display_name,username').eq('id', ident.id).single();
        const nome = idrow?.display_name || (idrow?.username ? '@' + idrow.username : 'Contato do Instagram');
        const { data: lead } = await sb.from('leads').insert({ empresa: nome, contato: idrow?.display_name || '', origem: 'instagram', interesse: '', resumo: ev.text.slice(0, 500), dados: { instagram: idrow?.username || '' } }).select('id').single();
        if (lead) { await sb.from('channel_identities').update({ lead_id: lead.id }).eq('id', ident.id).is('lead_id', null); ident.lead_id = lead.id; }
      }
      const text = ev.text || (ev.attachments ? `(${ev.attachments} anexo${ev.attachments > 1 ? 's' : ''})` : '');
      if (ev.echo) {
        // se foi o CRM que enviou, a linha já existe com este external_id; senão, registra como enviada pelo app
        const { data: exists } = await sb.from('messages').select('id').eq('channel', 'instagram').eq('external_id', ev.mid).maybeSingle();
        // o eco pode chegar antes do CRM gravar o id da Meta: casa com a mensagem que está "enviando"
        if (!exists) {
          const desde = new Date(Date.now() - 5 * 60000).toISOString();
          const { data: pend } = await sb.from('messages').select('id').eq('identity_id', ident.id).eq('direction', 'out').eq('status', 'enviando').eq('body', text).gte('updated_at', desde).is('external_id', null).limit(1).maybeSingle();
          if (pend) { await sb.from('messages').update({ external_id: ev.mid, status: 'enviada', provider_at: ev.at, updated_at: new Date().toISOString() }).eq('id', pend.id); continue; }
        }
        if (!exists) await sb.from('messages').upsert({ lead_id: ident.lead_id, identity_id: ident.id, channel: 'instagram', direction: 'out', body: text, external_id: ev.mid, status: 'enviada', sent_by: null, provider_at: ev.at }, { onConflict: 'channel,external_id', ignoreDuplicates: true });
      } else {
        // idempotente: a Meta pode reenviar o mesmo evento; (channel, external_id) é único
        await sb.from('messages').upsert({ lead_id: ident.lead_id, identity_id: ident.id, channel: 'instagram', direction: 'in', sender_name: '', body: text, external_id: ev.mid, status: 'recebida', sent_by: null, provider_at: ev.at }, { onConflict: 'channel,external_id', ignoreDuplicates: true });
      }
    } catch (e) { console.error('instagram-webhook: falha ao processar evento', ev, e); }
  }
  await sb.from('app_settings').upsert({ key: 'integracao_instagram', data: { ultimo_evento: new Date().toISOString() }, updated_at: new Date().toISOString() });
  // a Meta exige 200 rápido; erros por evento ficam no log
  return new Response('EVENT_RECEIVED', { status: 200 });
});
