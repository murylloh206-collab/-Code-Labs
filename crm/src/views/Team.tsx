import React, { useState } from 'react';
import { Avatar, Empty, Field, Modal } from '../components';
import { Ico } from '../icons';
import { actions, toast, useDb } from '../lib/store';
import { useAuth } from '../lib/auth';
import { generatePassword } from '../lib/vault';
import { ROLE_LABEL, type Profile } from '../types';
import { dateBR, today } from '../lib/util';

export default function Team() {
  const db = useDb();
  const { profile: me } = useAuth();
  const [novo, setNovo] = useState(false);
  const [edit, setEdit] = useState<Profile | null>(null);
  const [pw, setPw] = useState<Profile | null>(null);
  if (!me || me.role !== 'owner') return <Empty icon="lock" title="Só o admin geral" text="Esta tela é exclusiva do admin geral." />;
  const pend = (id: string) => db.tasks.filter((t) => t.assignee === id && t.status === 'todo' && t.due_date <= today()).length;

  return (
    <>
      <div className="ph">
        <div><h1>Equipe</h1><p>Crie as contas de quem usa o CRM. Cada pessoa entra com o próprio e-mail @codelabs.com e a própria senha.</p></div>
        <div className="acts"><button className="btn pri" onClick={() => setNovo(true)}><Ico n="plus" s={16} /> Novo usuário</button></div>
      </div>
      <div className="roles">
        <div><b>Admin geral</b><span>Tudo: cria contas, distribui tasks, vê leads, métricas, simulação e cofre.</span></div>
        <div><b>Admin</b><span>Vê leads, métricas, simulação e cofre. Não distribui tasks: conclui as que receber.</span></div>
        <div><b>Colaborador</b><span>Só vê e conclui as próprias tasks. Não acessa leads, cofre nem simulação.</span></div>
      </div>
      <div className="card" style={{ padding: 0 }}>
        <table className="tb">
          <thead><tr><th>Pessoa</th><th>Papel</th><th>Acesso</th><th>Pendentes</th><th /></tr></thead>
          <tbody>
            {db.team.map((p) => (
              <tr key={p.id} style={{ opacity: p.active ? 1 : 0.55 }}>
                <td><div className="who"><Avatar name={p.name} size={38} /><div><b>{p.name}{p.id === me.id && ' (você)'}</b><small>{p.email}</small></div></div></td>
                <td><span className={'chip ' + (p.role === 'owner' ? '' : 'n')}>{ROLE_LABEL[p.role]}</span>{p.hidden && <span className="chip y" style={{ marginLeft: 6 }} title="Os outros admins não veem esta pessoa nem as tasks dela">só você vê</span>}</td>
                <td>{p.active ? <span className="chip g">Ativo</span> : <span className="chip r">Desativado</span>}<small className="mut" style={{ display: 'block', marginTop: 4 }}>desde {dateBR(p.created_at)}</small></td>
                <td>{pend(p.id)}</td>
                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  <button className="btn sm" onClick={() => setEdit(p)}><Ico n="edit" s={14} /> Editar</button>{' '}
                  {p.id !== me.id && <><button className="btn sm" onClick={() => setPw(p)}><Ico n="key" s={14} /> Nova senha</button>{' '}
                    <button className={'btn sm ' + (p.active ? 'bad' : '')} onClick={async () => { if (!p.active || confirm(`Desativar ${p.name}? A pessoa não consegue mais entrar.`)) { if (await actions.setActive(p.id, !p.active)) toast(p.active ? 'Conta desativada.' : 'Conta reativada.'); } }}>{p.active ? 'Desativar' : 'Reativar'}</button></>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {novo && <NewUser onClose={() => setNovo(false)} />}
      {edit && <EditUser p={edit} self={edit.id === me.id} onClose={() => setEdit(null)} />}
      {pw && <NewPassword p={pw} onClose={() => setPw(null)} />}
    </>
  );
}

function PwField({ v, set }: { v: string; set: (s: string) => void }) {
  const [show, setShow] = useState(false);
  return (
    <div className="pwfld">
      <input type={show ? 'text' : 'password'} value={v} onChange={(e) => set(e.target.value)} autoComplete="new-password" />
      <button type="button" className="ib" onClick={() => setShow(!show)} aria-label="Mostrar senha"><Ico n="eye" s={16} /></button>
      <button type="button" className="btn sm" onClick={() => { set(generatePassword(14)); setShow(true); }}><Ico n="spark" s={14} /> Gerar</button>
    </div>
  );
}

function NewUser({ onClose }: { onClose: () => void }) {
  const [f, setF] = useState({ name: '', user: '', password: '', role: 'member' as 'admin' | 'member', hidden: false });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const email = `${f.user.trim().toLowerCase().replace(/@.*$/, '')}@codelabs.com`;
  const save = async () => {
    if (!f.name.trim() || !f.user.trim()) { setErr('Preencha o nome e o usuário.'); return; }
    if (f.password.length < 8) { setErr('A senha precisa ter pelo menos 8 caracteres.'); return; }
    setBusy(true); setErr('');
    const r = await actions.createUser(email, f.password, f.name.trim(), f.role, f.hidden);
    setBusy(false);
    if (r) { setErr(r); return; }
    toast(`Conta ${email} criada. Passe a senha para a pessoa.`);
    onClose();
  };
  return (
    <Modal title="Novo usuário" onClose={onClose} foot={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn pri" disabled={busy} onClick={() => void save()}><Ico n="check" s={16} /> Criar conta</button></>}>
      <Field label="Nome"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Ex.: Davi" autoFocus /></Field>
      <Field label="E-mail de acesso"><div className="mailfld"><input value={f.user} onChange={(e) => setF({ ...f, user: e.target.value.replace(/\s/g, '') })} placeholder="davi" autoCapitalize="none" spellCheck={false} /><span>@codelabs.com</span></div></Field>
      <Field label="Senha inicial" hint="Mínimo de 8 caracteres. A pessoa pode trocar depois em Ajustes."><PwField v={f.password} set={(s) => setF({ ...f, password: s })} /></Field>
      <Field label="Papel">
        <div className="seg"><button type="button" className={f.role === 'admin' ? 'on' : ''} onClick={() => setF({ ...f, role: 'admin' })}>Admin</button><button type="button" className={f.role === 'member' ? 'on' : ''} onClick={() => setF({ ...f, role: 'member' })}>Colaborador</button></div>
      </Field>
      <label className="check"><input type="checkbox" checked={f.hidden} onChange={(e) => setF({ ...f, hidden: e.target.checked })} /><span><b>Só eu vejo esta pessoa</b><small>Os outros admins não veem a conta nem as tasks dela. Você pode mudar isso depois.</small></span></label>
      {err && <div className="lg-err"><Ico n="alert" s={16} />{err}</div>}
    </Modal>
  );
}

function EditUser({ p, self, onClose }: { p: Profile; self: boolean; onClose: () => void }) {
  const [f, setF] = useState({ name: p.name, role: p.role, hidden: p.hidden });
  return (
    <Modal title={`Editar ${p.name}`} onClose={onClose} foot={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn pri" onClick={async () => { if (await actions.updateProfile(p.id, f)) { toast('Alterações salvas.'); onClose(); } }}><Ico n="check" s={16} /> Salvar</button></>}>
      <Field label="Nome"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <Field label="E-mail"><input value={p.email} disabled /></Field>
      {!self && <>
        <Field label="Papel"><div className="seg"><button type="button" className={f.role === 'admin' ? 'on' : ''} onClick={() => setF({ ...f, role: 'admin' })}>Admin</button><button type="button" className={f.role === 'member' ? 'on' : ''} onClick={() => setF({ ...f, role: 'member' })}>Colaborador</button></div></Field>
        <label className="check"><input type="checkbox" checked={f.hidden} onChange={(e) => setF({ ...f, hidden: e.target.checked })} /><span><b>Só eu vejo esta pessoa</b><small>Esconde a conta e as tasks dela dos outros admins.</small></span></label>
      </>}
    </Modal>
  );
}

function NewPassword({ p, onClose }: { p: Profile; onClose: () => void }) {
  const [v, setV] = useState('');
  const [err, setErr] = useState('');
  return (
    <Modal title={`Nova senha para ${p.name}`} onClose={onClose} foot={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn pri" onClick={async () => { const r = await actions.setPassword(p.id, v); if (r) setErr(r); else { toast('Senha trocada. Passe a nova senha para a pessoa.'); onClose(); } }}><Ico n="key" s={16} /> Trocar senha</button></>}>
      <p className="mut">Use quando a pessoa esquecer a senha. Ela entra com a nova senha e pode trocar depois em Ajustes.</p>
      <Field label="Nova senha"><PwField v={v} set={setV} /></Field>
      {err && <div className="lg-err"><Ico n="alert" s={16} />{err}</div>}
    </Modal>
  );
}
