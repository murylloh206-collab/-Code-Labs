import React, { useEffect, useState } from 'react';
import { Field } from '../components';
import { CLoader, Ico, Logo } from '../icons';
import { getAuth, greeting, restartAuth, signIn, useAuth } from '../lib/auth';
import { connFromBuild, getConn, saveConn, testConn } from '../lib/supa';

const LAST = 'codelabs-crm-ultimo';
type Last = { email: string; name: string };
const loadLast = (): Last | null => { try { return JSON.parse(localStorage.getItem(LAST) || 'null'); } catch { return null; } };

export default function Login() {
  const auth = useAuth();
  const [setup, setSetup] = useState(auth.status === 'setup');
  useEffect(() => { setSetup(auth.status === 'setup'); }, [auth.status]);
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(t); }, []);
  const last = loadLast();
  const hi = greeting(now);

  return (
    <div className="login">
      <section className="lg-side">
        <div className="lg-glow" aria-hidden="true" />
        <Logo size={64} words chev="var(--chev-dark)" ink="#fff" className="lg-logo" />
        <div className="lg-copy">
          <h1>{hi}{last?.name ? `, ${last.name.split(' ')[0]}` : ''}!</h1>
          <p>Área interna da &lt;Code&gt; Labs. Leads, tasks do dia, métricas do site e os dados da empresa num lugar só.</p>
        </div>
        <div className="lg-foot"><Ico n="lock" s={14} /> Acesso restrito à equipe · cada pessoa com a sua conta</div>
      </section>
      <section className="lg-form">
        {setup ? <Connect onDone={() => { setSetup(false); restartAuth(); }} /> : <SignIn last={last} onSetup={() => setSetup(true)} />}
      </section>
    </div>
  );
}

function SignIn({ last, onSetup }: { last: Last | null; onSetup: () => void }) {
  const [email, setEmail] = useState(last?.email.replace('@codelabs.com', '') || '');
  const [pw, setPw] = useState('');
  const [show, setShow] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !pw) { setErr('Preencha o e-mail e a senha.'); return; }
    setBusy(true); setErr('');
    const r = await signIn(email, pw);
    setBusy(false);
    if (r) { setErr(r); return; }
    const { profile } = getAuth();
    if (profile) localStorage.setItem(LAST, JSON.stringify({ email: profile.email, name: profile.name }));
  };
  return (
    <form className="lg-box" onSubmit={submit}>
      <h2>Entrar</h2>
      <p className="lg-sub">Use o seu e-mail da Code Labs.</p>
      <Field label="E-mail">
        <div className="mailfld">
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="seu.nome" autoComplete="username" autoFocus={!last} autoCapitalize="none" spellCheck={false} />
          {!email.includes('@') && <span>@codelabs.com</span>}
        </div>
      </Field>
      <Field label="Senha">
        <div className="pwfld">
          <input type={show ? 'text' : 'password'} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" autoFocus={!!last} />
          <button type="button" className="ib" onClick={() => setShow(!show)} aria-label={show ? 'Esconder senha' : 'Mostrar senha'}><Ico n="eye" s={16} /></button>
        </div>
      </Field>
      {err && <div className="lg-err" role="alert"><Ico n="alert" s={16} />{err}</div>}
      <button className="btn pri lg-btn" disabled={busy}>{busy ? <CLoader size={18} /> : <>Entrar <Ico n="arrow" s={16} /></>}</button>
      <p className="lg-help">Esqueceu a senha? Peça para o admin geral criar uma nova na tela Equipe.</p>
      {!connFromBuild && <button type="button" className="btn gh sm" onClick={onSetup}><Ico n="plug" s={14} /> Conexão com o banco</button>}
    </form>
  );
}

function Connect({ onDone }: { onDone: () => void }) {
  const c = getConn();
  const [url, setUrl] = useState(c?.url || '');
  const [key, setKey] = useState(c?.key || '');
  const [res, setRes] = useState<{ ok: boolean; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setRes(null);
    const r = await testConn({ url: url.trim(), key: key.trim() });
    setBusy(false); setRes(r);
    if (r.ok) { saveConn({ url, key }); setTimeout(onDone, 500); }
  };
  return (
    <form className="lg-box" onSubmit={save}>
      <h2>Conectar ao banco</h2>
      <p className="lg-sub">Só na primeira vez em cada aparelho. Pegue os dados no Supabase em <b>Project Settings → API</b>.</p>
      <Field label="Endereço do projeto (Project URL)"><input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://abcdxyz.supabase.co" autoCapitalize="none" spellCheck={false} /></Field>
      <Field label="Chave pública (anon public)" hint="É a chave pública. As permissões ficam protegidas no banco, por usuário."><input value={key} onChange={(e) => setKey(e.target.value)} autoCapitalize="none" spellCheck={false} /></Field>
      {res && <div className={res.ok ? 'lg-ok' : 'lg-err'}><Ico n={res.ok ? 'check' : 'alert'} s={16} />{res.msg}</div>}
      <button className="btn pri lg-btn" disabled={busy || !url || !key}>{busy ? <CLoader size={18} /> : 'Salvar e continuar'}</button>
      {c && <button type="button" className="btn gh sm" onClick={onDone}>Voltar para o login</button>}
    </form>
  );
}
