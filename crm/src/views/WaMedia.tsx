/**
 * Arquivos do WhatsApp no CRM: mostrar foto, áudio, vídeo e documento (PDF etc.) e preparar o que a equipe anexa.
 * Os arquivos ficam no bucket privado "wa-media"; a tela abre por link assinado e temporário.
 */
import React, { useEffect, useState } from 'react';
import { Ico } from '../icons';
import { sb } from '../lib/supa';
import { MEDIA_MAX, mediaCaption, mediaKind, mediaPlaceholder, safeName } from '../../supabase/functions/_shared/whatsapp';

export type MediaMsg = { id: string; body: string; media_type?: string; media_path?: string; media_mime?: string; media_name?: string; media_size?: number; media_id?: string; media_error?: string; direction: 'in' | 'out' };

const BUCKET = 'wa-media';
const TTL = 3600;
const cache = new Map<string, { url: string; at: number }>();
const inflight = new Map<string, Promise<string>>();

/** Link temporário do arquivo (reaproveitado por ~50 min). `baixar` força o download com o nome do arquivo. */
export async function urlDe(path: string, baixar?: string): Promise<string> {
  const k = path + '|' + (baixar || '');
  const c = cache.get(k);
  if (c && Date.now() - c.at < (TTL - 600) * 1000) return c.url;
  let p = inflight.get(k);
  if (!p) {
    p = sb().storage.from(BUCKET).createSignedUrl(path, TTL, baixar ? { download: baixar } : undefined).then(({ data, error }) => {
      if (error || !data?.signedUrl) throw error || new Error('sem link');
      cache.set(k, { url: data.signedUrl, at: Date.now() });
      return data.signedUrl;
    }).finally(() => inflight.delete(k));
    inflight.set(k, p);
  }
  return p;
}
function useUrl(path: string | undefined) {
  const [url, setUrl] = useState<string | null>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    let vivo = true; setUrl(null); setErro(false);
    if (path) urlDe(path).then((u) => { if (vivo) setUrl(u); }).catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [path]);
  return { url, erro };
}

