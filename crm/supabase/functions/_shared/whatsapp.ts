// WhatsApp: API oficial da Meta (Cloud API) ou gateway não oficial (Evolution API v2 / Z-API). Lógica pura, testável no Node.
// Referências (conferidas em 12/2026):
//   Cloud API: POST https://graph.facebook.com/v25.0/{PHONE_NUMBER_ID}/messages (Bearer) · webhook whatsapp_business_account
//   Evolution v2: POST /message/sendText/{instance} (header apikey) · webhook "messages.upsert" / "messages.update"
//   Z-API: POST /instances/{id}/token/{token}/send-text (header Client-Token) · webhook "ReceivedCallback" / "MessageStatusCallback"
// Gateways não oficiais: o número pode ser bloqueado se mandar muita mensagem para quem não conhece.

export type Provider = 'evolution' | 'zapi' | 'meta';
export type WaMedia = { kind: 'image' | 'audio' | 'video' | 'document' | 'sticker'; id: string; mime: string; name: string };
export type WaEvent =
  | { type: 'message'; id: string; phone: string; fromMe: boolean; text: string; name: string; at: string; media?: WaMedia }
  | { type: 'status'; ids: string[]; status: 'entregue' | 'lida' }
  | { type: 'falha'; ids: string[]; error: string };

/** Só dígitos, com 55 na frente. Aceita "(19) 99595-2224", "5519995952224", "5519995952224@s.whatsapp.net". */
export function normPhone(v: string): string {
  let d = String(v || '').split('@')[0].replace(/\D/g, '');
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return d;
}
/** Chave para achar o mesmo número com ou sem o 9 extra: DDD + últimos 8 dígitos. */
export function phoneKey(v: string): string {
  const d = normPhone(v);
  if (!d.startsWith('55') || d.length < 12) return d;
  return d.slice(2, 4) + d.slice(-8);
}

/** O mesmo celular com e sem o 9 extra (55 + DDD + 9 + 8 dígitos ⇄ 55 + DDD + 8 dígitos). */
export function phoneVariants(v: string): string[] {
  const d = normPhone(v);
  if (!d.startsWith('55')) return [d];
  if (d.length === 13 && d[4] === '9') return [d, d.slice(0, 4) + d.slice(5)];
  if (d.length === 12 && /^[6-9]/.test(d[4])) return [d, d.slice(0, 4) + '9' + d.slice(4)];
  return [d];
}

export function safeEqual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

function evoText(m: Record<string, any> | undefined): string {
  if (!m) return '';
  return String(m.conversation || m.extendedTextMessage?.text || m.imageMessage?.caption || m.videoMessage?.caption || m.documentMessage?.fileName
    || (m.audioMessage ? '(áudio)' : '') || (m.imageMessage ? '(foto)' : '') || (m.stickerMessage ? '(figurinha)' : '') || (m.locationMessage ? '(localização)' : '') || '');
}
const ts = (n: unknown) => { const v = Number(n); return new Date(!v ? Date.now() : v < 1e12 ? v * 1000 : v).toISOString(); };

