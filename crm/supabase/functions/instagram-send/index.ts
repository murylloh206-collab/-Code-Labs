// Envia uma resposta pelo Instagram Direct. Só roda quando alguém do CRM clica em "Enviar".
// Segredos: IG_ACCESS_TOKEN (token de usuário do Instagram), IG_ACCOUNT_ID, IG_GRAPH_VERSION (opcional, padrão v25.0).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { errorPt, insideWindow } from '../_shared/instagram.ts';

const env = (k: string) => Deno.env.get(k) || '';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'Método não permitido.' }, 405);

  // quem chamou precisa estar logado e ser admin do CRM
  const auth = req.headers.get('authorization') || '';
  const user = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: isAdmin } = await user.rpc('is_admin');
  if (isAdmin !== true) return json({ ok: false, error: 'Você não tem permissão para enviar mensagens.' }, 403);

  const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  let body: { message_id?: string; status?: boolean };
  try { body = await req.json(); } catch { return json({ ok: false, error: 'Pedido inválido.' }, 400); }

  const token = env('IG_ACCESS_TOKEN'), account = env('IG_ACCOUNT_ID'), v = env('IG_GRAPH_VERSION') || 'v25.0';
  if (body.status) {
    const { data } = await sb.from('app_settings').select('data').eq('key', 'integracao_instagram').maybeSingle();
    let conta = '';
    if (token) { try { const r = await fetch(`https://graph.instagram.com/${v}/me?fields=username`, { headers: { Authorization: `Bearer ${token}` } }); if (r.ok) conta = '@' + (await r.json()).username; } catch { /* sem rede */ } }
    return json({ ok: true, configured: !!(token && account && env('IG_APP_SECRET') && env('IG_VERIFY_TOKEN')), account: conta, last_event: (data?.data as { ultimo_evento?: string })?.ultimo_evento || null });
  }
  if (!body.message_id) return json({ ok: false, error: 'Mensagem não informada.' }, 400);
  if (!token || !account) return json({ ok: false, error: 'O Instagram ainda não está conectado no servidor.' }, 503);

  // trava atômica: só uma tentativa por vez e nunca reenvia o que já foi enviado
  const { data: msg } = await sb.from('messages').update({ status: 'enviando', error: '', updated_at: new Date().toISOString() })
    .eq('id', body.message_id).eq('channel', 'instagram').eq('direction', 'out').in('status', ['pendente', 'falhou']).is('external_id', null)
    .select('id,lead_id,identity_id,body,attempts').maybeSingle();
  if (!msg) {
    const { data: cur } = await sb.from('messages').select('status').eq('id', body.message_id).maybeSingle();
    return json({ ok: cur?.status === 'enviada' || cur?.status === 'entregue' || cur?.status === 'lida', status: cur?.status, error: cur ? undefined : 'Mensagem não encontrada.' });
  }
  const fail = async (error: string, detail: unknown) => {
    console.error('instagram-send:', detail);
    await sb.from('messages').update({ status: 'falhou', error, attempts: (msg.attempts || 0) + 1, updated_at: new Date().toISOString() }).eq('id', msg.id);
    return json({ ok: false, status: 'falhou', error });
  };
  const { data: ident } = await sb.from('channel_identities').select('external_id').eq('id', msg.identity_id).maybeSingle();
  if (!ident) return fail('Este lead não tem uma conversa do Instagram vinculada.', 'sem identidade');
  const { data: last } = await sb.from('messages').select('created_at,provider_at').eq('identity_id', msg.identity_id).eq('direction', 'in').order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (!insideWindow(last?.provider_at || last?.created_at || null)) return fail('Fora da janela de 24 horas: o Instagram só permite responder até 24 h depois da última mensagem do cliente.', 'janela');

  try {
    const r = await fetch(`https://graph.instagram.com/${v}/${account}/messages`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipient: { id: ident.external_id }, message: { text: msg.body } }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.message_id) return fail(errorPt(j.error, r.status), j);
    // se o eco do webhook já gravou este id, só confirma o status
    await sb.from('messages').update({ status: 'enviada', external_id: String(j.message_id), attempts: (msg.attempts || 0) + 1, provider_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', msg.id).is('external_id', null);
    return json({ ok: true, status: 'enviada' });
  } catch (e) {
    // não sabemos se chegou: marca como falha; o reenvio só acontece por clique e o eco do webhook evita duplicar o registro
    return fail('Sem resposta do Instagram. Confira a conversa no app antes de tentar de novo.', e);
  }
});
