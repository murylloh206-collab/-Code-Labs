// WhatsApp por gateway não oficial: Evolution API (v2) ou Z-API. Lógica pura, testável no Node.
// Referências (conferidas em 11/2026):
//   Evolution v2: POST /message/sendText/{instance} (header apikey) · webhook "messages.upsert" / "messages.update"
//   Z-API: POST /instances/{id}/token/{token}/send-text (header Client-Token) · webhook "ReceivedCallback" / "MessageStatusCallback"
// Atenção: não é a API oficial da Meta. O número pode ser bloqueado se mandar muita mensagem para quem não conhece.

export type Provider = 'evolution' | 'zapi';
export type WaEvent =
  | { type: 'message'; id: string; phone: string; fromMe: boolean; text: string; name: string; at: string }
  | { type: 'status'; ids: string[]; status: 'entregue' | 'lida' };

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

/** Monta o pedido de envio de texto para o gateway escolhido. */
export function buildSend(p: Provider, env: (k: string) => string, phone: string, text: string): { url: string; init: RequestInit } {
  if (p === 'zapi') {
    return { url: `https://api.z-api.io/instances/${env('ZAPI_INSTANCE')}/token/${env('ZAPI_TOKEN')}/send-text`,
      init: { method: 'POST', headers: { 'Content-Type': 'application/json', 'Client-Token': env('ZAPI_CLIENT_TOKEN') }, body: JSON.stringify({ phone, message: text }) } };
  }
  return { url: `${env('EVO_URL').replace(/\/$/, '')}/message/sendText/${encodeURIComponent(env('EVO_INSTANCE'))}`,
    init: { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: env('EVO_API_KEY') }, body: JSON.stringify({ number: phone, text }) } };
}
/** Id da mensagem na resposta do gateway. */
export function sentId(p: Provider, j: any): string { return String((p === 'zapi' ? j?.messageId || j?.id : j?.key?.id) || ''); }

/** Pedido para conferir se o número está conectado. */
export function buildStatus(p: Provider, env: (k: string) => string): { url: string; init: RequestInit } {
  if (p === 'zapi') return { url: `https://api.z-api.io/instances/${env('ZAPI_INSTANCE')}/token/${env('ZAPI_TOKEN')}/status`, init: { headers: { 'Client-Token': env('ZAPI_CLIENT_TOKEN') } } };
  return { url: `${env('EVO_URL').replace(/\/$/, '')}/instance/connectionState/${encodeURIComponent(env('EVO_INSTANCE'))}`, init: { headers: { apikey: env('EVO_API_KEY') } } };
}
export function isConnected(p: Provider, j: any): boolean { return p === 'zapi' ? !!j?.connected : String(j?.instance?.state || j?.state || '') === 'open'; }
