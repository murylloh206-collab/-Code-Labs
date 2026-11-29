import React, { useEffect, useMemo, useState } from 'react';
import { Empty, Field, Modal } from '../components';
import { CLoader, Ico } from '../icons';
import { toast } from '../lib/store';
import { useAuth } from '../lib/auth';
import { errMsg } from '../lib/supa';
import { api } from '../lib/api';
import { CATEGORIAS, changeMaster, createVault, deleteItem, generatePassword, getMeta, isUnlocked, listItems, lock, onLock, saveItem, touch, unlock, type VaultItem } from '../lib/vault';
import { ago } from '../lib/util';

type Phase = 'carregando' | 'novo' | 'trancado' | 'aberto';

async function copy(text: string, what: string) {
  try { await navigator.clipboard.writeText(text); toast(`${what} copiado. A área de transferência é limpa em 30 segundos.`); setTimeout(() => { void navigator.clipboard.readText().then((t) => { if (t === text) void navigator.clipboard.writeText(''); }).catch(() => undefined); }, 30000); }
  catch { toast('Não consegui copiar.', 'erro'); }
}

export default function Vault() {
  const { profile: me } = useAuth();
  const [phase, setPhase] = useState<Phase>('carregando');
  const [err, setErr] = useState('');
  const [items, setItems] = useState<VaultItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('Todas');
  const [edit, setEdit] = useState<Partial<VaultItem> | null>(null);
  const [show, setShow] = useState<Record<string, boolean>>({});
  const [chg, setChg] = useState(false);

  const refresh = async () => { try { setItems(await listItems()); } catch (e) { toast(errMsg(e), 'erro'); } };
  useEffect(() => {
    (async () => {
      try { const m = await getMeta(); if (!m) setPhase('novo'); else if (isUnlocked()) { setPhase('aberto'); await refresh(); } else setPhase('trancado'); }
      catch (e) { setErr(errMsg(e)); }
    })();
    const off = onLock(() => { setItems([]); setShow({}); setPhase((p) => (p === 'aberto' ? 'trancado' : p)); });
    const act = () => touch();
    window.addEventListener('pointerdown', act); window.addEventListener('keydown', act);
    return () => { off(); window.removeEventListener('pointerdown', act); window.removeEventListener('keydown', act); };
  }, []);

  const list = useMemo(() => items.filter((i) => (cat === 'Todas' || i.categoria === cat) && (!q || (i.titulo + i.usuario + i.url + i.notas).toLowerCase().includes(q.toLowerCase()))), [items, q, cat]);

  if (err) return <Empty icon="alert" title="Não consegui abrir o cofre" text={err} />;
  if (phase === 'carregando') return <div style={{ display: 'grid', placeItems: 'center', height: 300 }}><CLoader size={40} /></div>;

  if (phase === 'novo' || phase === 'trancado') {
    const novo = phase === 'novo';
    const go = async (e: React.FormEvent) => {
      e.preventDefault(); setBusy(true);
      try {
        if (novo) { if (pw !== pw2) throw new Error('As duas senhas não são iguais.'); await createVault(pw); toast('Cofre criado. Guarde a senha mestra em um lugar seguro.'); }
        else if (!(await unlock(pw))) throw new Error('Senha mestra incorreta.');
        setPw(''); setPw2(''); setPhase('aberto'); await refresh();
      } catch (e2) { toast(errMsg(e2), 'erro'); }
      setBusy(false);
    };
    return (
      <div className="vlock">
        <form className="card vbox" onSubmit={go}>
          <span className="vic"><Ico n={novo ? 'shield' : 'lock'} s={30} /></span>
          <h2>{novo ? 'Criar o cofre da empresa' : 'Cofre trancado'}</h2>
          <p className="mut">{novo ? 'Escolha uma senha mestra que só você e o Davi vão saber. Tudo é criptografado no aparelho antes de ir para o banco.' : 'Digite a senha mestra para ver as senhas da empresa. O cofre tranca sozinho depois de 5 minutos sem uso.'}</p>
          <Field label="Senha mestra"><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus autoComplete="off" /></Field>
          {novo && <Field label="Repita a senha mestra"><input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="off" /></Field>}
          {novo && <div className="warn"><Ico n="alert" s={16} /><span><b>Não tem como recuperar.</b> Se a senha mestra for esquecida, ninguém (nem nós) consegue abrir o que foi guardado. Use pelo menos 10 caracteres.</span></div>}
          <button className="btn pri" disabled={busy || !pw}>{busy ? <CLoader size={18} /> : novo ? 'Criar cofre' : 'Abrir cofre'}</button>
        </form>
      </div>
    );
  }

  return (
    <>
      <div className="ph">
        <div><h1>Cofre de senhas</h1><p>Acessos da empresa, criptografados. Só os admins entram e só com a senha mestra.</p></div>
        <div className="acts">
          {me?.role === 'owner' && <button className="btn" onClick={() => setChg(true)}><Ico n="key" s={16} /> Trocar senha mestra</button>}
          <button className="btn" onClick={() => lock()}><Ico n="lock" s={16} /> Trancar</button>
          <button className="btn pri" onClick={() => setEdit({ categoria: 'E-mail' })}><Ico n="plus" s={16} /> Guardar acesso</button>
        </div>
      </div>
      <div className="tbar">
        <div className="search"><Ico n="search" s={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar acesso…" /></div>
        <div className="seg scroll">{['Todas', ...CATEGORIAS].map((c) => <button key={c} className={cat === c ? 'on' : ''} onClick={() => setCat(c)}>{c}</button>)}</div>
      </div>
      {list.length ? <div className="vgrid">{list.map((i) => (
        <div key={i.id} className="card vitem">
          <div className="vh"><span className="chip n">{i.categoria}</span><button className="ib" onClick={() => setEdit(i)} aria-label="Editar"><Ico n="edit" s={15} /></button></div>
          <b className="vt">{i.titulo}</b>
          {i.url && <button className="vurl" onClick={() => api.open(/^https?:/.test(i.url) ? i.url : 'https://' + i.url)}>{i.url}</button>}
          {i.usuario && <div className="vf"><small>Usuário</small><code>{i.usuario}</code><button className="ib" onClick={() => void copy(i.usuario, 'Usuário')} aria-label="Copiar usuário"><Ico n="copy" s={14} /></button></div>}
          {i.senha && <div className="vf"><small>Senha</small><code>{show[i.id] ? i.senha : '••••••••••••'}</code><button className="ib" onClick={() => setShow({ ...show, [i.id]: !show[i.id] })} aria-label="Mostrar senha"><Ico n="eye" s={14} /></button><button className="ib" onClick={() => void copy(i.senha, 'Senha')} aria-label="Copiar senha"><Ico n="copy" s={14} /></button></div>}
          {i.notas && <p className="vn">{i.notas}</p>}
          <small className="mut">Atualizado {ago(i.updatedAt)}</small>
        </div>
      ))}</div> : <Empty icon="shield" title={items.length ? 'Nada encontrado' : 'Cofre vazio'} text={items.length ? 'Tente outra busca ou categoria.' : 'Guarde aqui o e-mail da empresa, o banco de dados, a hospedagem, o domínio e as redes sociais.'} />}

      {edit && <ItemForm it={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void refresh(); }} />}
      {chg && <ChangeMaster onClose={() => setChg(false)} onDone={() => { setChg(false); void refresh(); }} />}
    </>
  );
}

