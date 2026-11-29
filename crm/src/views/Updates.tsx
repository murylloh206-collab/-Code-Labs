import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Empty, Field } from '../components';
import { CLoader, Ico } from '../icons';
import { toast } from '../lib/store';
import { useAuth } from '../lib/auth';
import { deleteRelease, listReleases, publishRelease, type PublishFile, type Release } from '../lib/releases';
import { errMsg } from '../lib/supa';
import { APP_VERSION, PLATFORM_LABEL, fmtBytes, isValidVersion, nextPatch, versionCode, type Platform } from '../lib/version';
import { dateBR } from '../lib/util';

type Target = Platform | 'both';
const SEMVER_IN_NAME = /(\d+\.\d+\.\d+)/;

/** Confere os arquivos de cada plataforma e devolve o erro (ou null). */
function checkFiles(p: Platform, files: File[], version: string): { err: string | null; list: PublishFile[]; main: string } {
  if (p === 'android') {
    const apks = files.filter((f) => /\.apk$/i.test(f.name));
    if (apks.length !== 1 || files.length !== 1) return { err: 'Android: escolha um único arquivo .apk.', list: [], main: '' };
    const inName = SEMVER_IN_NAME.exec(apks[0].name)?.[1];
    if (inName && inName !== version) return { err: `Android: o arquivo é da versão ${inName}, mas a versão digitada é ${version}.`, list: [], main: '' };
    const name = `CodeLabs-CRM-${version}.apk`;
    return { err: null, list: [{ name, file: apks[0] }], main: name };
  }
  const exe = files.filter((f) => /\.exe$/i.test(f.name));
  const yml = files.filter((f) => /^latest\.yml$/i.test(f.name));
  const map = files.filter((f) => /\.exe\.blockmap$/i.test(f.name));
  if (exe.length !== 1 || yml.length !== 1 || map.length !== 1 || files.length !== 3) {
    return { err: 'Windows: escolha os 3 arquivos da pasta release/: o .exe, o latest.yml e o .exe.blockmap.', list: [], main: '' };
  }
  if (map[0].name !== `${exe[0].name}.blockmap`) return { err: 'Windows: o .blockmap não é do mesmo .exe.', list: [], main: '' };
  const inName = SEMVER_IN_NAME.exec(exe[0].name)?.[1];
  if (inName !== version) return { err: `Windows: o instalador é da versão ${inName || '?'}, mas a versão digitada é ${version}.`, list: [], main: '' };
  return { err: null, list: [{ name: exe[0].name, file: exe[0] }, { name: map[0].name, file: map[0] }, { name: 'latest.yml', file: yml[0] }], main: exe[0].name };
}

