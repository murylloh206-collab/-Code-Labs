/**
 * Cliente de Integração com o Gateway WhatsApp (Evolution API v2.3.7 — /manager/)
 * Compatível com https://radar-whatsapp-gateway.onrender.com ou https://codelabs-whatsapp-gateway.onrender.com
 *
 * Permite ao CRM:
 * 1. Verificar status da conexão da instância (/instance/connectionState/{instance})
 * 2. Puxar lista de conversas/chats (/chat/findChats/{instance})
 * 3. Puxar mensagens recebidas/enviadas (/chat/findMessages/{instance})
 * 4. Puxar contatos salvos (/chat/findContacts/{instance})
 * 5. Enviar mensagem de texto (/message/sendText/{instance})
 */

export type GatewayConfig = {
  baseUrl: string; // ex.: 'https://radar-whatsapp-gateway.onrender.com'
  apiKey: string; // AUTHENTICATION_API_KEY cadastrada no Render
  instanceName: string; // Nome da instância criada no /manager/
};

export type EvolutionMessage = {
  id: string;
  remoteJid: string;
  pushName: string;
  fromMe: boolean;
  text: string;
  timestamp: number;
  formattedTime: string;
};

export type EvolutionChat = {
  id: string;
  remoteJid: string;
  name: string;
  unreadCount: number;
  updatedAt?: string;
};

const cleanUrl = (u: string) => u.trim().replace(/\/+$/, '').replace(/\/manager$/, '');

function extractMessageText(msg: any): string {
  const m = msg?.message || {};
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.buttonsResponseMessage?.selectedDisplayText ||
    m.listResponseMessage?.title ||
    '[Mídia / Áudio]'
  );
}

/** Testa se o Gateway da Evolution API está online e retorna versão e link do /manager/ */
export async function checkGatewayHealth(baseUrl: string) {
  const root = cleanUrl(baseUrl);
  const res = await fetch(`${root}/`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Gateway respondeu HTTP ${res.status}`);
  return (await res.json()) as {
    status: number;
    message: string;
    version: string;
    manager: string;
    whatsappWebVersion?: string;
  };
}

/** Verifica o estado da instância ('open' = conectado, 'close' = desconectado, 'connecting' = aguardando QR) */
export async function getInstanceState(cfg: GatewayConfig) {
  const root = cleanUrl(cfg.baseUrl);
  const res = await fetch(`${root}/instance/connectionState/${encodeURIComponent(cfg.instanceName)}`, {
    method: 'GET',
    headers: {
      apikey: cfg.apiKey.trim(),
      Accept: 'application/json',
    },
  });
  if (!res.ok) throw new Error(`Erro ao consultar instância (${res.status}). Confira o nome da instância e a API Key.`);
  const data = await res.json();
  return (data?.instance?.state || data?.state || 'unknown') as string;
}

/** Puxa as últimas mensagens do banco da Evolution API para exibir no CRM */
export async function fetchCrmMessages(cfg: GatewayConfig, limit = 20): Promise<EvolutionMessage[]> {
  const root = cleanUrl(cfg.baseUrl);
  const res = await fetch(`${root}/chat/findMessages/${encodeURIComponent(cfg.instanceName)}`, {
    method: 'POST',
    headers: {
      apikey: cfg.apiKey.trim(),
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      where: {},
      limit,
    }),
  });
  if (!res.ok) throw new Error(`Falha ao puxar mensagens (${res.status})`);
  const data = await res.json();
  const records: any[] = Array.isArray(data?.messages?.records)
    ? data.messages.records
    : Array.isArray(data?.records)
      ? data.records
      : Array.isArray(data)
        ? data
        : [];

  return records.map((r, idx) => {
    const ts = Number(r.messageTimestamp || r.timestamp || Math.floor(Date.now() / 1000));
    const date = new Date(ts * 1000);
    return {
      id: String(r.id || r.key?.id || `msg-${idx}`),
      remoteJid: String(r.key?.remoteJid || r.remoteJid || ''),
      pushName: String(r.pushName || r.key?.remoteJid?.split('@')[0] || 'Cliente WhatsApp'),
      fromMe: Boolean(r.key?.fromMe ?? r.fromMe),
      text: extractMessageText(r),
      timestamp: ts,
      formattedTime: date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
    };
  });
}

/** Puxa a lista de chats/oportunidades ativas da Evolution API para o CRM */
export async function fetchCrmChats(cfg: GatewayConfig): Promise<EvolutionChat[]> {
  const root = cleanUrl(cfg.baseUrl);
  const res = await fetch(`${root}/chat/findChats/${encodeURIComponent(cfg.instanceName)}`, {
    method: 'POST',
    headers: {
      apikey: cfg.apiKey.trim(),
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({}),
  });
  if (!res.ok) throw new Error(`Falha ao puxar chats (${res.status})`);
  const data = await res.json();
  const list: any[] = Array.isArray(data) ? data : Array.isArray(data?.chats) ? data.chats : [];
  return list.slice(0, 30).map((c, idx) => ({
    id: String(c.id || c.remoteJid || `chat-${idx}`),
    remoteJid: String(c.remoteJid || c.id || ''),
    name: String(c.name || c.pushName || String(c.remoteJid || '').split('@')[0] || 'Contato'),
    unreadCount: Number(c.unreadCount || 0),
    updatedAt: c.updatedAt,
  }));
}

/** Dispara uma mensagem de texto pelo Gateway WhatsApp a partir do CRM */
export async function sendWhatsAppText(cfg: GatewayConfig, number: string, text: string) {
  const root = cleanUrl(cfg.baseUrl);
  const cleanNumber = number.replace(/\D/g, '');
  const res = await fetch(`${root}/message/sendText/${encodeURIComponent(cfg.instanceName)}`, {
    method: 'POST',
    headers: {
      apikey: cfg.apiKey.trim(),
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      number: cleanNumber,
      text,
    }),
  });
  if (!res.ok) throw new Error(`Falha ao enviar mensagem (${res.status})`);
  return res.json();
}