/** Converte o corpo do webhook (Evolution ou Z-API) em eventos simples. Grupos, status e canais são ignorados. */
export function parseWebhook(body: any): WaEvent[] {
  if (!body || typeof body !== 'object') return [];
  if (body.object === 'whatsapp_business_account') return parseMeta(body);
  // Evolution v2
  if (typeof body.event === 'string') {
    const ev = body.event.toLowerCase().replace('_', '.');
    const list = Array.isArray(body.data) ? body.data : [body.data];
    if (ev === 'messages.upsert' || ev === 'send.message') {
      // contas novas podem vir com "@lid" (id oculto); nesse caso o número vem em remoteJidAlt / senderPn
      const jid = (d: any) => { const r = String(d?.key?.remoteJid || ''); return r.endsWith('@lid') ? String(d.key.remoteJidAlt || d.key.senderPn || '') : r; };
      return list.filter((d: any) => jid(d).endsWith('@s.whatsapp.net')).map((d: any) => ({
        type: 'message' as const, id: String(d.key.id), phone: normPhone(jid(d)), fromMe: !!d.key.fromMe,
        text: evoText(d.message), name: d.key.fromMe ? '' : String(d.pushName || ''), at: ts(d.messageTimestamp),
      }));
    }
    if (ev === 'messages.update') {
      const out: WaEvent[] = [];
      for (const d of list) {
        const st = String(d?.status || d?.update?.status || '').toUpperCase();
        const id = String(d?.keyId || d?.key?.id || d?.messageId || '');
        if (!id) continue;
        if (st === 'READ' || st === 'PLAYED') out.push({ type: 'status', ids: [id], status: 'lida' });
        else if (st === 'DELIVERY_ACK' || st === 'DELIVERED') out.push({ type: 'status', ids: [id], status: 'entregue' });
      }
      return out;
    }
    return [];
  }
  // Z-API
  if (body.type === 'ReceivedCallback') {
    if (body.isGroup || body.isNewsletter || body.broadcast || body.isStatusReply || !body.phone || String(body.phone).includes('-')) return [];
    const text = body.text?.message || body.image?.caption || body.video?.caption || body.document?.fileName
      || (body.audio ? '(áudio)' : '') || (body.image ? '(foto)' : '') || (body.sticker ? '(figurinha)' : '') || (body.location ? '(localização)' : '') || '';
    return [{ type: 'message', id: String(body.messageId), phone: normPhone(body.phone), fromMe: !!body.fromMe, text: String(text), name: body.fromMe ? '' : String(body.senderName || body.chatName || ''), at: ts(body.momment) }];
  }
  if (body.type === 'MessageStatusCallback' && Array.isArray(body.ids)) {
    const st = String(body.status || '').toUpperCase();
    if (st === 'READ' || st === 'PLAYED') return [{ type: 'status', ids: body.ids.map(String), status: 'lida' }];
    if (st === 'RECEIVED') return [{ type: 'status', ids: body.ids.map(String), status: 'entregue' }];
  }
  return [];
}

