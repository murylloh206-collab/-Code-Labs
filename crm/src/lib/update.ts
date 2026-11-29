/**
 * Aviso de versão nova e atualização com um clique.
 *  - Procura ao abrir, a cada 30 minutos, quando chega uma versão pelo tempo real e quando o app volta para a frente.
 *  - Android: baixa o APK (Filesystem) e abre o instalador do sistema (FileOpener + FileProvider).
 *  - Windows: electron-updater baixa do bucket e instala ao reiniciar.
 */
import { useSyncExternalStore } from 'react';
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { FileOpener } from '@capawesome-team/capacitor-file-opener';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { desktopUpdater } from './api';
import { newerReleases, publicUrl, type Release } from './releases';
import { errMsg, sb } from './supa';
import { APP_VERSION, currentPlatform } from './version';

type ApkInstallPlugin = { canInstall(): Promise<{ allowed: boolean }>; openSettings(): Promise<void> };
const ApkInstall = registerPlugin<ApkInstallPlugin>('ApkInstall');

export type Phase = 'idle' | 'downloading' | 'permission' | 'installing' | 'ready' | 'error';
export type UpdateState = {
  latest: Release | null; // versão mais nova que a instalada (null = está em dia)
  pending: Release[]; // todas as versões mais novas, da mais nova para a mais antiga
  mandatory: boolean; // alguma das versões pendentes é obrigatória
  checking: boolean;
  lastCheck: string | null;
  checkError: string;
  phase: Phase;
  progress: number; // 0 a 100
  error: string;
  dismissed: string | null; // versão cujo aviso (não obrigatório) foi fechado nesta sessão
};

const LAST_KEY = 'codelabs-crm-ultima-verificacao';
const EVERY = 30 * 60 * 1000;

let st: UpdateState = {
  latest: null, pending: [], mandatory: false, checking: false,
  lastCheck: (() => { try { return localStorage.getItem(LAST_KEY); } catch { return null; } })(),
  checkError: '', phase: 'idle', progress: 0, error: '', dismissed: null,
};
const subs = new Set<() => void>();
const set = (p: Partial<UpdateState>) => { st = { ...st, ...p }; subs.forEach((f) => f()); };
export const getUpdate = () => st;
export function useUpdate(): UpdateState { return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => st); }

export const updatesSupported = currentPlatform !== null;

/** Compara a versão instalada com a última publicada para esta plataforma. */
export async function checkForUpdate(): Promise<UpdateState> {
  if (!currentPlatform || st.checking) return st;
  set({ checking: true, checkError: '' });
  try {
    const pending = await newerReleases(currentPlatform, APP_VERSION);
    const latest = pending[0] || null;
    const now = new Date().toISOString();
    try { localStorage.setItem(LAST_KEY, now); } catch { /* sem armazenamento */ }
    // se a versão nova mudou, recomeça o fluxo de download
    const changed = latest?.id !== st.latest?.id;
    set({
      latest, pending, mandatory: pending.some((r) => r.mandatory), lastCheck: now, checking: false,
      ...(changed && st.phase !== 'installing' ? { phase: 'idle' as Phase, progress: 0, error: '' } : {}),
    });
  } catch (e) {
    set({ checking: false, checkError: errMsg(e) });
  }
  return st;
}

export function dismissUpdate() { if (st.latest && !st.mandatory) set({ dismissed: st.latest.version }); }

/* ---------------------------- Android ---------------------------- */
let apkPath: string | null = null;
let apkVersion: string | null = null;

async function androidDownload(r: Release) {
  set({ phase: 'downloading', progress: 0, error: '' });
  const name = `updates/CodeLabs-CRM-${r.version}.apk`;
  await Filesystem.rmdir({ path: 'updates', directory: Directory.Cache, recursive: true }).catch(() => undefined);
  let h: PluginListenerHandle | null = null;
  try {
    h = await Filesystem.addListener('progress', (p) => {
      const total = p.contentLength || r.size_bytes;
      if (total) set({ progress: Math.min(99, Math.round((p.bytes / total) * 100)) });
    });
    const res = await Filesystem.downloadFile({ url: publicUrl(r.file_path), path: name, directory: Directory.Cache, progress: true, recursive: true });
    if (res.path) apkPath = res.path;
    else apkPath = (await Filesystem.getUri({ path: name, directory: Directory.Cache })).uri;
    apkVersion = r.version;
    set({ progress: 100 });
  } finally { await h?.remove(); }
}

