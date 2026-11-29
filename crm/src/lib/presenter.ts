/** Abre a apresentação por cima de tudo (o CRM some atrás dela). */
import { useSyncExternalStore } from 'react';
import type { PublicPresentation } from '../present/Player';
import { errMsg, sb } from './supa';
import { toast } from './store';

let cur: PublicPresentation | null = null;
const subs = new Set<() => void>();
const set = (v: PublicPresentation | null) => { cur = v; subs.forEach((f) => f()); };
export const usePresenting = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => cur);
export const closePresentation = () => set(null);

/**
 * Chame direto no clique: a tela cheia só é liberada pelo navegador quando nasce de um toque/clique.
 * Se não der (tablet, navegador ou permissão), a apresentação abre no modo imersivo.
 */
export async function presentSaved(id: string, fullscreen = true) {
  if (fullscreen) { try { void document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => undefined); } catch { /* sem suporte */ } }
  const { data, error } = await sb().rpc('apresentacao_publica', { p_id: id });
  if (error) { toast(errMsg(error), 'erro'); if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined); return; }
  set(data as PublicPresentation);
}
/** Prévia local (antes de salvar a versão): passa pelo mesmo filtro de campos do banco. */
export function presentPreview(p: PublicPresentation) { set(p); }