/* ---------------- API oficial (Cloud API) ---------------- */
function metaText(m: any): string {
  switch (m?.type) {
    case 'text': return String(m.text?.body || '');
    case 'image': return m.image?.caption || '(foto)';
    case 'video': return m.video?.caption || '(vídeo)';
    case 'audio': return '(áudio)';
    case 'document': return m.document?.caption || m.document?.filename || '(documento)';
    case 'sticker': return '(figurinha)';
    case 'location': return '(localização)' + (m.location?.name ? ' ' + m.location.name : '');
    case 'contacts': return '(contato compartilhado)';
    case 'button': return String(m.button?.text || '');
    case 'interactive': return String(m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || '');
    case 'reaction': return '';
    default: return '(mensagem não suportada)';
  }
}
/** Arquivo anexado à mensagem (foto, áudio, vídeo, documento, figurinha). Só o id: o arquivo é baixado depois. */
export function metaMedia(m: any): WaMedia | undefined {
  const k = m?.type as WaMedia['kind'];
  if (k !== 'image' && k !== 'audio' && k !== 'video' && k !== 'document' && k !== 'sticker') return undefined;
  const o = m[k]; if (!o?.id) return undefined;
  return { kind: k, id: String(o.id), mime: String(o.mime_type || ''), name: String(o.filename || '') };
}
function parseMeta(body: any): WaEvent[] {
  const out: WaEvent[] = [];
  for (const e of Array.isArray(body.entry) ? body.entry : []) {
    for (const ch of Array.isArray(e?.changes) ? e.changes : []) {
      const v = ch?.value || {};
      if (ch?.field === 'messages') {
        const nomes = new Map<string, string>((v.contacts || []).map((c: any) => [String(c.wa_id), String(c.profile?.name || '')]));
        for (const m of v.messages || []) {
          if (m?.group_id || !m?.from) continue;
          const text = metaText(m);
          if (!text) continue;
          out.push({ type: 'message', id: String(m.id), phone: normPhone(m.from), fromMe: false, text, name: nomes.get(String(m.from)) || '', at: ts(m.timestamp), media: metaMedia(m) });
        }
        for (const st of v.statuses || []) {
          const id = String(st?.id || ''); if (!id) continue;
          if (st.status === 'read') out.push({ type: 'status', ids: [id], status: 'lida' });
          else if (st.status === 'delivered') out.push({ type: 'status', ids: [id], status: 'entregue' });
          else if (st.status === 'failed') out.push({ type: 'falha', ids: [id], error: metaErrorPt(st.errors?.[0], 400) });
        }
      }
      // número também usado no app WhatsApp Business (coexistência): o que for mandado pelo celular aparece no CRM
      if (ch?.field === 'smb_message_echoes') {
        for (const m of v.message_echoes || []) {
          const text = metaText(m); if (!text || !m?.to) continue;
          out.push({ type: 'message', id: String(m.id), phone: normPhone(m.to), fromMe: true, text, name: '', at: ts(m.timestamp), media: metaMedia(m) });
        }
      }
    }
  }
  return out;
}
const graph = (env: (k: string) => string) => `${(env('META_GRAPH_URL') || 'https://graph.facebook.com').replace(/\/$/, '')}/${env('META_GRAPH_VERSION') || 'v25.0'}`;
/** Modelo aprovado (para quem não escreveu nas últimas 24 h). Aceita um texto para a variável {{1}}. */
export function buildTemplate(env: (k: string) => string, phone: string, name: string, lang: string, var1?: string): { url: string; init: RequestInit } {
  const template: Record<string, unknown> = { name, language: { code: lang || 'pt_BR' } };
  if (var1) template.components = [{ type: 'body', parameters: [{ type: 'text', text: var1 }] }];
  return { url: `${graph(env)}/${env('META_WA_PHONE_ID')}/messages`,
    init: { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env('META_WA_TOKEN')}` }, body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to: phone, type: 'template', template }) } };
}
/** Erros da Cloud API em português. O detalhe técnico fica no log. */
export function metaErrorPt(err: { code?: number; message?: string } | undefined, httpStatus: number): string {
  const c = Number(err?.code);
  if (c === 131047) return 'Fora da janela de 24 h: o cliente não escreve há mais de um dia. Pela API oficial, só dá para mandar um modelo aprovado.';
  if (c === 190) return 'O token da Meta expirou ou é inválido. Gere um token permanente e atualize o segredo META_WA_TOKEN.';
  if (c === 131030) return 'Número de teste: adicione este destinatário na lista de números permitidos no painel da Meta.';
  if (c === 131026) return 'Este número não pode receber a mensagem (não tem WhatsApp ou não aceitou os termos).';
  if (c === 131056 || c === 130429 || c === 80007 || c === 4) return 'Muitas mensagens em pouco tempo. Espere alguns minutos e tente de novo.';
  if (c === 132001) return 'O modelo não existe ou ainda não foi aprovado nesse idioma.';
  if (c === 132000 || c === 132012) return 'O modelo pede variáveis diferentes das enviadas.';
  if (c === 131042) return 'A conta do WhatsApp Business está com problema de pagamento. Confira no Gerenciador do WhatsApp.';
  if (c === 133010) return 'O número da empresa ainda não foi registrado na API oficial.';
  if (c === 131031 || c === 368) return 'A conta foi bloqueada temporariamente pela Meta. Confira o Gerenciador do WhatsApp.';
  if (c === 10 || c === 200 || c === 3) return 'O token não tem permissão para enviar por este número (whatsapp_business_messaging).';
  if (c === 100) return 'A Meta recusou o pedido. Confira o ID do número (META_WA_PHONE_ID) e o número do cliente.';
  if (httpStatus >= 500) return 'O WhatsApp está instável agora. Tente de novo em instantes.';
  return 'O WhatsApp não aceitou a mensagem. Tente de novo; se repetir, confira a configuração.';
}

/** Monta o pedido de envio de texto para o gateway escolhido. */
export function buildSend(p: Provider, env: (k: string) => string, phone: string, text: string): { url: string; init: RequestInit } {
  if (p === 'meta') {
    return { url: `${graph(env)}/${env('META_WA_PHONE_ID')}/messages`,
      init: { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env('META_WA_TOKEN')}` }, body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to: phone, type: 'text', text: { preview_url: true, body: text } }) } };
  }
  if (p === 'zapi') {
    return { url: `https://api.z-api.io/instances/${env('ZAPI_INSTANCE')}/token/${env('ZAPI_TOKEN')}/send-text`,
      init: { method: 'POST', headers: { 'Content-Type': 'application/json', 'Client-Token': env('ZAPI_CLIENT_TOKEN') }, body: JSON.stringify({ phone, message: text }) } };
  }
  return { url: `${env('EVO_URL').replace(/\/$/, '')}/message/sendText/${encodeURIComponent(env('EVO_INSTANCE'))}`,
    init: { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: env('EVO_API_KEY') }, body: JSON.stringify({ number: phone, text }) } };
}
/** Id da mensagem na resposta do gateway. */
export function sentId(p: Provider, j: any): string { return String((p === 'meta' ? j?.messages?.[0]?.id : p === 'zapi' ? j?.messageId || j?.id : j?.key?.id) || ''); }

