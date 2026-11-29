import SimCRM from './SimCRM';
import { useNav } from '../App';
import React, { useEffect, useMemo, useState } from 'react';
import { Empty, Field } from '../components';
import { CLoader, Ico, Logo } from '../icons';
import { toast, useDb } from '../lib/store';
import { useAuth } from '../lib/auth';
import { errMsg, sb } from '../lib/supa';
import { brl, MONTHS, pct, uid } from '../lib/util';

type Linha = { id: string; nome: string; valor: number };
type Socio = { id: string; nome: string; pct: number };
type Sim = { projetos: Linha[]; custos: Linha[]; impostoPct: number; caixaPct: number; socios: Socio[] };
type Row = { id: string; name: string; data: Sim; updated_at: string };
type Repasse = { id: string; nome: string; pct: number }[];

const COLORS = ['#7e3bed', '#1f9d6b', '#3b82f6', '#d946a8', '#ff7a1a', '#0ea5a4'];
const parse = (s: string) => Number(String(s).replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.')) || 0;

function calc(s: Sim) {
  const fat = s.projetos.reduce((a, p) => a + (p.valor || 0), 0);
  const imp = fat * (s.impostoPct || 0) / 100;
  const cus = s.custos.reduce((a, c) => a + (c.valor || 0), 0);
  const lucro = fat - imp - cus;
  const pos = Math.max(0, lucro);
  const caixa = pos * (s.caixaPct || 0) / 100;
  const dist = pos - caixa;
  const somaPct = s.socios.reduce((a, x) => a + (x.pct || 0), 0);
  const socios = s.socios.map((x) => ({ ...x, valor: dist * (x.pct || 0) / 100 }));
  const porProjeto = s.projetos.map((p) => {
    const share = fat ? p.valor / fat : 0;
    const liq = Math.max(0, p.valor - p.valor * s.impostoPct / 100 - cus * share);
    const cx = liq * s.caixaPct / 100;
    return { ...p, liq, caixa: cx, socios: s.socios.map((x) => (liq - cx) * x.pct / 100) };
  });
  return { fat, imp, cus, lucro, caixa, dist, socios, somaPct, porProjeto };
}

function Donut({ parts, size = 220 }: { parts: { label: string; value: number; color: string }[]; size?: number }) {
  const total = parts.reduce((a, p) => a + Math.max(0, p.value), 0);
  const r = size / 2 - 22, c = 2 * Math.PI * r;
  let off = 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="donut">
      <circle cx={size / 2} cy={size / 2} r={r} className="rg-bg" strokeWidth="30" />
      {total > 0 && parts.filter((p) => p.value > 0).map((p) => { const L = (c * p.value) / total; const el = <circle key={p.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth="30" strokeDasharray={`${Math.max(0, L - 2)} ${c}`} strokeDashoffset={-off} transform={`rotate(-90 ${size / 2} ${size / 2})`} />; off += L; return el; })}
      <text x="50%" y="47%" textAnchor="middle" className="rg-l">faturamento</text>
      <text x="50%" y="58%" textAnchor="middle" className="rg-n sm">{brl(total)}</text>
    </svg>
  );
}

function Money({ v, set, ph }: { v: number; set: (n: number) => void; ph?: string }) {
  const [t, setT] = useState(v ? v.toLocaleString('pt-BR') : '');
  useEffect(() => { if (parse(t) !== v) setT(v ? v.toLocaleString('pt-BR') : ''); }, [v]); // eslint-disable-line
  return <div className="money"><span>R$</span><input inputMode="decimal" value={t} placeholder={ph || '0'} onChange={(e) => { setT(e.target.value); set(parse(e.target.value)); }} /></div>;
}

function Lines({ title, items, set, ph }: { title: string; items: Linha[]; set: (l: Linha[]) => void; ph: string }) {
  return (
    <div className="lines">
      <div className="ln-h"><b>{title}</b><button className="btn sm" onClick={() => set([...items, { id: uid(), nome: '', valor: 0 }])}><Ico n="plus" s={14} /> Adicionar</button></div>
      {items.length ? items.map((it, i) => (
        <div key={it.id} className="ln">
          <input className="inp" value={it.nome} placeholder={ph} onChange={(e) => set(items.map((x, k) => (k === i ? { ...x, nome: e.target.value } : x)))} />
          <Money v={it.valor} set={(n) => set(items.map((x, k) => (k === i ? { ...x, valor: n } : x)))} />
          <button className="ib" onClick={() => set(items.filter((_, k) => k !== i))} aria-label="Remover"><Ico n="trash" s={15} /></button>
        </div>
      )) : <p className="mut" style={{ fontSize: 13 }}>Nada adicionado.</p>}
    </div>
  );
}

function Divisao() {
  const db = useDb();
  const { profile: me } = useAuth();
  const owner = me?.role === 'owner';
  const partners = db.team.filter((p) => (p.role === 'owner' || p.role === 'admin') && p.active && !p.hidden);
  const blank = (): Sim => ({ projetos: [], custos: [], impostoPct: 6, caixaPct: 20, socios: (partners.length ? partners : [{ id: 'a', name: me?.name || 'Sócio 1' }]).map((p, _i, a) => ({ id: p.id, nome: p.name.split(' ')[0], pct: Math.round(100 / a.length) })) });
  const [rows, setRows] = useState<Row[] | null>(null);
  const [cur, setCur] = useState<string | null>(null);
  const [name, setName] = useState(`${MONTHS[new Date().getMonth()].replace(/^./, (c) => c.toUpperCase())} de ${new Date().getFullYear()}`);
  const [s, setS] = useState<Sim>(blank);
  const [dirty, setDirty] = useState(false);
  const [present, setPresent] = useState(false);
  const [repasse, setRepasse] = useState<Repasse>([]);
  const [repDirty, setRepDirty] = useState(false);

  const load = async () => {
    const { data, error } = await sb().from('simulations').select('*').order('updated_at', { ascending: false });
    if (error) { toast(errMsg(error), 'erro'); setRows([]); return; }
    setRows(data as Row[]);
    if (!cur && data.length) { const r = data[0] as Row; setCur(r.id); setName(r.name); setS(r.data); }
  };
  useEffect(() => { void load(); }, []); // eslint-disable-line
  useEffect(() => { if (!cur && !dirty && partners.length) setS(blank()); }, [partners.length]); // eslint-disable-line
  useEffect(() => { if (!owner) return; void sb().from('owner_private').select('data').eq('key', 'repasse').maybeSingle().then(({ data }) => { if (data) setRepasse((data.data as { itens: Repasse }).itens || []); }); }, [owner]);

  const upd = (p: Partial<Sim>) => { setS((x) => ({ ...x, ...p })); setDirty(true); };
  const r = useMemo(() => calc(s), [s]);
  const ownerSocio = r.socios.find((x) => x.id === me?.id);

  const save = async (asNew = false) => {
    const row = { name: name.trim() || 'Simulação', data: s, updated_at: new Date().toISOString() };
    const q = cur && !asNew ? sb().from('simulations').update(row).eq('id', cur).select().single() : sb().from('simulations').insert(row).select().single();
    const { data, error } = await q;
    if (error) { toast(errMsg(error), 'erro'); return; }
    setCur((data as Row).id); setDirty(false); toast('Simulação salva.'); void load();
  };
  const del = async () => {
    if (!cur || !confirm('Apagar esta simulação?')) return;
    const { error } = await sb().from('simulations').delete().eq('id', cur);
    if (error) { toast(errMsg(error), 'erro'); return; }
    setCur(null); setS(blank()); setDirty(false); void load();
  };
  const saveRepasse = async () => {
    const { error } = await sb().from('owner_private').upsert({ key: 'repasse', data: { itens: repasse }, updated_at: new Date().toISOString() });
    if (error) toast(errMsg(error), 'erro'); else { setRepDirty(false); toast('Repasse salvo. Só você vê isso.'); }
  };
  const setPct = (i: number, v: number) => {
    const socios = s.socios.map((x) => ({ ...x }));
    socios[i].pct = Math.max(0, Math.min(100, Math.round(v)));
    if (socios.length === 2) socios[1 - i].pct = 100 - socios[i].pct;
    upd({ socios });
  };
  const parts = [{ label: 'Impostos', value: r.imp, color: '#8a8794' }, { label: 'Custos', value: r.cus, color: '#e5484d' }, { label: 'Caixa da empresa', value: r.caixa, color: '#e0a100' }, ...r.socios.map((x, i) => ({ label: x.nome, value: x.valor, color: COLORS[i % COLORS.length] }))];

  if (!rows) return <div style={{ display: 'grid', placeItems: 'center', height: 300 }}><CLoader size={40} /></div>;

  return (
    <>
      <div className="ph">
        <div><h2 className="h2">Divisão de lucro</h2><p>Coloque o faturamento e os custos do mês e veja quanto fica para o caixa e para cada sócio.</p></div>
        <div className="acts">
          <select className="inp" style={{ width: 220 }} value={cur || ''} onChange={(e) => { const x = rows.find((y) => y.id === e.target.value); if (x) { setCur(x.id); setName(x.name); setS(x.data); setDirty(false); } else { setCur(null); setS(blank()); setDirty(false); } }}>
            <option value="">+ Nova simulação</option>{rows.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <button className="btn" onClick={() => setPresent(true)}><Ico n="present" s={16} /> Apresentar</button>
          <button className="btn pri" onClick={() => void save()} disabled={!dirty && !!cur}><Ico n="check" s={16} /> {dirty ? 'Salvar' : 'Salvo'}</button>
        </div>
      </div>

      <div className="simgrid">
        <div className="card simin">
          <Field label="Nome da simulação"><input value={name} onChange={(e) => { setName(e.target.value); setDirty(true); }} /></Field>
          <Lines title="Entradas (projetos e serviços do mês)" items={s.projetos} set={(projetos) => upd({ projetos })} ph="Ex.: Site da Bilica Veículos" />
          <Lines title="Custos do mês" items={s.custos} set={(custos) => upd({ custos })} ph="Ex.: Hospedagem, domínio, ferramentas" />
          <div className="grid2">
            <Field label={`Impostos: ${pct(s.impostoPct)}`} hint="Simples Nacional costuma ficar entre 6% e 15%. Confirme com o contador."><input type="range" min={0} max={30} step={0.5} value={s.impostoPct} onChange={(e) => upd({ impostoPct: Number(e.target.value) })} /></Field>
            <Field label={`Caixa da empresa: ${pct(s.caixaPct)}`} hint="Parte do lucro que fica guardada para a empresa."><input type="range" min={0} max={80} step={1} value={s.caixaPct} onChange={(e) => upd({ caixaPct: Number(e.target.value) })} /></Field>
          </div>
          <div className="lines">
            <div className="ln-h"><b>Sócios e porcentagens</b>{s.socios.length > 2 || r.somaPct !== 100 ? <span className={'chip ' + (r.somaPct === 100 ? 'g' : 'r')}>Soma: {r.somaPct}%</span> : null}</div>
            {s.socios.map((x, i) => (
              <div key={x.id} className="socio">
                <i style={{ background: COLORS[i % COLORS.length] }} />
                <input className="inp" value={x.nome} onChange={(e) => upd({ socios: s.socios.map((y, k) => (k === i ? { ...y, nome: e.target.value } : y)) })} />
                <input type="range" min={0} max={100} value={x.pct} onChange={(e) => setPct(i, Number(e.target.value))} />
                <div className="pctin"><input inputMode="numeric" value={x.pct} onChange={(e) => setPct(i, Number(e.target.value.replace(/\D/g, '')))} />%</div>
              </div>
            ))}
          </div>
          {cur && <button className="btn sm bad" style={{ alignSelf: 'flex-start' }} onClick={() => void del()}><Ico n="trash" s={14} /> Apagar simulação</button>}
        </div>

        <div className="simout">
          <div className="card simres">
            <Donut parts={parts} />
            <div className="legend">{parts.map((p) => <div key={p.label}><i style={{ background: p.color }} /><span>{p.label}</span><b>{brl(p.value)}</b><em>{r.fat ? pct((p.value / r.fat) * 100, 1) : '—'}</em></div>)}</div>
          </div>
          <div className="kpis k3">
            <div className="card kpi"><small>Faturamento</small><b>{brl(r.fat)}</b><em>{s.projetos.length} entrada(s)</em></div>
            <div className="card kpi"><small>Lucro depois de impostos e custos</small><b style={{ color: r.lucro < 0 ? 'var(--bad)' : undefined }}>{brl(r.lucro)}</b><em>{r.lucro < 0 ? 'prejuízo: nada para dividir' : `${brl(r.caixa)} ficam no caixa`}</em></div>
            <div className="card kpi"><small>Para dividir entre os sócios</small><b>{brl(r.dist)}</b><em>{r.somaPct !== 100 ? 'ajuste as porcentagens para somar 100%' : 'já descontado o caixa'}</em></div>
          </div>
          <div className="socards">{r.socios.map((x, i) => <div key={x.id} className="card socard" style={{ '--c': COLORS[i % COLORS.length] } as React.CSSProperties}><small>{x.nome} · {x.pct}%</small><b>{brl(x.valor)}</b><em>no mês</em></div>)}</div>
          {r.porProjeto.length > 0 && (
            <div className="card" style={{ padding: 0 }}>
              <h3 style={{ padding: '16px 18px 0' }}><Ico n="list" s={18} /> Por projeto</h3>
              <div style={{ overflowX: 'auto' }}><table className="tb"><thead><tr><th>Projeto</th><th>Valor</th><th>Líquido</th><th>Caixa</th>{s.socios.map((x) => <th key={x.id}>{x.nome}</th>)}</tr></thead>
                <tbody>{r.porProjeto.map((p) => <tr key={p.id}><td><b>{p.nome || 'Sem nome'}</b></td><td>{brl(p.valor)}</td><td>{brl(p.liq)}</td><td>{brl(p.caixa)}</td>{p.socios.map((v, i) => <td key={i}>{brl(v)}</td>)}</tr>)}</tbody></table></div>
            </div>
          )}
          {owner && ownerSocio && (
            <div className="card private">
              <h3><Ico n="lock" s={18} /> Repasse da minha parte<em>só você vê</em></h3>
              <p className="mut" style={{ margin: '6px 0 12px' }}>Divida a <b>sua</b> parte ({brl(ownerSocio.valor)}) com quem te ajuda. Isso sai só da sua parte e não aparece na simulação nem no modo apresentação.</p>
              {repasse.map((x, i) => (
                <div key={x.id} className="socio">
                  <input className="inp" value={x.nome} placeholder="Nome" onChange={(e) => { setRepasse(repasse.map((y, k) => (k === i ? { ...y, nome: e.target.value } : y))); setRepDirty(true); }} />
                  <input type="range" min={0} max={100} value={x.pct} onChange={(e) => { setRepasse(repasse.map((y, k) => (k === i ? { ...y, pct: Number(e.target.value) } : y))); setRepDirty(true); }} />
                  <div className="pctin"><b>{x.pct}%</b></div>
                  <b style={{ minWidth: 110, textAlign: 'right' }}>{brl(ownerSocio.valor * x.pct / 100)}</b>
                  <button className="ib" onClick={() => { setRepasse(repasse.filter((_, k) => k !== i)); setRepDirty(true); }}><Ico n="trash" s={15} /></button>
                </div>
              ))}
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10, flexWrap: 'wrap' }}>
                <button className="btn sm" onClick={() => { setRepasse([...repasse, { id: uid(), nome: '', pct: 10 }]); setRepDirty(true); }}><Ico n="plus" s={14} /> Adicionar pessoa</button>
                {repDirty && <button className="btn sm pri" onClick={() => void saveRepasse()}>Salvar repasse</button>}
                <span className="mut" style={{ marginLeft: 'auto' }}>Fica com você: <b>{brl(ownerSocio.valor * Math.max(0, 100 - repasse.reduce((a, x) => a + x.pct, 0)) / 100)}</b></span>
              </div>
            </div>
          )}
        </div>
      </div>

      {present && (
        <div className="present" onClick={() => setPresent(false)}>
          <div className="pr-in" onClick={(e) => e.stopPropagation()}>
            <button className="ib pr-x" onClick={() => setPresent(false)} aria-label="Fechar"><Ico n="x" /></button>
            <Logo size={40} chev="var(--chev-dark)" ink="#fff" />
            <h2>{name}</h2>
            <div className="pr-top"><div><small>Faturamento</small><b>{brl(r.fat)}</b></div><div><small>Impostos + custos</small><b>{brl(r.imp + r.cus)}</b></div><div><small>Caixa da empresa</small><b>{brl(r.caixa)}</b></div></div>
            <div className="pr-soc">{r.socios.map((x, i) => <div key={x.id} style={{ '--c': COLORS[i % COLORS.length] } as React.CSSProperties}><small>{x.nome}</small><b>{brl(x.valor)}</b><em>{x.pct}% do lucro dividido</em></div>)}</div>
            {!s.projetos.length && <Empty icon="pie" title="Sem entradas" text="Adicione os projetos do mês para apresentar." />}
          </div>
        </div>
      )}
    </>
  );
}

/** Área de simulação: "Simular CRM" (oferta para cliente) e "Divisão de lucro" (sócios). */
export default function Simulation() {
  const { arg } = useNav();
  const [tab, setTab] = useState<'crm' | 'divisao'>(arg === 'divisao' ? 'divisao' : 'crm');
  return (
    <>
      <div className="ph" style={{ marginBottom: 10 }}><div><h1>Simulação</h1></div>
        <div className="seg tabs-lg" role="tablist"><button role="tab" aria-selected={tab === 'crm'} className={tab === 'crm' ? 'on' : ''} onClick={() => setTab('crm')}><Ico n="money" s={15} />Simular CRM</button><button role="tab" aria-selected={tab === 'divisao'} className={tab === 'divisao' ? 'on' : ''} onClick={() => setTab('divisao')}><Ico n="pie" s={15} />Divisão de lucro</button></div>
      </div>
      {tab === 'crm' ? <SimCRM /> : <Divisao />}
    </>
  );
}
