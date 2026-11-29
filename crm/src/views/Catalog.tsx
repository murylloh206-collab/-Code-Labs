/** Catálogo de veículos dos clientes (ex.: Aranha Automóveis).
 *  - Admin geral: cria a loja, liga/desliga catálogo e CRM, cria o login do lojista.
 *  - Lojista: entra com o próprio login e só vê o painel da própria loja (RLS no servidor). */
import React, { useEffect, useState } from 'react';
import { Empty, Field, Modal } from '../components';
import { Ico, Logo } from '../icons';
import { sb, errMsg, getConn } from '../lib/supa';
import { toast, useDb } from '../lib/store';
import { can, refreshClient, signOut, useAuth, type ClientCtx } from '../lib/auth';
import { insertRow, reload, rpc, updateRow, useLive } from '../lib/live';
import { centsToInput, reais, toCents } from '../lib/money';
import { dataBR, dataHoraBR } from '../lib/tz';

export type Org = { id: string; name: string; slug: string; lead_id: string | null; whatsapp: string; catalog_active: boolean; hosting_until: string | null; crm_plan: 'basico' | 'profissional' | 'completo' | null; crm_active: boolean; created_at: string };
export type Vehicle = { id: string; org_id: string; marca: string; modelo: string; versao: string; ano_fab: number | null; ano_mod: number | null; km: number | null; cambio: string; combustivel: string; cor: string; preco_cents: number | null; descricao: string; fotos: string[]; status: 'disponivel' | 'oculto' | 'vendido'; destaque: boolean; sold_at: string | null; updated_at: string };
type Inquiry = { id: string; vehicle_id: string | null; nome: string; whatsapp: string; mensagem: string; responsavel: string; etapa: string; retorno_em: string | null; created_at: string };

const STATUS: Record<Vehicle['status'], { label: string; tone: string }> = {
  disponivel: { label: 'No site', tone: 'ok' },
  oculto: { label: 'Escondido', tone: 'n' },
  vendido: { label: 'Vendido', tone: 'w' },
};
const PLANO: Record<string, string> = { basico: 'CRM Básico', profissional: 'CRM Profissional', completo: 'CRM Completo' };
const slugify = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
const fotoUrl = (path: string) => (path.startsWith('http') ? path : `${getConn()?.url}/storage/v1/object/public/veiculos/${path.split('/').map(encodeURIComponent).join('/')}`);

/* ---------------- admin geral ---------------- */
export default function Catalog() {
  const { profile } = useAuth();
  const { rows: orgs, loaded } = useLive<Org>('client_orgs');
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const owner = can.manageTeam(profile);
  const org = orgs.find((o) => o.id === open);
  if (org) return <OrgDetail org={org} owner={owner} onBack={() => setOpen(null)} />;
  return (
    <div className="stack">
      <div className="ph"><div><h1>Clientes · Catálogo</h1><p>Sites de catálogo dos clientes, o painel de veículos de cada loja e o CRM contratado.</p></div>
        {owner && <button className="btn pri" onClick={() => setCreating(true)}><Ico n="plus" s={16} /> Nova loja</button>}</div>
      {!loaded ? <div className="card center-pad">Carregando…</div> : !orgs.length ? <Empty icon="build" title="Nenhuma loja ainda" text="Cadastre a loja quando o cliente fechar o site de catálogo." /> : (
        <div className="card tbwrap"><table className="tb"><thead><tr><th>Loja</th><th>Endereço do catálogo</th><th>Catálogo</th><th>CRM</th><th>Hospedagem até</th></tr></thead>
          <tbody>{orgs.map((o) => <tr key={o.id} className="r" onClick={() => setOpen(o.id)}><td><b>{o.name}</b></td><td><code>/{o.slug}</code></td><td>{o.catalog_active ? <span className="chip ok">Ativo</span> : <span className="chip n">Desligado</span>}</td><td>{o.crm_active ? <span className="chip ok">{PLANO[o.crm_plan || ''] || 'Ativo'}</span> : <span className="chip n">Sem CRM</span>}</td><td>{o.hosting_until ? dataBR(o.hosting_until) : 'Sem prazo'}</td></tr>)}</tbody></table></div>
      )}
      {creating && <NewOrg onClose={() => setCreating(false)} onDone={(id) => { setCreating(false); setOpen(id); }} />}
    </div>
  );
}