/** O latest.yml precisa ser da mesma versão e apontar para o mesmo .exe. */
async function checkLatestYml(f: PublishFile[], version: string): Promise<string | null> {
  const yml = f.find((x) => x.name === 'latest.yml');
  const exe = f.find((x) => /\.exe$/i.test(x.name));
  if (!yml || !exe) return null;
  const txt = await yml.file.text();
  const v = /^version:\s*['"]?([^'"\s]+)/m.exec(txt)?.[1];
  if (v !== version) return `Windows: o latest.yml é da versão ${v || '?'}, mas a versão digitada é ${version}.`;
  if (!txt.includes(exe.name)) return 'Windows: o latest.yml não aponta para o .exe escolhido.';
  return null;
}

export default function Updates() {
  const { profile: me } = useAuth();
  const [list, setList] = useState<Release[] | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const load = useCallback(async () => {
    try { setList(await listReleases()); setLoadErr(''); } catch (e) { setLoadErr(errMsg(e)); setList([]); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (!me || me.role !== 'owner') return <Empty icon="lock" title="Só o admin geral" text="Esta tela é exclusiva do admin geral." />;

  return (
    <>
      <div className="ph">
        <div><h1>Atualizações</h1><p>Publique uma versão nova do CRM. O tablet e o PC avisam na hora e atualizam com um clique.</p></div>
        <div className="acts"><span className="chip">Este aparelho: {APP_VERSION}</span></div>
      </div>
      <div className="cols" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.25fr)', alignItems: 'start' }}>
        <PublishForm releases={list || []} onDone={load} />
        <History list={list} err={loadErr} onChange={load} />
      </div>
    </>
  );
}

function PublishForm({ releases, onDone }: { releases: Release[]; onDone: () => Promise<void> }) {
  const lastOf = useCallback((p: Platform) => releases.filter((r) => r.platform === p).sort((a, b) => b.version_code - a.version_code)[0] || null, [releases]);
  const [target, setTarget] = useState<Target>('android');
  const [version, setVersion] = useState('');
  const [notes, setNotes] = useState('');
  const [mandatory, setMandatory] = useState(false);
  const [apk, setApk] = useState<File[]>([]);
  const [win, setWin] = useState<File[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState<{ sent: number; total: number; step: string } | null>(null);
  const [inputKey, setInputKey] = useState(0);

  const platforms: Platform[] = target === 'both' ? ['android', 'windows'] : [target];
  // sugestão: a versão deste build, ou a próxima depois da última publicada
  const suggestion = useMemo(() => {
    const platforms: Platform[] = target === 'both' ? ['android', 'windows'] : [target];
    const top = Math.max(0, ...platforms.map((p) => lastOf(p)?.version_code || 0));
    const mine = versionCode(APP_VERSION) || 0;
    if (mine > top) return APP_VERSION;
    const r = platforms.map(lastOf).filter(Boolean).sort((a, b) => b!.version_code - a!.version_code)[0];
    return r ? nextPatch(r.version) : APP_VERSION;
  }, [target, lastOf]);

  const versionErr = (() => {
    const v = version.trim();
    if (!v) return '';
    if (!isValidVersion(v)) return 'Use o formato 1.2.3 (cada parte depois do primeiro ponto vai até 99).';
    for (const p of platforms) {
      const last = lastOf(p);
      if (last && last.version_code >= (versionCode(v) || 0)) return `Precisa ser maior que a ${last.version}, a última publicada para ${p === 'android' ? 'Android' : 'Windows'}.`;
    }
    return '';
  })();

  const submit = async () => {
    setErr('');
    const v = version.trim();
    if (!v || versionErr) { setErr(versionErr || 'Digite a versão.'); return; }
    const plan: { p: Platform; files: PublishFile[]; main: string }[] = [];
    for (const p of platforms) {
      const c = checkFiles(p, p === 'android' ? apk : win, v);
      if (c.err) { setErr(c.err); return; }
      if (p === 'windows') { const y = await checkLatestYml(c.list, v); if (y) { setErr(y); return; } }
      plan.push({ p, files: c.list, main: c.main });
    }
    const total = plan.reduce((n, x) => n + x.files.reduce((m, f) => m + f.file.size, 0), 0);
    let base = 0;
    try {
      for (const x of plan) {
        setBusy({ sent: base, total, step: `Enviando ${x.p === 'android' ? 'Android' : 'Windows'}…` });
        await publishRelease({ platform: x.p, version: v, notes, mandatory, files: x.files, main: x.main }, (n) => setBusy({ sent: base + n, total, step: `Enviando ${x.p === 'android' ? 'Android' : 'Windows'}…` }));
        base += x.files.reduce((m, f) => m + f.file.size, 0);
      }
      toast(`Versão ${v} publicada. Os aparelhos vão avisar em instantes.`);
      setVersion(''); setNotes(''); setMandatory(false); setApk([]); setWin([]); setInputKey((k) => k + 1);
    } catch (e) {
      setErr(errMsg(e) + (base > 0 ? ' (a parte que já tinha terminado continua publicada)' : ''));
    } finally {
      setBusy(null);
      await onDone();
    }
  };

  const pct = busy && busy.total ? Math.round((busy.sent / busy.total) * 100) : 0;
  return (
    <div className="card">
      <h3><Ico n="up" s={18} /> Publicar nova versão</h3>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 14 }}>
        <Field label="Plataforma">
          <div className="seg" role="radiogroup" aria-label="Plataforma">
            {([['android', 'Android'], ['windows', 'Windows'], ['both', 'As duas']] as [Target, string][]).map(([id, l]) => (
              <button key={id} type="button" role="radio" aria-checked={target === id} className={target === id ? 'on' : ''} onClick={() => setTarget(id)} disabled={!!busy}>{l}</button>
            ))}
          </div>
        </Field>
        <Field label="Versão" hint={versionErr || `Última publicada: ${platforms.map((p) => `${p === 'android' ? 'Android' : 'Windows'} ${lastOf(p)?.version || 'nenhuma'}`).join(' · ')}`}>
          <div style={{ display: 'flex', gap: 8 }}>
            <input className="upd-ver" value={version} onChange={(e) => setVersion(e.target.value)} placeholder={suggestion} inputMode="decimal" disabled={!!busy} aria-invalid={!!versionErr} />
            {!version && suggestion && <button type="button" className="btn sm" onClick={() => setVersion(suggestion)} disabled={!!busy}>Usar {suggestion}</button>}
          </div>
        </Field>
        <Field label="O que mudou" hint="Aparece no aviso de todo mundo. Uma linha por novidade.">
          <textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={4000} placeholder="Ex.: Tela de atualizações; correção no PDF da proposta." disabled={!!busy} />
        </Field>
        <label className="check"><input type="checkbox" checked={mandatory} onChange={(e) => setMandatory(e.target.checked)} disabled={!!busy} /><span><b>Atualização obrigatória</b><small>O aviso vira uma janela que não fecha até a pessoa atualizar.</small></span></label>

        {platforms.includes('android') && (
          <Field label="Arquivo do Android (.apk)" hint="release/CodeLabs-CRM-<versão>.apk, gerado por npm run apk:release.">
            <input key={'a' + inputKey} type="file" accept=".apk,application/vnd.android.package-archive" onChange={(e) => setApk(Array.from(e.target.files || []))} disabled={!!busy} />
          </Field>
        )}
        {platforms.includes('windows') && (
          <Field label="Arquivos do Windows (.exe + latest.yml + .blockmap)" hint="Os 3 arquivos da pasta release/, gerados por npm run dist. Selecione os três juntos.">
            <input key={'w' + inputKey} type="file" multiple accept=".exe,.yml,.blockmap" onChange={(e) => setWin(Array.from(e.target.files || []))} disabled={!!busy} />
          </Field>
        )}
        {(apk.length > 0 || win.length > 0) && (
          <div className="upd-files">
            {[...(platforms.includes('android') ? apk : []), ...(platforms.includes('windows') ? win : [])].map((f) => <div key={f.name}><Ico n="file" s={14} /><code>{f.name}</code><small className="mut">{fmtBytes(f.size)}</small></div>)}
          </div>
        )}

        {[...(platforms.includes('android') ? apk : []), ...(platforms.includes('windows') ? win : [])].some((f) => f.size > 50 * 1024 * 1024) && (
          <div className="warn"><Ico n="alert" s={16} /><span>Um dos arquivos passa de 50 MB. No plano Free do Supabase o envio vai ser recusado; no Pro, confira se o “Upload file size limit” (Storage → Settings) é maior que o arquivo.</span></div>
        )}
        {err && <div className="lg-err"><Ico n="alert" s={16} />{err}</div>}
        {busy ? (
          <div className="upd-prog" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Enviando arquivos">
            <span className="meter"><i style={{ width: `${pct}%`, background: 'var(--p)' }} /></span>
            <small>{busy.step} {pct}% · {fmtBytes(busy.sent)} de {fmtBytes(busy.total)}</small>
          </div>
        ) : (
          <button className="btn pri" style={{ alignSelf: 'flex-start' }} onClick={() => void submit()} disabled={!version.trim() || !!versionErr}><Ico n="up" s={16} /> Publicar versão</button>
        )}
      </div>
    </div>
  );
}

function History({ list, err, onChange }: { list: Release[] | null; err: string; onChange: () => Promise<void> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const remove = async (r: Release) => {
    if (!confirm(`Apagar a versão ${r.version} de ${r.platform === 'android' ? 'Android' : 'Windows'}? Os arquivos saem do servidor e quem ainda não atualizou deixa de ver o aviso dela.`)) return;
    setBusy(r.id);
    try { await deleteRelease(r); toast(`Versão ${r.version} apagada.`); } catch (e) { toast(errMsg(e), 'erro'); }
    setBusy(null);
    await onChange();
  };
  return (
    <div className="card" style={{ padding: 0 }}>
      <h3 style={{ padding: '18px 18px 6px' }}><Ico n="clock" s={18} /> Versões publicadas</h3>
      {list === null ? <div style={{ padding: 30, display: 'flex', justifyContent: 'center' }}><CLoader size={40} /></div>
        : err ? <div style={{ padding: 18 }}><div className="lg-err"><Ico n="alert" s={16} />{err}{/relation|does not exist|schema cache/i.test(err) ? ' Rode o arquivo supabase-releases.sql no Supabase.' : ''}</div></div>
        : !list.length ? <Empty icon="up" title="Nenhuma versão publicada" text="A primeira versão que você publicar aparece aqui." />
        : (
          <table className="tb">
            <thead><tr><th>Versão</th><th>Publicada</th><th>Tamanho</th><th>O que mudou</th><th /></tr></thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id}>
                  <td style={{ whiteSpace: 'nowrap' }}><b className="upd-ver">{r.version}</b><small className="mut" style={{ display: 'block' }}>{PLATFORM_LABEL[r.platform]}</small>{r.mandatory && <span className="chip y" style={{ marginTop: 4 }}>obrigatória</span>}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{dateBR(r.created_at)}<small className="mut" style={{ display: 'block' }}>{new Date(r.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</small></td>
                  <td style={{ whiteSpace: 'nowrap' }}>{fmtBytes(r.size_bytes)}</td>
                  <td><span className="mut" style={{ whiteSpace: 'pre-wrap', lineHeight: 1.45, display: 'block', maxWidth: 320 }}>{r.notes || '—'}</span></td>
                  <td style={{ textAlign: 'right' }}><button className="btn sm bad" onClick={() => void remove(r)} disabled={busy === r.id} aria-label={`Apagar versão ${r.version}`}><Ico n="trash" s={14} />{busy === r.id ? ' Apagando…' : ' Apagar'}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
    </div>
  );
}