/** Pedido para conferir se o número está conectado. */
export function buildStatus(p: Provider, env: (k: string) => string): { url: string; init: RequestInit } {
  if (p === 'meta') return { url: `${graph(env)}/${env('META_WA_PHONE_ID')}?fields=display_phone_number,verified_name,quality_rating`, init: { headers: { Authorization: `Bearer ${env('META_WA_TOKEN')}` } } };
  if (p === 'zapi') return { url: `https://api.z-api.io/instances/${env('ZAPI_INSTANCE')}/token/${env('ZAPI_TOKEN')}/status`, init: { headers: { 'Client-Token': env('ZAPI_CLIENT_TOKEN') } } };
  return { url: `${env('EVO_URL').replace(/\/$/, '')}/instance/connectionState/${encodeURIComponent(env('EVO_INSTANCE'))}`, init: { headers: { apikey: env('EVO_API_KEY') } } };
}
export function isConnected(p: Provider, j: any): boolean { return p === 'meta' ? !!(j?.display_phone_number || j?.id) : p === 'zapi' ? !!j?.connected : String(j?.instance?.state || j?.state || '') === 'open'; }

/* ---------------- Arquivos (API oficial) ---------------- */
/** Limites do WhatsApp: foto 5 MB, áudio e vídeo 16 MB, documento 100 MB (o CRM limita a 50 MB pelo Storage). */
export const MEDIA_MAX: Record<WaMedia['kind'], number> = { image: 5 * 1024 * 1024, audio: 16 * 1024 * 1024, video: 16 * 1024 * 1024, document: 50 * 1024 * 1024, sticker: 1024 * 1024 };
const DOC_MIMES = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'text/plain'];
/** Tipo de mensagem do WhatsApp para um arquivo, ou null se a API oficial não aceita esse formato. */
export function mediaKind(mime: string): Exclude<WaMedia['kind'], 'sticker'> | null {
  const m = String(mime || '').toLowerCase().split(';')[0].trim();
  if (m === 'image/jpeg' || m === 'image/png') return 'image';
  if (m === 'video/mp4' || m === 'video/3gpp') return 'video';
  if (['audio/aac', 'audio/amr', 'audio/mpeg', 'audio/mp4', 'audio/ogg'].includes(m)) return 'audio';
  if (DOC_MIMES.includes(m)) return 'document';
  return null;
}
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/3gpp': '3gp', 'video/quicktime': 'mov',
  'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/amr': 'amr', 'application/pdf': 'pdf', 'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx', 'application/vnd.ms-excel': 'xls', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-powerpoint': 'ppt', 'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx', 'text/plain': 'txt' };
export const extFor = (mime: string) => EXT[String(mime || '').toLowerCase().split(';')[0].trim()] || 'bin';
/** Nome seguro para o Storage: sem acento, espaço ou símbolo. */
export function safeName(n: string, fallback = 'arquivo'): string {
  const base = String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._]+/, '').slice(-80);
  return base || fallback;
}