function ItemForm({ it, onClose, onSaved }: { it: Partial<VaultItem>; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ titulo: it.titulo || '', categoria: it.categoria || 'Outros', usuario: it.usuario || '', senha: it.senha || '', url: it.url || '', notas: it.notas || '' });
  const [show, setShow] = useState(!it.id);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!f.titulo.trim()) { toast('Dê um nome para o acesso.', 'erro'); return; }
    setBusy(true);
    try { await saveItem({ ...f, id: it.id }); toast('Acesso guardado no cofre.'); onSaved(); } catch (e) { toast(errMsg(e), 'erro'); }
    setBusy(false);
  };
  return (
    <Modal title={it.id ? 'Editar acesso' : 'Guardar acesso'} onClose={onClose} foot={<>
      {it.id && <button className="btn bad" style={{ marginRight: 'auto' }} onClick={async () => { if (confirm(`Apagar "${it.titulo}" do cofre?`)) { try { await deleteItem(it.id!); toast('Acesso apagado.'); onSaved(); } catch (e) { toast(errMsg(e), 'erro'); } } }}><Ico n="trash" s={16} /> Apagar</button>}
      <button className="btn" onClick={onClose}>Cancelar</button><button className="btn pri" disabled={busy} onClick={() => void save()}><Ico n="lock" s={16} /> Salvar criptografado</button>
    </>}>
      <div className="grid2">
        <Field label="Nome *"><input value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} placeholder="Ex.: E-mail contato@" autoFocus /></Field>
        <Field label="Categoria"><select value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })}>{CATEGORIAS.map((c) => <option key={c}>{c}</option>)}</select></Field>
      </div>
      <Field label="Endereço (site ou painel)"><input value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://…" autoCapitalize="none" /></Field>
      <Field label="Usuário ou e-mail"><input value={f.usuario} onChange={(e) => setF({ ...f, usuario: e.target.value })} autoCapitalize="none" autoComplete="off" /></Field>
      <Field label="Senha"><div className="pwfld"><input type={show ? 'text' : 'password'} value={f.senha} onChange={(e) => setF({ ...f, senha: e.target.value })} autoComplete="off" /><button type="button" className="ib" onClick={() => setShow(!show)}><Ico n="eye" s={16} /></button><button type="button" className="btn sm" onClick={() => { setF({ ...f, senha: generatePassword() }); setShow(true); }}><Ico n="spark" s={14} /> Gerar forte</button></div></Field>
      <Field label="Observações"><textarea value={f.notas} onChange={(e) => setF({ ...f, notas: e.target.value })} placeholder="Ex.: código de recuperação, quem tem acesso, vencimento…" /></Field>
    </Modal>
  );
}

function ChangeMaster({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [a, setA] = useState(''); const [b, setB] = useState(''); const [c, setC] = useState(''); const [busy, setBusy] = useState(false);
  return (
    <Modal title="Trocar senha mestra" onClose={onClose} foot={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn pri" disabled={busy} onClick={async () => { if (b !== c) { toast('As novas senhas não são iguais.', 'erro'); return; } setBusy(true); try { await changeMaster(a, b); toast('Senha mestra trocada. Avise o Davi.'); onDone(); } catch (e) { toast(errMsg(e), 'erro'); } setBusy(false); }}>{busy ? <CLoader size={18} /> : 'Trocar'}</button></>}>
      <p className="mut">Todos os acessos são criptografados de novo com a nova senha. Não feche o CRM durante a troca.</p>
      <Field label="Senha mestra atual"><input type="password" value={a} onChange={(e) => setA(e.target.value)} /></Field>
      <Field label="Nova senha mestra"><input type="password" value={b} onChange={(e) => setB(e.target.value)} /></Field>
      <Field label="Repita a nova senha"><input type="password" value={c} onChange={(e) => setC(e.target.value)} /></Field>
    </Modal>
  );
}
