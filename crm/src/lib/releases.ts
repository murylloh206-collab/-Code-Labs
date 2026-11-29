/** Versões publicadas do app: tabela app_releases + bucket "releases" do Supabase. */
import { errMsg, getConn, sb } from './supa';
import { versionCode, type Platform } from './version';

export const BUCKET = 'releases';

export type Release = {
  id: string;
  platform: Platform;
  version: string;
  version_code: number;
  file_path: string; // caminho no bucket do arquivo principal (.apk ou .exe)
  size_bytes: number;
  notes: string;
  mandatory: boolean;
  published_by: string | null;
  created_at: string;
};

/** Pasta de cada versão no bucket: android/1.2.3/ ou windows/1.2.3/ */
export const releaseFolder = (platform: Platform, version: string) => `${platform}/${version}`;

const encPath = (path: string) => path.split('/').map(encodeURIComponent).join('/');

/** Endereço público (sem login) de um arquivo do bucket. */
export function publicUrl(path: string): string {
  const c = getConn();
  if (!c) throw new Error('O CRM ainda não foi conectado ao banco de dados.');
  return `${c.url}/storage/v1/object/public/${BUCKET}/${encPath(path)}`;
}

export async function listReleases(): Promise<Release[]> {
  const { data, error } = await sb().from('app_releases').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as Release[];
}

/** Versões da plataforma mais novas que a instalada, da mais nova para a mais antiga. */
export async function newerReleases(platform: Platform, installed: string): Promise<Release[]> {
  const code = versionCode(installed) ?? 0;
  const { data, error } = await sb().from('app_releases').select('*').eq('platform', platform).gt('version_code', code).order('version_code', { ascending: false });
  if (error) throw error;
  return (data || []) as Release[];
}

export async function latestRelease(platform: Platform): Promise<Release | null> {
  const { data, error } = await sb().from('app_releases').select('*').eq('platform', platform).order('version_code', { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return (data as Release) || null;
}

/**
 * Envia um arquivo para o bucket com a sessão de quem está logado (nunca com chave secreta).
 * Usa XMLHttpRequest porque o supabase-js não informa o progresso do envio.
 */
export async function uploadFile(path: string, file: Blob, onProgress: (sent: number) => void): Promise<void> {
  const c = getConn();
  if (!c) throw new Error('O CRM ainda não foi conectado ao banco de dados.');
  const { data } = await sb().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Sua sessão expirou. Entre de novo.');
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${c.url}/storage/v1/object/${BUCKET}/${encPath(path)}`);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('apikey', c.key);
    xhr.setRequestHeader('x-upsert', 'true');
    xhr.setRequestHeader('cache-control', 'max-age=300');
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) { onProgress(file.size); resolve(); return; }
      let msg = `O Storage respondeu com erro ${xhr.status}.`;
      try { const j = JSON.parse(xhr.responseText) as { message?: string; error?: string }; msg = j.message || j.error || msg; } catch { /* resposta sem JSON */ }
      if (/row-level security|unauthorized|403/i.test(msg) || xhr.status === 403) msg = 'Você não tem permissão para enviar arquivos de atualização.';
      else if (/maximum allowed size|too large|413/i.test(msg) || xhr.status === 413) msg = 'O arquivo passou do tamanho máximo aceito pelo Supabase. Veja "Limite de tamanho" no README.';
      reject(new Error(msg));
    };
    xhr.onerror = () => reject(new Error('A conexão caiu durante o envio. Tente de novo.'));
    xhr.send(file);
  });
}

async function removeFolder(folder: string) {
  const st = sb().storage.from(BUCKET);
  const { data, error } = await st.list(folder, { limit: 100 });
  if (error) throw error;
  const paths = (data || []).map((f) => `${folder}/${f.name}`);
  if (paths.length) { const r = await st.remove(paths); if (r.error) throw r.error; }
}

export type PublishFile = { name: string; file: File };
export type PublishInput = { platform: Platform; version: string; notes: string; mandatory: boolean; files: PublishFile[]; main: string };

/**
 * Publica uma versão: primeiro envia os arquivos, depois cria o registro
 * (assim ninguém recebe o aviso antes de o arquivo estar disponível).
 */
export async function publishRelease(input: PublishInput, onProgress: (sent: number) => void): Promise<Release> {
  const code = versionCode(input.version);
  if (code === null) throw new Error('Versão inválida. Use o formato 1.2.3.');
  // confere de novo no banco, antes de enviar: o envio sobrescreve arquivos com o mesmo nome
  const last = await latestRelease(input.platform);
  if (last && last.version_code >= code) throw new Error(`A versão precisa ser maior que a ${last.version}, a última publicada para ${input.platform === 'android' ? 'Android' : 'Windows'}.`);
  const folder = releaseFolder(input.platform, input.version);
  let base = 0;
  try {
    for (const f of input.files) {
      await uploadFile(`${folder}/${f.name}`, f.file, (n) => onProgress(base + n));
      base += f.file.size;
    }
    const main = input.files.find((f) => f.name === input.main)!;
    const { data, error } = await sb().from('app_releases').insert({
      platform: input.platform,
      version: input.version,
      version_code: code,
      file_path: `${folder}/${main.name}`,
      size_bytes: main.file.size,
      notes: input.notes.trim(),
      mandatory: input.mandatory,
    }).select('*').single();
    if (error) throw error;
    return data as Release;
  } catch (e) {
    await removeFolder(folder).catch(() => undefined);
    throw new Error(errMsg(e));
  }
}

/** Apaga o registro (os aparelhos param de ver a versão) e depois os arquivos. */
export async function deleteRelease(r: Release): Promise<void> {
  const { error } = await sb().from('app_releases').delete().eq('id', r.id);
  if (error) throw new Error(errMsg(error));
  await removeFolder(releaseFolder(r.platform, r.version));
}
