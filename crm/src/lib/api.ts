/** Ponte com o Electron. No navegador (modo de teste) usa localStorage e window.print. */
type Bridge = {
  isDesktop: boolean;
  dbLoad(): Promise<string | null>; dbSave(json: string): Promise<boolean>; dbPath(): Promise<string>; dbReveal(): Promise<void>;
  savePdf(html: string, filename: string): Promise<{ ok: boolean; path?: string; canceled?: boolean; error?: string }>;
  exportBackup(json: string, filename: string): Promise<{ ok: boolean; path?: string }>; importBackup(): Promise<string | null>;
  notify(title: string, body: string): Promise<boolean>; openExternal(url: string): Promise<void>;
  // atualização (electron-updater). Ausente em instaladores antigos.
  appVersion?(): Promise<string>;
  checkUpdate?(version: string): Promise<{ ok: boolean; version?: string | null; available?: boolean; error?: string }>;
  downloadUpdate?(): Promise<{ ok: boolean; error?: string }>;
  installUpdate?(): Promise<boolean>;
  onUpdateStatus?(cb: (s: DesktopUpdateStatus) => void): () => void;
};
export type DesktopUpdateStatus =
  | { state: 'checking' } | { state: 'available' | 'none' | 'downloaded'; version: string }
  | { state: 'downloading'; percent: number; transferred: number; total: number }
  | { state: 'error'; message: string };
const w = window as unknown as { crm?: Bridge };
const KEY = 'codelabs-crm-db-v1';

export const isDesktop = !!w.crm?.isDesktop;
/** Funções de atualização do app do Windows (null fora do Electron). */
export const desktopUpdater = w.crm?.checkUpdate ? (w.crm as Required<Bridge>) : null;

export const api = {
  async load(): Promise<string | null> { if (w.crm) return w.crm.dbLoad(); try { return localStorage.getItem(KEY); } catch { return null; } },
  async save(json: string) { if (w.crm) return w.crm.dbSave(json); try { localStorage.setItem(KEY, json); return true; } catch { return false; } },
  async path() { return w.crm ? w.crm.dbPath() : 'Armazenamento do navegador (modo de teste)'; },
  reveal() { return w.crm?.dbReveal(); },
  async savePdf(html: string, filename: string) {
    if (w.crm) return w.crm.savePdf(html, filename);
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(f);
    f.srcdoc = html;
    await new Promise((r) => { f.onload = () => r(null); });
    await (f.contentDocument as Document & { fonts?: { ready: Promise<unknown> } }).fonts?.ready;
    f.contentWindow?.print();
    setTimeout(() => f.remove(), 4000);
    return { ok: true };
  },
  async exportBackup(json: string, filename: string) {
    if (w.crm) return w.crm.exportBackup(json, filename);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' })); a.download = filename; a.click();
    return { ok: true };
  },
  async importBackup(): Promise<string | null> {
    if (w.crm) return w.crm.importBackup();
    return new Promise((res) => {
      const i = document.createElement('input'); i.type = 'file'; i.accept = '.json';
      i.onchange = async () => res(i.files?.[0] ? await i.files[0].text() : null); i.click();
    });
  },
  async notify(title: string, body: string) {
    if (w.crm) return w.crm.notify(title, body);
    try { if (Notification.permission === 'default') await Notification.requestPermission(); if (Notification.permission === 'granted') { new Notification(title, { body }); return true; } } catch { /* sem permissão */ }
    return false;
  },
  open(url: string) { if (w.crm) w.crm.openExternal(url); else window.open(url, '_blank', 'noopener'); },
};
