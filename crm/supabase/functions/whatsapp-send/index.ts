// Envia uma mensagem de WhatsApp pelo gateway. Só roda quando alguém do CRM clica em "Enviar".
// Segredos: WA_PROVIDER (meta | evolution | zapi), WA_NUMBER, WA_WEBHOOK_TOKEN
//   API oficial: META_WA_TOKEN, META_WA_PHONE_ID, META_APP_SECRET (opcionais: META_WA_TEMPLATE, META_WA_TEMPLATE_LANG)
//   Evolution: EVO_URL, EVO_API_KEY, EVO_INSTANCE · Z-API: ZAPI_INSTANCE, ZAPI_TOKEN, ZAPI_CLIENT_TOKEN
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { buildSend, buildSendMedia, buildStatus, buildTemplate, isConnected, mediaCaption, mediaKind, metaErrorPt, normPhone, sentId, uploadMetaMedia, MEDIA_MAX, type Provider } from '../_shared/whatsapp.ts';
import { storeMedia } from '../_shared/wadb.ts';

const env = (k: string) => Deno.env.get(k) || '';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'Método não permitido.' }, 405);
  const user = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: req.headers.get('authorization') || '' } }, auth: { persistSession: false } });
  const { data: isAdmin } = await user.rpc('is_admin');
  if (isAdmin !== true) return json({ ok: false, error: 'Você não tem permissão para enviar mensagens.' }, 403);
  const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  let body: { message_id?: string; status?: boolean; template?: string; lang?: string; var1?: string; media_retry?: string };
  try { body = await req.json(); } catch { return json({ ok: false, error: 'Pedido inválido.' }, 400); }

  const p = (env('WA_PROVIDER') || 'evolution') as Provider;
  const configured = p === 'meta' ? !!(env('META_WA_TOKEN') && env('META_WA_PHONE_ID')) : p === 'zapi' ? !!(env('ZAPI_INSTANCE') && env('ZAPI_TOKEN')) : !!(env('EVO_URL') && env('EVO_API_KEY') && env('EVO_INSTANCE'));
  if (body.status) {
    let connected = false;
    if (configured) { try { const s = buildStatus(p, env); const r = await fetch(s.url, s.init); connected = r.ok && isConnected(p, await r.json()); } catch { /* sem rede */ } }
    const { data } = await sb.from('app_settings').select('data').eq('key', 'integracao_whatsapp').maybeSingle();
    return json({ ok: true, configured, connected, provider: p, account: env('WA_NUMBER'), last_event: (data?.data as { ultimo_evento?: string })?.ultimo_evento || null,
      template: p === 'meta' ? env('META_WA_TEMPLATE') || 'hello_world' : undefined, template_lang: p === 'meta' ? env('META_WA_TEMPLATE_LANG') || ((env('META_WA_TEMPLATE') || 'hello_world') === 'hello_world' ? 'en_US' : 'pt_BR') : undefined });
  }
  // tenta de novo baixar um arquivo recebido que não foi guardado (a Meta mantém o arquivo por 30 dias)
  if (body.media_retry) {
    const { data: m } = await sb.from('messages').select('id,identity_id,external_id,media_type,media_id,media_mime,media_name,media_path').eq('id', body.media_retry).eq('channel', 'whatsapp').maybeSingle();
    if (!m || !m.media_id || !m.identity_id || !m.external_id) return json({ ok: false, error: 'Arquivo não encontrado.' }, 404);
    if (m.media_path) return json({ ok: true });
    const f = await storeMedia(sb, env, m.identity_id, m.external_id, { kind: m.media_type, id: m.media_id, mime: m.media_mime || '', name: m.media_name || '' });
    await sb.from('messages').update(f).eq('id', m.id);
    return json({ ok: !f.media_error, error: (f.media_error as string) || undefined });
  }
  if (!body.message_id) return json({ ok: false, error: 'Mensagem não informada.' }, 400);
  if (!configured) return json({ ok: false, error: 'O WhatsApp ainda não está conectado no servidor.' }, 503);

  // trava: uma tentativa por vez e nunca reenvia o que já saiu
  const { data: msg } = await sb.from('messages').update({ status: 'enviando', error: '', updated_at: new Date().toISOString() })
    .eq('id', body.message_id).eq('channel', 'whatsapp').eq('direction', 'out').in('status', ['pendente', 'falhou']).is('external_id', null)
    .select('id,lead_id,identity_id,body,attempts,media_type,media_path,media_mime,media_name').maybeSingle();
  if (!msg) {
    const { data: cur } = await sb.from('messages').select('status').eq('id', body.message_id).maybeSingle();
    return json({ ok: ['enviada', 'entregue', 'lida'].includes(cur?.status || ''), status: cur?.status, error: cur ? undefined : 'Mensagem não encontrada.' });
  }
  const fail = async (error: string, detail: unknown) => {
    console.error('whatsapp-send:', detail);
    await sb.from('messages').update({ status: 'falhou', error, attempts: (msg.attempts || 0) + 1, updated_at: new Date().toISOString() }).eq('id', msg.id);
    return json({ ok: false, status: 'falhou', error });
  };
  // número: da identidade do WhatsApp ou do cadastro do lead
  let phone = '';
  let identityId = msg.identity_id as string | null;
  if (identityId) phone = (await sb.from('channel_identities').select('external_id').eq('id', identityId).maybeSingle()).data?.external_id || '';
  if (!phone && msg.lead_id) {
    // a conversa já existente do lead tem prioridade sobre o número digitado no cadastro
    const { data: ex } = await sb.from('channel_identities').select('id,external_id').eq('channel', 'whatsapp').eq('lead_id', msg.lead_id).order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (ex) { phone = ex.external_id; identityId = ex.id; await sb.from('messages').update({ identity_id: ex.id }).eq('id', msg.id); }
  }
  if (!phone && msg.lead_id) {
    const { data: lead } = await sb.from('leads').select('whatsapp,contato').eq('id', msg.lead_id).maybeSingle();
    phone = lead?.whatsapp ? normPhone(lead.whatsapp) : '';
    if (phone) {
      const { data: id } = await sb.from('channel_identities').upsert({ channel: 'whatsapp', external_id: phone, lead_id: msg.lead_id, display_name: lead?.contato || '' }, { onConflict: 'channel,external_id' }).select('id').single();
      identityId = id?.id || null;
      if (identityId) await sb.from('messages').update({ identity_id: identityId }).eq('id', msg.id);
    }
  }
  if (!phone || phone.length < 12) return fail('Este contato não tem um WhatsApp válido cadastrado.', 'sem número');

  // API oficial: texto livre só até 24 h depois da última mensagem do cliente; fora disso, só modelo aprovado
  const tpl = (body.template || '').trim();
  if (p === 'meta' && !tpl) {
    let q = sb.from('messages').select('created_at').eq('channel', 'whatsapp').eq('direction', 'in').order('created_at', { ascending: false }).limit(1);
    q = identityId ? q.eq('identity_id', identityId) : q.eq('lead_id', msg.lead_id);
    const { data: ultima } = await q.maybeSingle();
    if (!ultima || Date.now() - new Date(ultima.created_at).getTime() > 24 * 3600 * 1000) return fail(metaErrorPt({ code: 131047 }, 400), 'fora da janela');
  }

  try {
    let s: { url: string; init: RequestInit };
    if (msg.media_path) {
      // arquivo: sai do bucket do CRM, sobe para a Meta e vai por id
      if (p !== 'meta') return fail('Enviar arquivos só funciona pela API oficial da Meta.', 'media sem meta');
      const kind = mediaKind(msg.media_mime);
      if (!kind) return fail('O WhatsApp não aceita este tipo de arquivo. Use JPG, PNG, MP4, PDF, DOC, XLS, PPT, TXT ou áudio (MP3, M4A, AAC, AMR, OGG).', 'mime ' + msg.media_mime);
      const dl = await sb.storage.from('wa-media').download(msg.media_path);
      if (dl.error || !dl.data) return fail('Não achei o arquivo no CRM. Anexe de novo.', dl.error);
      const bytes = new Uint8Array(await dl.data.arrayBuffer());
      if (bytes.length > MEDIA_MAX[kind]) return fail(`Arquivo grande demais para o WhatsApp (máximo ${Math.round(MEDIA_MAX[kind] / 1048576)} MB para ${kind === 'image' ? 'foto' : kind === 'video' ? 'vídeo' : kind === 'audio' ? 'áudio' : 'documento'}).`, 'tamanho');
      const up = await uploadMetaMedia(env, bytes, msg.media_mime, msg.media_name || 'arquivo');
      if (!up.ok) return fail(up.error, up);
      s = buildSendMedia(env, phone, kind, up.id, mediaCaption(msg.body, kind, msg.media_name), msg.media_name || 'arquivo');
    } else s = p === 'meta' && tpl ? buildTemplate(env, phone, tpl, body.lang || env('META_WA_TEMPLATE_LANG') || (tpl === 'hello_world' ? 'en_US' : 'pt_BR'), body.var1) : buildSend(p, env, phone, msg.body);
    const r = await fetch(s.url, s.init);
    const j = await r.json().catch(() => ({}));
    const id = sentId(p, j);
    if (p === 'meta' && (!r.ok || !id)) return fail(metaErrorPt(j?.error, r.status), j);
    if (!r.ok || !id) return fail(r.status === 401 || r.status === 403 ? 'O gateway recusou a chave de acesso. Confira os segredos no Supabase.' : r.status >= 500 ? 'O WhatsApp está desconectado ou instável. Confira a conexão do número.' : 'O WhatsApp não aceitou a mensagem. Confira o número do cliente.', j);
    await sb.from('messages').update({ status: 'enviada', external_id: id, attempts: (msg.attempts || 0) + 1, provider_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', msg.id).is('external_id', null);
    return json({ ok: true, status: 'enviada' });
  } catch (e) {
    return fail('Sem resposta do WhatsApp. Confira no celular se a mensagem saiu antes de tentar de novo.', e);
  }
});