function NewOrg({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const db = useDb();
  const [f, setF] = useState({ name: '', slug: '', whatsapp: '', lead_id: '' });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!f.name.trim()) { toast('Informe o nome da loja.', 'erro'); return; }
    const slug = slugify(f.slug || f.name);
    if (slug.length < 2) { toast('O endereço precisa ter pelo menos 2 letras ou números.', 'erro'); return; }
    setBusy(true);
    const r = await insertRow<Org>('client_orgs', { name: f.name.trim(), slug, whatsapp: f.whatsapp.trim(), lead_id: f.lead_id || null, catalog_active: true });
    setBusy(false);
    if (r) { toast('Loja cadastrada.'); onDone(r.id); }
  };
  return (
    <Modal title="Nova loja" onClose={onClose} foot={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn pri" disabled={busy} onClick={save}>Cadastrar</button></>}>
      <Field label="Nome da loja *"><input value={f.name} autoFocus onChange={(e) => setF({ ...f, name: e.target.value, slug: f.slug || '' })} placeholder="Aranha Automóveis" /></Field>
      <Field label="Endereço do catálogo" hint={`Fica: /${slugify(f.slug || f.name) || 'nome-da-loja'}`}><input value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value })} placeholder="aranha-automoveis" /></Field>
      <Field label="WhatsApp da loja"><input value={f.whatsapp} onChange={(e) => setF({ ...f, whatsapp: e.target.value })} inputMode="tel" /></Field>
      <Field label="Lead de origem"><select value={f.lead_id} onChange={(e) => setF({ ...f, lead_id: e.target.value })}><option value="">Nenhum</option>{db.leads.map((l) => <option key={l.id} value={l.id}>{l.empresa}</option>)}</select></Field>
    </Modal>
  );
}