/** Baixa um arquivo recebido: a Meta devolve um link temporário (5 min) que também exige o token. */
export async function downloadMetaMedia(env: (k: string) => string, mediaId: string, maxBytes = 25 * 1024 * 1024):
  Promise<{ ok: true; bytes: Uint8Array; mime: string } | { ok: false; error: string }> {
  try {
    const auth = { Authorization: `Bearer ${env('META_WA_TOKEN')}` };
    const r1 = await fetch(`${graph(env)}/${encodeURIComponent(mediaId)}`, { headers: auth, signal: AbortSignal.timeout(15000) });
    const j = await r1.json().catch(() => ({}));
    if (!r1.ok || !j?.url) return { ok: false, error: j?.error?.code === 190 ? 'Token da Meta vencido: não consegui baixar o arquivo.' : 'A Meta não liberou o arquivo (pode ter passado de 30 dias).' };
    if (Number(j.file_size) > maxBytes) return { ok: false, error: 'Arquivo grande demais para guardar no CRM.' };
    const r2 = await fetch(String(j.url), { headers: auth, signal: AbortSignal.timeout(45000) });
    if (!r2.ok) return { ok: false, error: 'Não consegui baixar o arquivo da Meta.' };
    const buf = new Uint8Array(await r2.arrayBuffer());
    if (buf.length > maxBytes) return { ok: false, error: 'Arquivo grande demais para guardar no CRM.' };
    return { ok: true, bytes: buf, mime: String(j.mime_type || r2.headers.get('content-type') || '') };
  } catch { return { ok: false, error: 'Não consegui baixar o arquivo (sem resposta da Meta).' }; }
}

/** Envia o arquivo para a Meta e devolve o id dele (usado na mensagem). */
export async function uploadMetaMedia(env: (k: string) => string, bytes: Uint8Array, mime: string, name: string): Promise<{ ok: true; id: string } | { ok: false; error: string; code?: number }> {
  try {
    const f = new FormData();
    f.append('messaging_product', 'whatsapp');
    f.append('type', mime);
    f.append('file', new Blob([bytes as BlobPart], { type: mime }), name);
    const r = await fetch(`${graph(env)}/${env('META_WA_PHONE_ID')}/media`, { method: 'POST', headers: { Authorization: `Bearer ${env('META_WA_TOKEN')}` }, body: f, signal: AbortSignal.timeout(60000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j?.id) return { ok: false, error: metaErrorPt(j?.error, r.status), code: j?.error?.code };
    return { ok: true, id: String(j.id) };
  } catch { return { ok: false, error: 'Sem resposta da Meta ao enviar o arquivo. Tente de novo.' }; }
}

/** Mensagem com arquivo (id vindo de uploadMetaMedia). Áudio não aceita legenda. */
export function buildSendMedia(env: (k: string) => string, phone: string, kind: Exclude<WaMedia['kind'], 'sticker'>, mediaId: string, caption: string, filename: string): { url: string; init: RequestInit } {
  const o: Record<string, unknown> = { id: mediaId };
  if (caption && kind !== 'audio') o.caption = caption;
  if (kind === 'document') o.filename = filename;
  return { url: `${graph(env)}/${env('META_WA_PHONE_ID')}/messages`,
    init: { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env('META_WA_TOKEN')}` },
      body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to: phone, type: kind, [kind]: o }) } };
}

/** Texto que o CRM usa no lugar da legenda quando o arquivo não tem uma (aparece na lista de conversas). */
export function mediaPlaceholder(kind: string, name = ''): string {
  return kind === 'image' ? '(foto)' : kind === 'video' ? '(vídeo)' : kind === 'audio' ? '(áudio)' : kind === 'sticker' ? '(figurinha)' : (name || '(documento)');
}
/** A mensagem tem legenda de verdade? (não é o texto padrão nem o nome do arquivo) */
export function mediaCaption(body: string, kind: string, name = ''): string {
  const b = String(body || '').trim();
  return !b || b === mediaPlaceholder(kind, name) || b === name || /^\((foto|vídeo|áudio|figurinha|documento)\)$/.test(b) ? '' : b;
}
