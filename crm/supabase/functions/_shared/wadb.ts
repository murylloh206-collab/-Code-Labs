// Gravação dos contatos e mensagens do WhatsApp (webhook e sincronização usam o mesmo caminho).
// Recebe o cliente do Supabase com a service role.
// Virar lead é feito no banco (lead_from_identity): uma vez só por contato e por número, e respeita
// quem a equipe removeu dos leads.
import { classifyChat, INTERESSADO, type CMsg } from './classify.ts';
import { normTxt } from './temperature.ts';
import { downloadMetaMedia, extFor, phoneVariants, safeName, type WaMedia } from './whatsapp.ts';

// deno-lint-ignore no-explicit-any
type SB = any;
export type Ident = { id: string; lead_id: string | null; display_name: string; picture_url?: string; picture_at?: string | null; category_manual?: boolean };
type Env = (k: string) => string;

/** Foto do perfil pela Evolution API (melhor esforço: sem foto, o CRM mostra as iniciais). */
async function fetchPicture(env: Env, phone: string): Promise<string> {
  if ((env('WA_PROVIDER') || 'evolution') !== 'evolution' || !env('EVO_URL') || !env('EVO_API_KEY') || !env('EVO_INSTANCE')) return '';
  try {
    const r = await fetch(`${env('EVO_URL').replace(/\/$/, '')}/chat/fetchProfilePictureUrl/${encodeURIComponent(env('EVO_INSTANCE'))}`, {
      method: 'POST', headers: { apikey: env('EVO_API_KEY'), 'Content-Type': 'application/json' }, body: JSON.stringify({ number: phone }),
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) return '';
    const j = await r.json().catch(() => ({}));
    return String(j?.profilePictureUrl || j?.picture || '');
  } catch { return ''; }
}

/** Acha ou cria o contato do número e liga a um lead que já tenha o mesmo número (com ou sem o 9). */
export async function ensureIdentity(sb: SB, phone: string, name: string, picture = '', env?: Env): Promise<Ident | null> {
  const sel = 'id,lead_id,display_name,picture_url,picture_at,category_manual';
  // o mesmo número em outro formato (com ou sem o 9) reaproveita o contato que já existe
  const { data: achados } = await sb.from('channel_identities').select(sel + ',external_id').eq('channel', 'whatsapp').in('external_id', phoneVariants(phone)).order('created_at', { ascending: true });
  let ident = ((achados || []) as (Ident & { external_id: string })[]).sort((a, b) => (a.external_id === phone ? -1 : 0) - (b.external_id === phone ? -1 : 0))[0] || null;
  if (!ident) {
    await sb.from('channel_identities').upsert({ channel: 'whatsapp', external_id: phone, display_name: name || '', picture_url: picture || '' }, { onConflict: 'channel,external_id', ignoreDuplicates: true });
    ident = (await sb.from('channel_identities').select(sel).eq('channel', 'whatsapp').eq('external_id', phone).maybeSingle()).data;
  }
  if (!ident) return null;
  const patch: Record<string, unknown> = {};
  // o nome do perfil só preenche o que está vazio (nunca troca o que já existe)
  if (name && !ident.display_name) patch.display_name = name;
  if (picture && picture !== ident.picture_url) { patch.picture_url = picture; patch.picture_at = new Date().toISOString(); }
  // sem foto: tenta buscar no máximo 1 vez a cada 3 dias
  if (!picture && env && !ident.picture_url && (!ident.picture_at || Date.now() - new Date(ident.picture_at).getTime() > 3 * 86400000)) {
    const url = await fetchPicture(env, phone);
    patch.picture_at = new Date().toISOString();
    if (url) patch.picture_url = url;
  }
  if (Object.keys(patch).length) await sb.from('channel_identities').update(patch).eq('id', ident.id);
  if (!ident.lead_id) {
    const { data: lid } = await sb.rpc('lead_from_identity', { p_identity: ident.id, p_modo: 'ligar' });
    if (lid) ident.lead_id = lid as string;
  }
  return ident as Ident;
}

/** Cria o lead a partir do contato (ou liga ao que já existe) e leva as mensagens junto. */
export async function promote(sb: SB, identId: string): Promise<string | null> {
  const { data, error } = await sb.rpc('lead_from_identity', { p_identity: identId, p_modo: 'auto' });
  if (error) { console.error('lead_from_identity:', error.message); return null; }
  return (data as string | null) || null;
}

/** Mensagem que saiu do celular é automática? (texto cadastrado em Ajustes ou resposta instantânea) */
export function isAutoReply(text: string, autos: string[], secsAfterIncoming: number | null): boolean {
  const t = normTxt(text).replace(/\s+/g, ' ').trim();
  if (!t) return false;
  if (autos.some((a) => { const k = normTxt(a).replace(/\s+/g, ' ').trim(); return k.length >= 8 && (t === k || t.startsWith(k.slice(0, 60))); })) return true;
  // saudação/ausência do WhatsApp Business sai em 1–3 s; ninguém digita uma resposta tão rápido
  return secsAfterIncoming !== null && secsAfterIncoming >= 0 && secsAfterIncoming <= 6;
}
export async function autoTexts(sb: SB): Promise<string[]> {
  const { data } = await sb.from('app_settings').select('data').eq('key', 'whatsapp_automaticas').maybeSingle();
  const v = (data?.data as { textos?: unknown })?.textos;
  return Array.isArray(v) ? v.map(String).filter(Boolean) : [];
}

/** Reclassifica a conversa (se ninguém escolheu o tipo à mão) e vira lead quando o contato está interessado. */
export async function reclassify(sb: SB, identId: string, opts: { autoLead?: boolean; recentDays?: number } = {}) {
  const { data: ci } = await sb.from('channel_identities').select('id,lead_id,category,category_manual').eq('id', identId).maybeSingle();
  if (!ci) return;
  const { data: ms } = await sb.from('messages').select('direction,body,created_at,is_auto').eq('identity_id', identId).order('created_at', { ascending: false }).limit(40);
  let fechado = false;
  if (ci.lead_id) fechado = (await sb.from('leads').select('crm').eq('id', ci.lead_id).maybeSingle()).data?.crm?.estagio === 'fechado';
  const c = classifyChat((ms || []) as CMsg[], { leadFechado: fechado });
  const patch: Record<string, unknown> = { interest: c.interesse, reason: c.motivo, classified_at: new Date().toISOString() };
  if (!ci.category_manual) patch.category = c.categoria;
  await sb.from('channel_identities').update(patch).eq('id', identId);
  const cat = ci.category_manual ? ci.category : c.categoria;
  // no histórico importado só vira lead quem falou com a empresa nos últimos dias (padrão: sempre, para mensagens novas)
  const lastIn = ((ms || []) as CMsg[]).find((m) => m.direction === 'in' && !m.is_auto);
  const recente = !opts.recentDays || (lastIn && Date.now() - new Date(lastIn.created_at).getTime() <= opts.recentDays * 86400000);
  if (opts.autoLead !== false && recente && !ci.lead_id && INTERESSADO.includes(cat) && !c.recusou) await promote(sb, identId);
}

/** Baixa o arquivo da Meta e guarda no bucket privado wa-media. Devolve os campos de mídia da mensagem (com o erro, se falhar). */
export async function storeMedia(sb: SB, env: Env, identId: string, msgId: string, media: WaMedia): Promise<Record<string, unknown>> {
  const base = { media_type: media.kind, media_id: media.id, media_mime: media.mime.split(';')[0].trim(), media_name: media.name };
  const r = await downloadMetaMedia(env, media.id);
  if (!r.ok) return { ...base, media_error: r.error };
  const mime = (r.mime || media.mime).split(';')[0].trim();
  const path = `in/${identId}/${safeName(msgId, 'msg')}.${extFor(mime)}`;
  const up = await sb.storage.from('wa-media').upload(path, r.bytes, { contentType: mime || 'application/octet-stream', upsert: true });
  if (up.error) { console.error('storeMedia:', up.error.message); return { ...base, media_mime: mime, media_error: 'Não consegui guardar o arquivo no CRM. O bucket wa-media existe? (rode o supabase-v6-midia.sql)' }; }
  return { ...base, media_mime: mime, media_path: path, media_size: r.bytes.length, media_error: '' };
}
