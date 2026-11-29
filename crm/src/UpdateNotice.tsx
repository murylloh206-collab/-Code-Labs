import React from 'react';
import { Ico } from './icons';
import { dismissUpdate, openInstallPermission, restartAndInstall, startUpdate, useUpdate, type UpdateState } from './lib/update';
import { currentPlatform, fmtBytes } from './lib/version';

/** Botão principal: muda conforme a fase (baixar, baixando, reiniciar, instalar...). */
export function UpdateAction({ u, big }: { u: UpdateState; big?: boolean }) {
  const cls = 'btn lime' + (big ? '' : ' sm');
  if (u.phase === 'downloading') {
    return (
      <div className="upd-prog" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={u.progress} aria-label="Baixando a atualização">
        <span className="meter"><i style={{ width: `${u.progress}%`, background: 'var(--p)' }} /></span>
        <small>Baixando… {u.progress}%</small>
      </div>
    );
  }
  if (u.phase === 'ready') return <button className={cls} onClick={() => void restartAndInstall()}><Ico n="refresh" s={15} /> Reiniciar e instalar</button>;
  if (u.phase === 'installing') return <span className="chip">{currentPlatform === 'windows' ? 'Reiniciando…' : 'Abrindo o instalador…'}</span>;
  if (u.phase === 'permission') return <button className={cls} onClick={() => void openInstallPermission()}><Ico n="gear" s={15} /> Abrir configuração</button>;
  return <button className={cls} onClick={() => void startUpdate()}><Ico n="down" s={15} /> {u.phase === 'error' ? 'Tentar de novo' : 'Atualizar agora'}</button>;
}

/** O que mudou em cada versão pendente. */
function Notes({ u }: { u: UpdateState }) {
  const withNotes = u.pending.filter((r) => r.notes.trim());
  if (!withNotes.length) return null;
  return (
    <div className="upd-notes">
      {withNotes.map((r) => (
        <div key={r.id}><b>{r.version}{r.mandatory && <span className="chip y" style={{ marginLeft: 8 }}>obrigatória</span>}</b><p>{r.notes}</p></div>
      ))}
    </div>
  );
}

/** Android: como liberar "Instalar apps desconhecidos". */
function PermissionHelp() {
  return (
    <div className="warn" style={{ flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', gap: 10 }}><Ico n="shield" s={16} /><b>Falta liberar a instalação</b></div>
      <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.6 }}>
        <li>Toque em <b>Abrir configuração</b>.</li>
        <li>Ative <b>Permitir desta fonte</b> (ou “Instalar apps desconhecidos”) para o <b>CodeLabs CRM</b>.</li>
        <li>Volte para o CRM pelo botão voltar. A instalação continua sozinha.</li>
      </ol>
      <small className="mut">Isso só é pedido na primeira atualização. O arquivo vem do servidor da empresa.</small>
    </div>
  );
}

function ErrorLine({ u }: { u: UpdateState }) {
  if (u.phase !== 'error' || !u.error) return null;
  return <div className="lg-err"><Ico n="alert" s={16} />{u.error}</div>;
}

/** Faixa no topo do CRM (versão não obrigatória) ou modal que não fecha (obrigatória). */
export default function UpdateNotice() {
  const u = useUpdate();
  const r = u.latest;
  if (!r) return null;

  if (u.mandatory) {
    return (
      <div className="ov upd-ov">
        <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="upd-t">
          <header><h3 id="upd-t"><Ico n="spark" s={18} /> Atualização obrigatória</h3></header>
          <div className="mbody" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <p style={{ lineHeight: 1.55 }}>A versão <b>{r.version}</b> precisa ser instalada para continuar usando o CRM. Seus dados e o seu login continuam como estão.</p>
            <Notes u={u} />
            {u.phase === 'permission' && <PermissionHelp />}
            <ErrorLine u={u} />
          </div>
          <footer><small className="mut" style={{ marginRight: 'auto' }}>{fmtBytes(r.size_bytes)}</small><UpdateAction u={u} big /></footer>
        </div>
      </div>
    );
  }

  if (u.dismissed === r.version && u.phase === 'idle') return null;
  return (
    <div className="upd-bar" role="status">
      <span className="upd-ic"><Ico n="spark" s={18} /></span>
      <div className="upd-txt">
        <b>Versão {r.version} disponível</b>
        <small>{r.notes.trim() ? r.notes.trim().split('\n')[0] : 'Uma nova versão do CRM está pronta para instalar.'}{u.pending.length > 1 ? ` · +${u.pending.length - 1} versão(ões) anteriores` : ''}</small>
        {u.phase === 'permission' && <PermissionHelp />}
        <ErrorLine u={u} />
      </div>
      <div className="upd-acts">
        <UpdateAction u={u} />
        {u.phase === 'idle' && <button className="ib" onClick={dismissUpdate} aria-label="Lembrar depois" title="Lembrar depois"><Ico n="x" s={16} /></button>}
      </div>
    </div>
  );
}

export { Notes as UpdateNotes, PermissionHelp, ErrorLine as UpdateError };