function OrgDetail({ org, owner, onBack }: { org: Org; owner: boolean; onBack: () => void }) {
  const [login, setLogin] = useState(false);
  const [members, setMembers] = useState<{ user_id: string; name: string }[]>([]);
  useEffect(() => { void sb().from('client_members').select('user_id,name').eq('org_id', org.id).then(({ data }) => setMembers((data as never) || [])); }, [org.id, login]);
  const patch = async (p: Partial<Org>, msg: string) => { if (await updateRow('client_orgs', org.id, p)) toast(msg); };
  return (
    <div className="stack">
      <button className="back" onClick={onBack}><Ico n="arrow" s={14} /> Clientes</button>
      <div className="ph"><div><h1>{org.name}</h1><p>Catálogo em <code>/{org.slug}</code> · {members.length ? `${members.length} login(s) da loja` : 'sem login da loja ainda'}</p></div>
        {owner && <button className="btn" onClick={() => setLogin(true)}><Ico n="key" s={15} /> Criar login da loja</button>}</div>
      <div className="card">
        <div className="g2">
          <label className="check"><input type="checkbox" disabled={!owner} checked={org.catalog_active} onChange={(e) => patch({ catalog_active: e.target.checked }, e.target.checked ? 'Catálogo ligado.' : 'Catálogo desligado: o site sai do ar e o lojista perde o painel.')} /><span><b>Site de catálogo ativo</b><small>Desligar tira o site do ar. Os veículos continuam guardados.</small></span></label>
          <Field label="Hospedagem paga até"><input type="date" disabled={!owner} value={org.hosting_until || ''} onChange={(e) => patch({ hosting_until: e.target.value || null }, 'Prazo da hospedagem salvo.')} /></Field>
          <label className="check"><input type="checkbox" disabled={!owner} checked={org.crm_active} onChange={(e) => patch({ crm_active: e.target.checked, crm_plan: org.crm_plan || 'profissional' }, e.target.checked ? 'CRM ativado para a loja.' : 'CRM cancelado. O painel de veículos continua funcionando.')} /><span><b>CRM contratado</b><small>Com CRM a loja vê os contatos que chegam pelo site. Sem CRM, só o painel de veículos.</small></span></label>
          <Field label="Plano do CRM"><select disabled={!owner || !org.crm_active} value={org.crm_plan || 'profissional'} onChange={(e) => patch({ crm_plan: e.target.value as Org['crm_plan'] }, 'Plano atualizado.')}>{Object.entries(PLANO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        </div>
        {!owner && <small className="mut">Só o admin geral muda catálogo, CRM e hospedagem.</small>}
      </div>
      <VehiclePanel orgId={org.id} withInquiries={org.crm_active} admin />
      {login && <ClientLogin org={org} onClose={() => setLogin(false)} />}
    </div>
  );
}

function ClientLogin({ org, onClose }: { org: Org; onClose: () => void }) {
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!f.email.includes('@')) { toast('Use o e-mail da loja (o lojista entra com e-mail completo).', 'erro'); return; }
    if (f.password.length < 8) { toast('A senha precisa ter pelo menos 8 caracteres.', 'erro'); return; }
    setBusy(true);
    const id = await rpc<string>('admin_create_client_user', { p_email: f.email, p_password: f.password, p_name: f.name || org.name, p_org: org.id });
    setBusy(false);
    if (id) { toast('Login da loja criado. Passe o e-mail e a senha para o lojista.'); onClose(); }
  };
  return (
    <Modal title={`Login da loja: ${org.name}`} onClose={onClose} foot={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn pri" disabled={busy} onClick={save}>Criar login</button></>}>
      <p className="mut">O lojista entra no mesmo app e vê só o painel de veículos da própria loja. Ele nunca vê leads, finanças ou outras lojas.</p>
      <Field label="Nome"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Ex.: Carlos (Aranha)" /></Field>
      <Field label="E-mail *"><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="off" /></Field>
      <Field label="Senha inicial *" hint="Mínimo de 8 caracteres."><input type="text" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" /></Field>
    </Modal>
  );
}

/* ---------------- painel de veículos (admin e lojista) ---------------- */
export function VehiclePanel({ orgId, withInquiries, admin }: { orgId: string; withInquiries: boolean; admin?: boolean }) {
  const [vs, setVs] = useState<Vehicle[] | null>(null);
  const [inq, setInq] = useState<Inquiry[]>([]);
  const [edit, setEdit] = useState<Partial<Vehicle> | null>(null);
  const [filtro, setFiltro] = useState<'todos' | Vehicle['status']>('todos');
  const load = async () => {
    const { data, error } = await sb().from('vehicles').select('*').eq('org_id', orgId).order('updated_at', { ascending: false });
    if (error) { toast(errMsg(error), 'erro'); setVs([]); return; }
    setVs((data as Vehicle[]) || []);
    if (withInquiries) { const r = await sb().from('vehicle_inquiries').select('*').eq('org_id', orgId).order('created_at', { ascending: false }).limit(50); setInq((r.data as Inquiry[]) || []); } else setInq([]);
  };
  useEffect(() => { void load(); }, [orgId, withInquiries]); // eslint-disable-line
  const setStatus = async (v: Vehicle, status: Vehicle['status']) => {
    const { error } = await sb().from('vehicles').update({ status }).eq('id', v.id);
    if (error) { toast(errMsg(error), 'erro'); return; }
    toast(status === 'vendido' ? 'Marcado como vendido: saiu do site e continua aqui no painel.' : status === 'oculto' ? 'Escondido do site.' : 'Publicado no site.');
    void load();
  };
  const list = (vs || []).filter((v) => filtro === 'todos' || v.status === filtro);
  const count = (s: Vehicle['status']) => (vs || []).filter((v) => v.status === s).length;
  return (
    <>
      <div className="card">
        <div className="row-between"><h3 className="h2">Veículos</h3><button className="btn pri sm" onClick={() => setEdit({ status: 'disponivel', fotos: [] })}><Ico n="plus" s={14} /> Adicionar veículo</button></div>
        <div className="kfilter" role="tablist">
          {(['todos', 'disponivel', 'oculto', 'vendido'] as const).map((k) => <button key={k} className={'kf' + (filtro === k ? ' on' : '')} onClick={() => setFiltro(k)}>{k === 'todos' ? `Todos (${(vs || []).length})` : `${STATUS[k].label} (${count(k)})`}</button>)}
        </div>
        {vs === null ? <div className="center-pad">Carregando…</div> : !list.length ? <Empty icon="build" title="Nenhum veículo aqui" text={filtro === 'todos' ? 'Adicione o primeiro veículo: ele aparece no site na hora.' : 'Nada com esse status.'} /> : (
          <div className="cargrid">
            {list.map((v) => (
              <div key={v.id} className={'vcard' + (v.status !== 'disponivel' ? ' off' : '')}>
                <div className="vimg">{v.fotos[0] ? <img src={fotoUrl(v.fotos[0])} alt={`${v.marca} ${v.modelo}`} loading="lazy" /> : <Ico n="image" s={28} />}<span className={'chip ' + STATUS[v.status].tone}>{STATUS[v.status].label}</span></div>
                <b>{v.marca} {v.modelo} {v.versao}</b>
                <small className="mut">{[v.ano_fab && v.ano_mod ? `${v.ano_fab}/${v.ano_mod}` : v.ano_mod, v.km != null ? `${v.km.toLocaleString('pt-BR')} km` : '', v.cambio].filter(Boolean).join(' · ')}</small>
                <b className="vprice">{v.preco_cents ? reais(v.preco_cents) : 'Preço a consultar'}</b>
                {v.status === 'vendido' && v.sold_at && <small className="mut">Vendido em {dataBR(v.sold_at)}</small>}
                <div className="vacts">
                  <button className="btn sm" onClick={() => setEdit(v)}><Ico n="edit" s={13} /> Editar</button>
                  {v.status === 'disponivel' && <><button className="btn sm" onClick={() => setStatus(v, 'vendido')}><Ico n="check" s={13} /> Vendido</button><button className="btn sm gh" onClick={() => setStatus(v, 'oculto')}>Esconder</button></>}
                  {v.status !== 'disponivel' && <button className="btn sm" onClick={() => setStatus(v, 'disponivel')}><Ico n="refresh" s={13} /> Republicar</button>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      {withInquiries ? (
        <div className="card">
          <h3 className="h2">Contatos pelo site</h3>
          {!inq.length ? <small className="mut">Nenhum contato ainda.</small> : <div className="tbwrap"><table className="tb"><thead><tr><th>Quando</th><th>Nome</th><th>WhatsApp</th><th>Veículo</th><th>Mensagem</th></tr></thead><tbody>{inq.map((q) => { const v = (vs || []).find((x) => x.id === q.vehicle_id); return <tr key={q.id}><td>{dataHoraBR(q.created_at)}</td><td>{q.nome}</td><td>{q.whatsapp ? <a href={`https://wa.me/55${q.whatsapp.replace(/\D/g, '')}`} target="_blank" rel="noreferrer">{q.whatsapp}</a> : '—'}</td><td>{v ? `${v.marca} ${v.modelo}` : '—'}</td><td>{q.mensagem || '—'}</td></tr>; })}</tbody></table></div>}
        </div>
      ) : !admin ? <div className="card"><small className="mut">Os contatos que chegam pelo site aparecem aqui quando a loja tem o CRM da Code Labs.</small></div> : null}
      {edit && <VehicleForm orgId={orgId} v={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void load(); }} />}
    </>
  );
}

function VehicleForm({ orgId, v, onClose, onSaved }: { orgId: string; v: Partial<Vehicle>; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ marca: v.marca || '', modelo: v.modelo || '', versao: v.versao || '', ano_fab: v.ano_fab?.toString() || '', ano_mod: v.ano_mod?.toString() || '', km: v.km?.toString() || '', cambio: v.cambio || '', combustivel: v.combustivel || '', cor: v.cor || '', preco: v.preco_cents ? centsToInput(v.preco_cents) : '', descricao: v.descricao || '', destaque: !!v.destaque, status: v.status || 'disponivel' });
  const [fotos, setFotos] = useState<string[]>(v.fotos || []);
  const [busy, setBusy] = useState(false);
  const up = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    const out = [...fotos];
    for (const file of Array.from(files).slice(0, 12)) {
      if (!file.type.startsWith('image/')) { toast(`"${file.name}" não é uma imagem.`, 'erro'); continue; }
      if (file.size > 8 * 1024 * 1024) { toast(`"${file.name}" passa de 8 MB.`, 'erro'); continue; }
      const path = `${orgId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${(file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '')}`;
      const { error } = await sb().storage.from('veiculos').upload(path, file, { contentType: file.type, upsert: false });
      if (error) { toast('Não foi possível enviar a foto: ' + errMsg(error), 'erro'); continue; }
      out.push(path);
    }
    setFotos(out); setBusy(false);
  };
  const num = (s: string) => (s.trim() ? Math.max(0, parseInt(s.replace(/\D/g, ''), 10) || 0) : null);
  const save = async () => {
    if (!f.modelo.trim()) { toast('Informe o modelo.', 'erro'); return; }
    setBusy(true);
    const row = { org_id: orgId, marca: f.marca.trim(), modelo: f.modelo.trim(), versao: f.versao.trim(), ano_fab: num(f.ano_fab), ano_mod: num(f.ano_mod), km: num(f.km), cambio: f.cambio, combustivel: f.combustivel, cor: f.cor.trim(), preco_cents: f.preco.trim() ? toCents(f.preco) : null, descricao: f.descricao.trim(), destaque: f.destaque, status: f.status, fotos };
    const { error } = v.id ? await sb().from('vehicles').update(row).eq('id', v.id) : await sb().from('vehicles').insert(row);
    setBusy(false);
    if (error) { toast(errMsg(error), 'erro'); return; }
    toast(v.id ? 'Veículo atualizado. O site já mostra a mudança.' : 'Veículo adicionado ao site.');
    onSaved();
  };
  const move = (i: number, d: number) => { const a = [...fotos]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; setFotos(a); };
  return (
    <Modal wide title={v.id ? `Editar ${v.marca || ''} ${v.modelo || ''}` : 'Adicionar veículo'} onClose={onClose} foot={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn pri" disabled={busy} onClick={save}>{busy ? 'Salvando…' : 'Salvar'}</button></>}>
      <div className="g3">
        <Field label="Marca"><input value={f.marca} onChange={(e) => setF({ ...f, marca: e.target.value })} placeholder="Volkswagen" /></Field>
        <Field label="Modelo *"><input value={f.modelo} onChange={(e) => setF({ ...f, modelo: e.target.value })} placeholder="T-Cross" autoFocus /></Field>
        <Field label="Versão"><input value={f.versao} onChange={(e) => setF({ ...f, versao: e.target.value })} placeholder="Highline 1.4 TSI" /></Field>
        <Field label="Ano de fabricação"><input inputMode="numeric" value={f.ano_fab} onChange={(e) => setF({ ...f, ano_fab: e.target.value })} /></Field>
        <Field label="Ano do modelo"><input inputMode="numeric" value={f.ano_mod} onChange={(e) => setF({ ...f, ano_mod: e.target.value })} /></Field>
        <Field label="Quilometragem"><input inputMode="numeric" value={f.km} onChange={(e) => setF({ ...f, km: e.target.value })} /></Field>
        <Field label="Câmbio"><select value={f.cambio} onChange={(e) => setF({ ...f, cambio: e.target.value })}><option value="">—</option><option>Manual</option><option>Automático</option><option>CVT</option></select></Field>
        <Field label="Combustível"><select value={f.combustivel} onChange={(e) => setF({ ...f, combustivel: e.target.value })}><option value="">—</option><option>Flex</option><option>Gasolina</option><option>Diesel</option><option>Híbrido</option><option>Elétrico</option></select></Field>
        <Field label="Cor"><input value={f.cor} onChange={(e) => setF({ ...f, cor: e.target.value })} /></Field>
        <Field label="Preço (R$)"><input inputMode="decimal" value={f.preco} onChange={(e) => setF({ ...f, preco: e.target.value })} placeholder="Deixe vazio para 'a consultar'" /></Field>
        <Field label="Situação"><select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as Vehicle['status'] })}><option value="disponivel">No site</option><option value="oculto">Escondido</option><option value="vendido">Vendido</option></select></Field>
        <label className="check"><input type="checkbox" checked={f.destaque} onChange={(e) => setF({ ...f, destaque: e.target.checked })} /><span><b>Destaque</b><small>Aparece primeiro no site.</small></span></label>
      </div>
      <Field label="Descrição"><textarea value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></Field>
      <Field label="Fotos" hint="A primeira foto é a capa. Até 8 MB cada.">
        <div className="fotos">
          {fotos.map((p, i) => <div key={p} className="foto"><img src={fotoUrl(p)} alt={`Foto ${i + 1}`} /><div><button className="ib" aria-label="Mover para a esquerda" onClick={() => move(i, -1)}>‹</button><button className="ib" aria-label="Remover foto" onClick={() => setFotos(fotos.filter((x) => x !== p))}><Ico n="x" s={13} /></button><button className="ib" aria-label="Mover para a direita" onClick={() => move(i, 1)}>›</button></div></div>)}
          <label className="foto add"><input type="file" accept="image/*" multiple onChange={(e) => { void up(e.target.files); e.target.value = ''; }} /><Ico n="plus" s={20} /><small>{busy ? 'Enviando…' : 'Adicionar'}</small></label>
        </div>
      </Field>
    </Modal>
  );
}

/* ---------------- app do lojista ---------------- */
export function ClientApp({ client }: { client: ClientCtx }) {
  useEffect(() => { const t = setInterval(() => void refreshClient(), 60000); return () => clearInterval(t); }, []);
  const org = client.org;
  const ativo = !!org && org.catalog_active && (!org.hosting_until || org.hosting_until >= new Date().toISOString().slice(0, 10));
  return (
    <div className="clientapp">
      <header className="cl-h"><Logo size={22} chev="var(--chev-dark)" ink="#fff" /><div><b>{org?.name || 'Sua loja'}</b><small>Painel de veículos</small></div><button className="btn sm" onClick={() => { if (confirm('Sair do painel neste aparelho?')) void signOut(); }}><Ico n="logout" s={14} /> Sair</button></header>
      <main className="cl-main stack">
        {!org || !ativo ? <div className="card"><h3 className="h2">Painel indisponível</h3><p>O site de catálogo da loja está desligado ou a hospedagem venceu. Fale com a Code Labs para reativar. Seus veículos continuam guardados.</p></div>
          : <VehiclePanel orgId={org.id} withInquiries={org.crm_active} />}
      </main>
    </div>
  );
}

/** Mantém o cache de lojas certo depois de criar um login (o servidor não manda evento disso). */
export const reloadOrgs = () => reload('client_orgs');
