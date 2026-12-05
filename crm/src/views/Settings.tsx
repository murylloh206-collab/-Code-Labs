import React, { useState } from 'react';
import { Field } from '../components';
import { Ico } from '../icons';
import { actions, toast, useDb } from '../lib/store';
import { callFn, callSend } from './Conversation';
import { fmtPhone } from '../lib/util';
import { can, changeMyPassword, patchProfile, restartAuth, signOut, useAuth } from '../lib/auth';
import { connFromBuild, getConn, saveConn, sb, errMsg } from '../lib/supa';
import { api } from '../lib/api';
import { checkForUpdate, updatesSupported, useUpdate } from '../lib/update';
import { APP_VERSION, PLATFORM_LABEL, currentPlatform } from '../lib/version';
import { UpdateAction, UpdateError, UpdateNotes, PermissionHelp } from '../UpdateNotice';
import { ROLE_LABEL } from '../types';
import { setSetting, useSetting } from '../lib/live';

export default function Settings() {
  const db = useDb();
  const { profile: me } = useAuth();
  const s = db.settings;
  const e = s.empresa;
  const [name, setName] = useState(me?.name || '');
  const [pw, setPw] = useState({ a: '', b: '', c: '' });
  const [pwErr, setPwErr] = useState('');
  if (!me) return null;
  const admin = can.admin(me);
  const conn = getConn();
  const E = (k: keyof typeof e, label: string, ph?: string) => <Field label={label}><input value={e[k]} placeholder={ph} onChange={(ev) => actions.setEmpresa({ [k]: ev.target.value })} /></Field>;
  const snippet = `export const SITE = {\n  whatsapp: '${e.whatsapp.replace(/\D/g, '')}',\n  crm: { url: '${conn?.url || 'https://SEU-PROJETO.supabase.co'}', anonKey: '${conn?.key || 'CHAVE_anon_public'}' },\n};`;

  const saveName = async () => {
    const { error } = await sb().from('profiles').update({ name: name.trim() }).eq('id', me.id);
    if (error) toast(errMsg(error), 'erro'); else { patchProfile({ name: name.trim() }); toast('Nome atualizado.'); }
  };
  const savePw = async () => {
    setPwErr('');
    if (pw.b !== pw.c) { setPwErr('As novas senhas não são iguais.'); return; }
    const r = await changeMyPassword(pw.a, pw.b);
    if (r) setPwErr(r); else { setPw({ a: '', b: '', c: '' }); toast('Senha trocada.'); }
  };

  return (
    <>
      <div className="ph"><div><h1>Ajustes</h1><p>Sua conta, este aparelho{admin ? ', dados da empresa e integrações' : ''}.</p></div></div>
      <div className="cols" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <div className="stack">
          <div className="card">
            <h3><Ico n="user" s={18} /> Minha conta<em>{ROLE_LABEL[me.role]}</em></h3>
            <div className="grid2" style={{ marginTop: 14 }}>
              <Field label="Nome"><input value={name} onChange={(ev) => setName(ev.target.value)} /></Field>
              <Field label="E-mail de acesso"><input value={me.email} disabled /></Field>
            </div>
            {name.trim() && name.trim() !== me.name && <button className="btn sm pri" style={{ marginTop: 10 }} onClick={() => void saveName()}>Salvar nome</button>}
            <h4 className="sub">Trocar minha senha</h4>
            <div className="grid3">
              <Field label="Senha atual"><input type="password" value={pw.a} onChange={(ev) => setPw({ ...pw, a: ev.target.value })} autoComplete="current-password" /></Field>
              <Field label="Nova senha"><input type="password" value={pw.b} onChange={(ev) => setPw({ ...pw, b: ev.target.value })} autoComplete="new-password" /></Field>
              <Field label="Repita a nova"><input type="password" value={pw.c} onChange={(ev) => setPw({ ...pw, c: ev.target.value })} autoComplete="new-password" /></Field>
            </div>
            {pwErr && <div className="lg-err" style={{ marginTop: 10 }}><Ico n="alert" s={16} />{pwErr}</div>}
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <button className="btn sm" disabled={!pw.a || !pw.b} onClick={() => void savePw()}><Ico n="key" s={14} /> Trocar senha</button>
              <button className="btn sm gh" style={{ marginLeft: 'auto' }} onClick={() => void signOut()}><Ico n="logout" s={14} /> Sair deste aparelho</button>
            </div>
          </div>
          <div className="card">
            <h3><Ico n="gear" s={18} /> Este aparelho</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 14 }}>
              <label className="check"><input type="checkbox" checked={s.notify} onChange={(ev) => actions.setSettings({ notify: ev.target.checked })} /><span><b>Avisos</b><small>Nova task para você{admin ? ', novo lead e hora de postar' : ''}.</small></span></label>
              <label className="check"><input type="checkbox" checked={s.intro} onChange={(ev) => actions.setSettings({ intro: ev.target.checked })} /><span><b>Animação de abertura</b><small>A logo &lt;C&gt; ao abrir o CRM.</small></span></label>
              <label className="check"><input type="checkbox" checked={s.theme === 'escuro'} onChange={(ev) => actions.setSettings({ theme: ev.target.checked ? 'escuro' : 'claro' })} /><span><b>Modo verde e preto</b><small>Também dá para trocar no botão do menu.</small></span></label>
            </div>
          </div>
          {admin && (
            <div className="card">
              <h3><Ico n="build" s={18} /> Dados da empresa<em>usados nos PDFs</em></h3>
              <div className="grid2" style={{ marginTop: 14 }}>
                {E('nome', 'Nome fantasia')}{E('razao', 'Razão social (contratos)')}{E('cnpj', 'CNPJ')}{E('cidade', 'Cidade')}
                {E('responsavel', 'Responsável (assina os contratos)')}{E('whatsapp', 'WhatsApp', '(19) 99999-0000')}{E('email', 'E-mail')}{E('instagram', 'Instagram')}{E('site', 'Site')}
              </div>
            </div>
          )}
        </div>
        <div className="stack">
          {admin && (
            <div className="card setup">
              <h3><Ico n="link" s={18} /> Site e pixel</h3>
              <p className="mut" style={{ lineHeight: 1.55 }}>O site manda para o CRM os pedidos de orçamento, as visitas, os cliques, a nota de satisfação e os erros de navegação. Cole o código abaixo em <code>src/site/config.ts</code> do site e publique.</p>
              <pre>{snippet}</pre>
              <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={async () => { await navigator.clipboard.writeText(snippet); toast('Código copiado.'); }}><Ico n="copy" s={14} /> Copiar código</button>
            </div>
          )}
          {admin && <InstagramCard />}
          {admin && <WhatsAppCard />}
          <div className="card setup">
            <h3><Ico n="plug" s={18} /> Banco de dados</h3>
            <p className="mut">Conectado a <code style={{ wordBreak: 'break-all' }}>{conn?.url || '—'}</code>{connFromBuild ? ' (definido no aplicativo)' : ''}.</p>
            {!connFromBuild && <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={async () => { if (confirm('Trocar a conexão? Você vai sair e precisará entrar de novo.')) { await signOut(); saveConn(null); restartAuth(); } }}>Trocar conexão</button>}
            {admin && <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={async () => { const r = await api.exportBackup(actions.exportJson(), `codelabs-crm-${new Date().toISOString().slice(0, 10)}.json`); if (r.ok) toast('Cópia dos dados salva.'); }}><Ico n="down" s={14} /> Baixar cópia dos dados (JSON)</button>}
          </div>
          <AppCard />
        </div>
      </div>
    </>
  );
}

