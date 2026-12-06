// Recebe as mensagens do WhatsApp: API oficial da Meta (Cloud API) ou gateway (Evolution API / Z-API).
// API oficial: no painel da Meta, URL de callback https://SEU-PROJETO.supabase.co/functions/v1/whatsapp-webhook
//   e token de verificação = WA_WEBHOOK_TOKEN. As mensagens são conferidas pela assinatura (META_APP_SECRET).
// Gateways: https://SEU-PROJETO.supabase.co/functions/v1/whatsapp-webhook?token=WA_WEBHOOK_TOKEN
// Deploy: supabase functions deploy whatsapp-webhook --no-verify-jwt
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { normPhone, parseWebhook, safeEqual } from '../_shared/whatsapp.ts';
import { autoTexts, ensureIdentity, isAutoReply, reclassify, storeMedia } from '../_shared/wadb.ts';
import { verifyChallenge, verifySignature } from '../_shared/instagram.ts';

const env = (k: string) => Deno.env.get(k) || '';

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const meta = env('WA_PROVIDER') === 'meta';
  if (req.method === 'GET' && meta) {
    // verificação do endereço pelo painel da Meta
    const ch = verifyChallenge(url.searchParams, env('WA_WEBHOOK_TOKEN'));
    return ch ? new Response(ch, { status: 200 }) : new Response('forbidden', { status: 403 });
  }
  if (req.method !== 'POST') return new Response('ok', { status: 200 });
  const raw = await req.text();
  if (meta) {
    if (!(await verifySignature(raw, req.headers.get('x-hub-signature-256'), env('META_APP_SECRET')))) { console.warn('whatsapp-webhook: assinatura inválida'); return new Response('forbidden', { status: 403 }); }
  } else {
    const token = url.searchParams.get('token') || req.headers.get('x-webhook-token') || '';
    if (!safeEqual(token, env('WA_WEBHOOK_TOKEN'))) { console.warn('whatsapp-webhook: token inválido'); return new Response('forbidden', { status: 403 }); }
  }
  let body: unknown; try { body = JSON.parse(raw); } catch { return new Response('bad json', { status: 400 }); }
  // o mesmo servidor Evolution pode ter outras instâncias (ex.: grupo de ofertas): só aceita a do CRM
  const inst = (body as { instance?: string })?.instance;
  if (env('WA_PROVIDER') !== 'zapi' && inst && env('EVO_INSTANCE') && inst !== env('EVO_INSTANCE')) return new Response('ignorado', { status: 200 });
  const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  const meu = normPhone(env('WA_NUMBER'));
  let autos: string[] | null = null;

  for (const ev of parseWebhook(body)) {
    try {
      if (ev.type === 'status') {
        const ordem = ev.status === 'lida' ? ['enviada', 'entregue'] : ['enviada'];
        await sb.from('messages').update({ status: ev.status, updated_at: new Date().toISOString() }).eq('channel', 'whatsapp').in('external_id', ev.ids).in('status', ordem);
        continue;
      }
      if (ev.type === 'falha') {
        await sb.from('messages').update({ status: 'falhou', error: ev.error, updated_at: new Date().toISOString() }).eq('channel', 'whatsapp').in('external_id', ev.ids);
        continue;
      }
      if (!ev.phone || ev.phone === meu) continue;
      // já existe (reenvio do gateway ou mensagem que o próprio CRM mandou)? não duplica
      const { data: ja } = await sb.from('messages').select('id').eq('channel', 'whatsapp').eq('external_id', ev.id).maybeSingle();
      if (ja) continue;
      // contato: todo número que conversa aparece na lista de WhatsApp; vira lead só se estiver interessado
      const ident = await ensureIdentity(sb, ev.phone, ev.fromMe ? '' : ev.name, '', env);
      if (!ident) continue;
      let isAuto = false;
      if (ev.fromMe) {
        // mandada pelo CRM (eco que ainda não gravou o id): casa com a que está "enviando"
        const desde = new Date(Date.now() - 5 * 60000).toISOString();
        const { data: pend } = await sb.from('messages').select('id').eq('channel', 'whatsapp').eq('direction', 'out').eq('status', 'enviando').eq('identity_id', ident.id).eq('body', ev.text).gte('updated_at', desde).is('external_id', null).limit(1).maybeSingle();
        if (pend) { await sb.from('messages').update({ external_id: ev.id, status: 'enviada', provider_at: ev.at }).eq('id', pend.id); continue; }
        // mandada pelo celular: resposta de verdade, ou saudação/ausência automática do WhatsApp Business?
        if (autos === null) autos = await autoTexts(sb);
        const { data: lastIn } = await sb.from('messages').select('created_at,provider_at').eq('identity_id', ident.id).eq('direction', 'in').order('created_at', { ascending: false }).limit(1).maybeSingle();
        const secs = lastIn ? (Date.parse(ev.at) - Date.parse(lastIn.provider_at || lastIn.created_at)) / 1000 : null;
        isAuto = isAutoReply(ev.text, autos, secs);
      }
      // foto, áudio, vídeo e documento: baixa da Meta e guarda no CRM (a falha não perde a mensagem)
      const midia = ev.media && meta ? await storeMedia(sb, env, ident.id, ev.id, ev.media) : {};
      await sb.from('messages').upsert({ lead_id: ident.lead_id, identity_id: ident.id, channel: 'whatsapp', direction: ev.fromMe ? 'out' : 'in', sender_name: ev.name, body: ev.text, external_id: ev.id, status: ev.fromMe ? 'enviada' : 'recebida', sent_by: null, provider_at: ev.at, is_auto: isAuto, ...midia }, { onConflict: 'channel,external_id', ignoreDuplicates: true });
      // a resposta da equipe também muda a leitura da conversa (ex.: "pode ser às 10h?" → "sim")
      if (!isAuto) await reclassify(sb, ident.id, { autoLead: !ev.fromMe });
    } catch (e) { console.error('whatsapp-webhook: falha no evento', e); }
  }
  await sb.from('app_settings').upsert({ key: 'integracao_whatsapp', data: { ultimo_evento: new Date().toISOString() }, updated_at: new Date().toISOString() });
  return new Response('ok', { status: 200 });
});
