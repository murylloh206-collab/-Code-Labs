/** Versão do app e plataforma em que ele está rodando. */
import { Capacitor } from '@capacitor/core';
import { isDesktop } from './api';

/** Versão do package.json (injetada no build pelo vite.config.ts). */
export const APP_VERSION: string = __APP_VERSION__;

export type Platform = 'android' | 'windows';
export const PLATFORM_LABEL: Record<Platform, string> = { android: 'Android (tablet)', windows: 'Windows (PC)' };

/** Onde este app está instalado. null = navegador (modo de teste), que não se atualiza sozinho. */
export const currentPlatform: Platform | null = Capacitor.getPlatform() === 'android' ? 'android' : isDesktop ? 'windows' : null;

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

/** major*10000 + minor*100 + patch, igual ao versionCode do Android. null se a versão for inválida. */
export function versionCode(v: string): number | null {
  const m = SEMVER.exec((v || '').trim());
  if (!m) return null;
  const [a, b, c] = m.slice(1).map(Number);
  if (b > 99 || c > 99) return null;
  return a * 10000 + b * 100 + c;
}

export const isValidVersion = (v: string) => versionCode(v) !== null;

/** Próxima versão "patch" (1.2.3 -> 1.2.4). */
export function nextPatch(v: string): string {
  const m = SEMVER.exec((v || '').trim());
  if (!m) return '';
  return `${m[1]}.${m[2]}.${Number(m[3]) + 1}`;
}

export function fmtBytes(n: number): string {
  if (!n) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toLocaleString('pt-BR', { maximumFractionDigits: i ? 1 : 0 })} ${u[i]}`;
}