function WhatsAppCard() {
  const [st, setSt] = useState<{ loading: boolean; configured?: boolean; connected?: boolean; provider?: string; account?: string; last?: string | null; error?: string }>({ loading: true });
  const check = () => { setSt({ loading: true }); void callFn('whatsapp-send', { status: true }).then((r) => setSt({ loading: false, configured: r.configured, connected: r.connected, provider: r.provider, account: r.account, last: r.last_event, error: r.ok ? undefined : r.error })); };
  React.useEffect(check, []);
  const tone = st.loading ? 'n' : st.error ? 'r' : st.connected ? 'g' : 'y';
  const label = st.loading ? 'verificando…' : st.error ? 'sem resposta do servidor' : st.connected ? 'conectado' : st.configured ? 'número desconectado' : 'falta configurar';
  return (
    <div className="card setup">
      <h3><Ico n="chat" s={18} /> WhatsApp<span className={'chip ' + tone} style={{ marginLeft: 'auto' }}>{label}</span></h3>
      <p className="mut" style={{ lineHeight: 1.55 }}>
        {st.connected ? <>Número {st.account ? fmtPhone(st.account.replace(/^55/, '')) : ''} conectado pela {st.provider === 'meta' ? 'API oficial da Meta' : st.provider === 'zapi' ? 'Z-API' : 'Evolution API'}. {st.last ? `Última mensagem recebida em ${new Date(st.last).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}.` : 'Nenhuma mensagem recebida ainda.'}</>
          : st.configured ? (st.provider === 'meta' ? 'O servidor está configurado, mas a Meta recusou o token ou o ID do número. Confira META_WA_TOKEN e META_WA_PHONE_ID.' : 'O servidor está configurado, mas o número não está conectado no gateway. Abra o painel do gateway e leia o QR code com o WhatsApp Business do celular.')
          : 'Conversas do WhatsApp entram no CRM pelo gateway (Evolution API ou Z-API). Quem demonstra interesse vira lead com origem “WhatsApp”; os outros contatos você marca como lead quando quiser.'}
        {st.error && <> {st.error}</>}
      </p>
      {!st.configured && <ol className="mut" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
        <li>Criar a instância no gateway e ler o QR code com o WhatsApp Business do número da empresa.</li>
        <li>Salvar os segredos no Supabase e publicar <code>whatsapp-webhook</code> e <code>whatsapp-send</code>.</li>
        <li>No gateway, apontar o webhook para a função, com o token.</li>
      </ol>}
      <small className="mut">{st.provider === 'meta' ? 'API oficial: responda à vontade por 24 h depois da última mensagem do cliente; fora disso, só com modelo aprovado.' : 'Não é a API oficial da Meta: evite mandar mensagens em massa para quem não conhece a empresa, para o número não ser bloqueado.'}</small>
      <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={check}><Ico n="refresh" s={14} /> Verificar de novo</button>
      <AutoRepliesField />
    </div>
  );
}