export const tamanho = (n: number) => !n ? '' : n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1).replace('.', ',')} MB`;
const extDe = (m: MediaMsg) => (m.media_name?.split('.').pop() || m.media_mime?.split('/').pop() || '').toUpperCase().slice(0, 4);

/** Texto da legenda (some quando é só o texto padrão "(foto)" etc.). */
export const legenda = (m: MediaMsg) => m.media_type ? mediaCaption(m.body, m.media_type, m.media_name || '') : m.body;

export function Midia({ m, onRetry }: { m: MediaMsg; onRetry?: () => void }) {
  const { url, erro } = useUrl(m.media_path);
  const [zoom, setZoom] = useState(false);
  useEffect(() => {
    if (!zoom) return;
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') setZoom(false); };
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f);
  }, [zoom]);
  const t = m.media_type || '';
  if (!m.media_path) {
    return (
      <div className="wa-md wa-md-off">
        <Ico n={t === 'image' || t === 'sticker' ? 'image' : 'file'} s={22} />
        <span>{m.media_error || 'Arquivo indisponível.'}</span>
        {m.media_id && onRetry && m.direction === 'in' && <button className="btn sm" onClick={onRetry}><Ico n="refresh" s={12} /> Tentar baixar</button>}
      </div>);
  }
  if (erro) return <div className="wa-md wa-md-off"><Ico n="file" s={22} /><span>Não consegui abrir o arquivo.</span></div>;
  if (!url) return <div className={'wa-md wa-md-load' + (t === 'audio' ? ' au' : '')} aria-busy="true">Carregando…</div>;
  if (t === 'image' || t === 'sticker') {
    return (<>
      <button className={'wa-md-img' + (t === 'sticker' ? ' st' : '')} onClick={() => setZoom(true)} aria-label="Ampliar foto"><img src={url} alt={m.media_name || 'Foto'} loading="lazy" /></button>
      {zoom && <div className="wa-zoom" role="dialog" aria-label="Foto ampliada" onClick={() => setZoom(false)}>
        <img src={url} alt={m.media_name || 'Foto'} />
        <div className="wa-zoom-b" onClick={(e) => e.stopPropagation()}>
          <a className="btn sm" href={url} download={m.media_name || 'foto'} target="_blank" rel="noreferrer"><Ico n="download" s={14} /> Baixar</a>
          <button className="btn sm" onClick={() => setZoom(false)}><Ico n="x" s={14} /> Fechar</button>
        </div>
      </div>}
    </>);
  }
  if (t === 'video') return <video className="wa-md-vid" src={url} controls preload="metadata" playsInline />;
  if (t === 'audio') return <div className="wa-md-aud"><audio src={url} controls preload="metadata" /><a href={url} download className="wa-md-dl" title="Baixar áudio" aria-label="Baixar áudio"><Ico n="download" s={14} /></a></div>;
  return (
    <a className="wa-md-doc" href={url} target="_blank" rel="noreferrer" title="Abrir em outra aba">
      <span className="wa-md-ic"><Ico n="file" s={22} /><b>{extDe(m)}</b></span>
      <span className="wa-md-n"><b>{m.media_name || 'Documento'}</b><small>{[extDe(m), tamanho(m.media_size || 0)].filter(Boolean).join(' · ')}</small></span>
      <button className="ib" aria-label="Baixar" title="Baixar" onClick={(e) => { e.preventDefault(); e.stopPropagation(); void urlDe(m.media_path!, m.media_name || 'documento').then((u) => { const a = document.createElement('a'); a.href = u; a.download = m.media_name || 'documento'; a.click(); }); }}><Ico n="download" s={16} /></button>
    </a>);
}

/* ---------------- anexar ---------------- */
export type Anexo = { blob: Blob; mime: string; name: string; kind: 'image' | 'audio' | 'video' | 'document'; preview?: string };

/** Foto fora do padrão (WebP, GIF, BMP…) ou grande demais vira JPG; o WhatsApp só aceita JPG e PNG de até 5 MB. */
async function paraJpg(file: Blob, nome: string, maxLado = 2048): Promise<{ blob: Blob; name: string } | null> {
  try {
    const bmp = await createImageBitmap(file);
    const f = Math.min(1, maxLado / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * f); c.height = Math.round(bmp.height * f);
    const g = c.getContext('2d'); if (!g) return null;
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.86));
    return blob ? { blob, name: nome.replace(/\.[^.]+$/, '') + '.jpg' } : null;
  } catch { return null; }
}

/** Confere o formato e o tamanho e deixa o arquivo pronto. Devolve o erro em português se não puder enviar. */
export async function prepararAnexo(file: File): Promise<{ ok: true; a: Anexo } | { ok: false; error: string }> {
  let mime = (file.type || '').toLowerCase(); let blob: Blob = file; let name = file.name || 'arquivo';
  if (!mime) { const e = name.split('.').pop()?.toLowerCase(); mime = ({ pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', mp4: 'video/mp4', mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', txt: 'text/plain' } as Record<string, string>)[e || ''] || ''; }
  if (mime.startsWith('image/') && (!mediaKind(mime) || file.size > MEDIA_MAX.image)) {
    const j = await paraJpg(file, name);
    if (!j) return { ok: false, error: 'Não consegui converter esta imagem. Use JPG ou PNG.' };
    blob = j.blob; name = j.name; mime = 'image/jpeg';
  }
  if (mime === 'audio/webm' || mime === 'video/webm' || mime === 'video/quicktime') return { ok: false, error: 'O WhatsApp não aceita este formato. Para vídeo use MP4; para áudio, MP3, M4A, AAC ou OGG.' };
  const kind = mediaKind(mime);
  if (!kind) return { ok: false, error: 'O WhatsApp não aceita este tipo de arquivo. Aceita JPG, PNG, MP4, PDF, DOC, XLS, PPT, TXT e áudio (MP3, M4A, AAC, AMR, OGG).' };
  if (blob.size > MEDIA_MAX[kind]) return { ok: false, error: `Arquivo grande demais: ${tamanho(blob.size)}. O limite é ${Math.round(MEDIA_MAX[kind] / 1048576)} MB para ${kind === 'image' ? 'foto' : kind === 'video' ? 'vídeo' : kind === 'audio' ? 'áudio' : 'documento'}.` };
  return { ok: true, a: { blob, mime, name, kind, preview: kind === 'image' ? URL.createObjectURL(blob) : undefined } };
}

/** Sobe o arquivo para o bucket (pasta out/) e devolve os campos da mensagem. */
export async function subirAnexo(a: Anexo, caption: string): Promise<Record<string, unknown>> {
  const path = `out/${crypto.randomUUID()}/${safeName(a.name)}`;
  const { error } = await sb().storage.from(BUCKET).upload(path, a.blob, { contentType: a.mime, upsert: false });
  if (error) throw new Error(/bucket/i.test(error.message) ? 'O bucket wa-media não existe. Rode o supabase-v6-midia.sql no Supabase.' : error.message);
  return { body: caption || mediaPlaceholder(a.kind, a.name), media_type: a.kind, media_path: path, media_mime: a.mime, media_name: a.name, media_size: a.blob.size };
}