async function androidInstall() {
  const { allowed } = await ApkInstall.canInstall();
  if (!allowed) { set({ phase: 'permission' }); return; }
  set({ phase: 'installing' });
  await FileOpener.openFile({ path: apkPath!, mimeType: 'application/vnd.android.package-archive' });
}

/** Abre a tela do Android para liberar "Instalar apps desconhecidos" para o CRM. */
export async function openInstallPermission() {
  try { await ApkInstall.openSettings(); } catch (e) { set({ error: errMsg(e) }); }
}

/* ---------------------------- Windows ---------------------------- */
let offDesktop: (() => void) | null = null;
function listenDesktop() {
  if (!desktopUpdater || offDesktop) return;
  offDesktop = desktopUpdater.onUpdateStatus((s) => {
    if (s.state === 'downloading') set({ phase: 'downloading', progress: Math.round(s.percent) });
    else if (s.state === 'downloaded') set({ phase: 'ready', progress: 100 });
    else if (s.state === 'error' && st.phase === 'downloading') set({ phase: 'error', error: s.message });
  });
}

async function desktopDownload(r: Release) {
  if (!desktopUpdater) throw new Error('Este instalador é antigo e não se atualiza sozinho. Baixe o instalador novo uma vez.');
  listenDesktop();
  set({ phase: 'downloading', progress: 0, error: '' });
  const chk = await desktopUpdater.checkUpdate(r.version);
  if (!chk.ok) throw new Error(chk.error || 'Não consegui procurar a atualização.');
  if (!chk.available) throw new Error(`O instalador da versão ${r.version} não foi encontrado no servidor.`);
  const dl = await desktopUpdater.downloadUpdate();
  if (!dl.ok) throw new Error(dl.error || 'O download falhou.');
  set({ phase: 'ready', progress: 100 });
}

/* ------------------------------ ação ------------------------------ */
/** "Atualizar agora": baixa e instala (Android) ou baixa e deixa pronto para reiniciar (Windows). */
export async function startUpdate() {
  const r = st.latest;
  if (!r || st.phase === 'downloading') return;
  try {
    if (currentPlatform === 'android') {
      if (!apkPath || apkVersion !== r.version) await androidDownload(r);
      await androidInstall();
    } else if (currentPlatform === 'windows') {
      if (st.phase === 'ready') { await desktopUpdater?.installUpdate(); return; }
      await desktopDownload(r);
    }
  } catch (e) {
    set({ phase: 'error', error: errMsg(e) });
  }
}

/** Windows: fecha o CRM, instala e abre de novo. */
export async function restartAndInstall() { set({ phase: 'installing' }); await desktopUpdater?.installUpdate(); }

/* ------------------------- vigia (após o login) ------------------------- */
/** Começa a vigiar novas versões. Devolve a função que para. */
export function watchUpdates(): () => void {
  if (!currentPlatform) return () => undefined;
  void checkForUpdate();
  const timer = window.setInterval(() => { void checkForUpdate(); }, EVERY);
  let channel: RealtimeChannel | null = null;
  try {
    channel = sb().channel('crm-releases-' + Math.random().toString(36).slice(2))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'app_releases' }, () => { void checkForUpdate(); })
      .subscribe();
  } catch { /* sem tempo real: fica o intervalo */ }

  let resume: PluginListenerHandle | null = null;
  const onVisible = () => { if (document.visibilityState === 'visible') onForeground(); };
  if (currentPlatform === 'android') {
    void CapApp.addListener('resume', onForeground).then((h) => { resume = h; });
  } else {
    document.addEventListener('visibilitychange', onVisible);
    listenDesktop();
  }
  return () => {
    window.clearInterval(timer);
    if (channel) void sb().removeChannel(channel);
    void resume?.remove();
    document.removeEventListener('visibilitychange', onVisible);
  };
}

/** Voltou para o app: se estava liberando a permissão, segue para a instalação. */
function onForeground() {
  if (currentPlatform === 'android' && st.phase === 'permission' && apkPath) {
    void ApkInstall.canInstall().then(({ allowed }) => { if (allowed) void androidInstall().catch((e) => set({ phase: 'error', error: errMsg(e) })); });
    return;
  }
  // instalador do Android fechado sem instalar: volta a mostrar o botão
  if (st.phase === 'installing' && currentPlatform === 'android') set({ phase: 'idle' });
  const last = st.lastCheck ? new Date(st.lastCheck).getTime() : 0;
  if (Date.now() - last > 5 * 60 * 1000) void checkForUpdate();
}
