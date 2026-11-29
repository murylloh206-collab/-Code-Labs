// Lógica pura da integração com o Instagram (API do Instagram com login do Instagram).
// Sem dependências: roda no Deno (Edge Functions) e no Node 18+ (testes).
// Referências (conferidas em 11/2026):
//   https://developers.facebook.com/docs/instagram-platform/webhooks
//   https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api

const enc = new TextEncoder();

function hex(buf: ArrayBuffer) { return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join(''); }
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** Confere o cabeçalho X-Hub-Signature-256 ("sha256=<hex>") contra o corpo cru, com a chave secreta do app. */
export async function verifySignature(rawBody: string, header: string | null, appSecret: string): Promise<boolean> {
  if (!header || !appSecret || !header.startsWith('sha256=')) return false;
  const key = await crypto.subtle.importKey('raw', enc.encode(appSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(rawBody));
  return safeEqual(hex(sig), header.slice(7).toLowerCase());
}

/** Verificação do endereço do webhook (GET do painel da Meta). Devolve o challenge ou null. */
export function verifyChallenge(params: URLSearchParams, verifyToken: string): string | null {
  if (!verifyToken) return null;
  return params.get('hub.mode') === 'subscribe' && params.get('hub.verify_token') === verifyToken ? params.get('hub.challenge') : null;
}

export type IgEvent =
  | { type: 'message'; mid: string; from: string; to: string; text: string; at: string; echo: boolean; attachments: number }
  | { type: 'deleted'; mid: string; from: string }
  | { type: 'read'; mid: string; from: string; at: string };

/** Transforma o corpo do webhook em eventos simples. Ignora o que não for de mensagem. */
export function parseEvents(body: unknown): IgEvent[] {
  const out: IgEvent[] = [];
  const b = body as { object?: string; entry?: { messaging?: Record<string, any>[] }[] };
  if (!b || b.object !== 'instagram' || !Array.isArray(b.entry)) return out;
  for (const e of b.entry) {
    for (const m of e.messaging || []) {
      const from = String(m.sender?.id || ''), to = String(m.recipient?.id || '');
      const at = new Date(typeof m.timestamp === 'number' ? m.timestamp : Date.now()).toISOString();
      if (m.message?.mid) {
        if (m.message.is_deleted) { out.push({ type: 'deleted', mid: String(m.message.mid), from }); continue; }
        if (m.message.is_unsupported) continue;
        out.push({ type: 'message', mid: String(m.message.mid), from, to, text: String(m.message.text || ''), at, echo: !!m.message.is_echo, attachments: Array.isArray(m.message.attachments) ? m.message.attachments.length : 0 });
      } else if (m.read?.mid) {
        out.push({ type: 'read', mid: String(m.read.mid), from, at });
      }
    }
  }
  return out;
}

/** Janela de resposta: a Meta só deixa responder até 24 h depois da última mensagem do cliente. */
export const WINDOW_MS = 24 * 3600 * 1000;
export function insideWindow(lastInboundIso: string | null, now = Date.now()) {
  return !!lastInboundIso && now - new Date(lastInboundIso).getTime() < WINDOW_MS;
}

/** Erros da Graph API em português, para quem usa o CRM. O detalhe técnico fica no log. */
export function errorPt(err: { code?: number; error_subcode?: number; message?: string } | undefined, httpStatus: number): string {
  const c = err?.code, sub = err?.error_subcode;
  if (c === 190) return 'A conexão com o Instagram expirou. Gere um novo token e atualize nas configurações do servidor.';
  if (c === 10 || sub === 2534022) return 'Fora da janela de 24 horas: o Instagram só permite responder até 24 h depois da última mensagem do cliente.';
  if (c === 551 || sub === 1545041) return 'Esta pessoa não está disponível para receber mensagens agora.';
  if (c === 4 || c === 17 || c === 32 || c === 613) return 'Muitas mensagens em pouco tempo. Espere alguns minutos e tente de novo.';
  if (c === 200 || c === 3) return 'O app não tem permissão para enviar mensagens por esta conta. Confira as permissões no painel da Meta.';
  if (c === 100) return 'O Instagram recusou a mensagem (destinatário ou conteúdo inválido).';
  if (httpStatus >= 500) return 'O Instagram está instável agora. Tente de novo em instantes.';
  return 'O Instagram não aceitou a mensagem. Tente de novo; se repetir, confira a conexão.';
}
