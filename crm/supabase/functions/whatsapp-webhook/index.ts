// Recebe as mensagens do WhatsApp vindas do gateway (Evolution API ou Z-API).
// URL do webhook no gateway: https://SEU-PROJETO.supabase.co/functions/v1/whatsapp-webhook?token=WA_WEBHOOK_TOKEN
// Deploy: supabase functions deploy whatsapp-webhook --no-verify-jwt
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { normPhone, parseWebhook, phoneKey, safeEqual } from '../_shared/whatsapp.ts';

const env = (k: string) => Deno.env.get(k) || '';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('ok', { status: 200 });
  const url = new URL(req.url);
  const token = url.searchParams.get('token') || req.headers.get('x-webhook-token') || '';
  if (!safeEqual(token, env('WA_WEBHOOK_TOKEN'))) { console.warn('whatsapp-webhook: token inválido'); return new Response('forbidden', { status: 403 }); }
  let body: unknown; try { body = await req.json(); } catch { return new Response('bad json', { status: 400 }); }
  const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  const meu = normPhone(env('WA_NUMBER'));

  for (const ev of parseWebhook(body)) {
    try {
      if (ev.type === 'status') {
        const ordem = ev.status === 'lida' ? ['enviada', 'entregue'] : ['enviada'];
        await sb.from('messages').update({ status: ev.status, updated_at: new Date().toISOString() }).eq('channel', 'whatsapp').in('external_id', ev.ids).in('status', ordem);
        continue;
      }
      if (!ev.phone || ev.phone === meu) continue;
      // já existe (reenvio do gateway ou mensagem que o próprio CRM mandou)? não duplica
      const { data: ja } = await sb.from('messages').select('id').eq('channel', 'whatsapp').eq('external_id', ev.id).maybeSingle();
      if (ja) continue;
      let { data: ident } = await sb.from('channel_identities').select('id,lead_id').eq('channel', 'whatsapp').eq('external_id', ev.phone).maybeSingle();
      if (!ident) {
        const { data: created } = await sb.from('channel_identities').upsert({ channel: 'whatsapp', external_id: ev.phone, display_name: ev.name }, { onConflict: 'channel,external_id', ignoreDuplicates: true }).select('id,lead_id').maybeSingle();
        ident = created || (await sb.from('channel_identities').select('id,lead_id').eq('channel', 'whatsapp').eq('external_id', ev.phone).single()).data;
      }
      if (!ident) continue;
      if (!ident.lead_id) {
        // procura um lead com o mesmo número (com ou sem o 9); se não achar e o cliente escreveu, cria o lead
        const chave = phoneKey(ev.phone);
        const { data: cands } = await sb.from('leads').select('id,whatsapp').not('whatsapp', 'is', null).order('created_at', { ascending: false }).limit(2000);
        let leadId = (cands || []).find((l: { whatsapp: string }) => l.whatsapp && phoneKey(l.whatsapp) === chave)?.id as string | undefined;
        if (!leadId && !ev.fromMe) {
          const { data: lead } = await sb.from('leads').insert({ empresa: ev.name || `WhatsApp ${ev.phone.slice(2)}`, contato: ev.name, whatsapp: ev.phone.slice(2), origem: 'whatsapp', interesse: '', resumo: ev.text.slice(0, 500) }).select('id').single();
          leadId = lead?.id;
        }
        if (leadId) { await sb.from('channel_identities').update({ lead_id: leadId }).eq('id', ident.id).is('lead_id', null); ident.lead_id = leadId; }
      }
      if (ev.fromMe) {
        // mandada pelo celular (ou eco do CRM que ainda não gravou o id): casa com a que está "enviando"
        const desde = new Date(Date.now() - 5 * 60000).toISOString();
        const { data: pend } = await sb.from('messages').select('id').eq('channel', 'whatsapp').eq('direction', 'out').eq('status', 'enviando').eq('lead_id', ident.lead_id).eq('body', ev.text).gte('updated_at', desde).is('external_id', null).limit(1).maybeSingle();
        if (pend) { await sb.from('messages').update({ external_id: ev.id, status: 'enviada', provider_at: ev.at }).eq('id', pend.id); continue; }
      }
      await sb.from('messages').upsert({ lead_id: ident.lead_id, identity_id: ident.id, channel: 'whatsapp', direction: ev.fromMe ? 'out' : 'in', sender_name: ev.name, body: ev.text, external_id: ev.id, status: ev.fromMe ? 'enviada' : 'recebida', sent_by: null, provider_at: ev.at }, { onConflict: 'channel,external_id', ignoreDuplicates: true });
    } catch (e) { console.error('whatsapp-webhook: falha no evento', e); }
  }
  await sb.from('app_settings').upsert({ key: 'integracao_whatsapp', data: { ultimo_evento: new Date().toISOString() }, updated_at: new Date().toISOString() });
  return new Response('ok', { status: 200 });
});