/** Saudação/ausência do WhatsApp Business: não conta como resposta da equipe em "Aguardando nossa resposta". */
function AutoRepliesField() {
  const saved = useSetting<{ textos: string[] }>('whatsapp_automaticas', { textos: [] });
  const [v, setV] = useState<string | null>(null);
  const txt = v ?? saved.textos.join('\n\n');
  const salvar = async () => {
    const textos = txt.split(/\n\s*\n/).map((t) => t.trim()).filter((t) => t.length >= 8);
    if (await setSetting('whatsapp_automaticas', { textos })) { toast(textos.length ? `${textos.length} mensagem(ns) automática(s) salva(s).` : 'Lista de mensagens automáticas limpa.'); setV(null); }
  };
  return (
    <details className="intcard" style={{ '--c': 'var(--p)' } as React.CSSProperties}>
      <summary>Mensagens automáticas do WhatsApp Business</summary>
      <p className="mut" style={{ fontSize: 13, margin: '6px 0' }}>Cole aqui a saudação e a mensagem de ausência do WhatsApp Business (uma linha em branco entre cada uma). Elas não contam como resposta da equipe. Mensagens que saem até 6 segundos depois da mensagem do cliente também são tratadas como automáticas.</p>
      <textarea className="inp" style={{ minHeight: 90 }} value={txt} onChange={(e) => setV(e.target.value)} placeholder="Olá! Obrigado pelo contato. Em breve retornamos." aria-label="Mensagens automáticas" />
      <button className="btn sm" style={{ marginTop: 8 }} disabled={v === null} onClick={() => void salvar()}><Ico n="check" s={14} /> Salvar</button>
    </details>
  );
}

function InstagramCard() {
  const [st, setSt] = useState<{ loading: boolean; configured?: boolean; account?: string; last?: string | null; error?: string }>({ loading: true });
  const check = () => { setSt({ loading: true }); void callSend({ status: true }).then((r) => setSt({ loading: false, configured: r.configured, account: r.account, last: r.last_event, error: r.ok ? undefined : r.error })); };
  React.useEffect(check, []);
  const tone = st.loading ? 'n' : st.error ? 'r' : st.configured ? 'g' : 'y';
  const label = st.loading ? 'verificando…' : st.error ? 'sem resposta do servidor' : st.configured ? 'conectado' : 'falta configurar';
  return (
    <div className="card setup">
      <h3><Ico n="insta" s={18} /> Instagram Direct<span className={'chip ' + tone} style={{ marginLeft: 'auto' }}>{label}</span></h3>
      <p className="mut" style={{ lineHeight: 1.55 }}>
        {st.configured ? <>Conta {st.account || 'conectada'}. {st.last ? `Último evento recebido em ${new Date(st.last).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}.` : 'Nenhuma mensagem recebida ainda.'}</> : 'As mensagens do Direct entram no CRM pela API oficial da Meta. Quem escreve pela primeira vez vira lead com origem “Instagram”. As respostas saem só quando alguém clica em Enviar.'}
        {st.error && <> {st.error}</>}
      </p>
      {!st.configured && <ol className="mut" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
        <li>Conta do Instagram profissional (Empresa ou Criador).</li>
        <li>App na Meta com o produto “Instagram” (login do Instagram) e as permissões <code>instagram_business_basic</code> e <code>instagram_business_manage_messages</code>.</li>
        <li>Publicar as funções <code>instagram-webhook</code> e <code>instagram-send</code> e salvar os segredos no Supabase.</li>
        <li>Na Meta, apontar o webhook para a função e assinar o campo <code>messages</code>.</li>
        <li>Para clientes reais (fora da equipe do app), a Meta exige a análise do app (acesso avançado).</li>
      </ol>}
      <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={check}><Ico n="refresh" s={14} /> Verificar de novo</button>
    </div>
  );
}

function AppCard() {
  const u = useUpdate();
  const procurar = async () => {
    const r = await checkForUpdate();
    if (r.checkError) toast(r.checkError, 'erro');
    else if (!r.latest) toast('Você já está na versão mais nova.');
  };
  return (
    <div className="card">
      <h3><Ico n="spark" s={18} /> Aplicativo<em>{currentPlatform ? PLATFORM_LABEL[currentPlatform] : 'navegador (modo de teste)'}</em></h3>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 12 }}>
        <span className="mut">Versão instalada</span><b className="upd-ver" style={{ fontSize: 22 }}>{APP_VERSION}</b>
        {updatesSupported && !u.latest && u.lastCheck && !u.checkError && <span className="chip g">em dia</span>}
        {u.latest && <span className="chip y">{u.latest.version} disponível</span>}
      </div>
      {updatesSupported ? (
        <>
          <p className="mut" style={{ marginTop: 6, fontSize: 12 }}>
            Última verificação: {u.lastCheck ? new Date(u.lastCheck).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'ainda não verificou'}. O CRM procura sozinho a cada 30 minutos.
          </p>
          {u.latest && <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}><UpdateNotes u={u} />{u.phase === 'permission' && <PermissionHelp />}<UpdateError u={u} /></div>}
          <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <button className="btn sm" onClick={() => void procurar()} disabled={u.checking}><Ico n="refresh" s={14} /> {u.checking ? 'Procurando…' : 'Procurar atualização'}</button>
            {u.latest && <UpdateAction u={u} />}
          </div>
        </>
      ) : (
        <p className="mut" style={{ lineHeight: 1.6, marginTop: 8 }}>No navegador o CRM já abre sempre na versão mais nova. O aviso de atualização aparece no app do Windows e no do tablet.</p>
      )}
      <p className="mut" style={{ lineHeight: 1.6, marginTop: 12, fontSize: 12 }}>Os dados ficam no banco da empresa e aparecem iguais no PC e no tablet.</p>
    </div>
  );
}
