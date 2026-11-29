import React, { useEffect, useMemo, useState } from 'react';
import { Empty, Field, Modal } from '../components';
import { Ico } from '../icons';
import { useNav } from '../App';
import { toast, useDb } from '../lib/store';
import { useAuth } from '../lib/auth';
import { insertRow, setSetting, updateRow, useLive, useSetting } from '../lib/live';
import { centsToInput, reais, reaisCurto, toCents } from '../lib/money';
import { dataHoraBR } from '../lib/tz';
import { uid } from '../lib/util';
import {
  calcEstimate, calcStandard, DEFAULT_PRICES, INTEGRACOES, MODULOS, ND, mergePrices, pendencias, Q_DEFAULT, recommend, stdDefaults, suggestEstimate,
  type Estimate, type PlanId, type Prazo, type Prices, type Questionario, type StdInput,
} from '../lib/pricing';
import { defaultEtapas, type Opcao, type OfertaPublica } from '../lib/presentation';
import type { SimRow } from './Meetings';

type Kind = 'site' | 'site_crm' | 'crm' | 'custom';
const KIND_LABEL: Record<Kind, string> = { site: 'Só site', site_crm: 'Site + CRM', crm: 'Só CRM', custom: 'Sob medida' };

function Money({ v, set, label, hint }: { v: number; set: (c: number) => void; label: string; hint?: string }) {
  const [t, setT] = useState(centsToInput(v));
  useEffect(() => { if (toCents(t) !== v) setT(centsToInput(v)); }, [v]); // eslint-disable-line
  return <Field label={label} hint={hint}><div className="money"><span>R$</span><input inputMode="decimal" value={t} onChange={(e) => { setT(e.target.value); set(toCents(e.target.value)); }} /></div></Field>;
}

export default function SimCRM() {
  const db = useDb();
  const { profile: me } = useAuth();
  const { arg, clearArg, go } = useNav();
  const prices = mergePrices(useSetting<Partial<Prices> | null>('precos', null));
  const sims = useLive<SimRow & { inputs: Record<string, unknown>; internal: Record<string, unknown> }>('crm_simulations').rows;
  const [leadId, setLeadId] = useState('');
  const [meetingId, setMeetingId] = useState('');
  const [kind, setKind] = useState<Kind>('site_crm');
  const [std, setStd] = useState<StdInput>(() => stdDefaults(DEFAULT_PRICES));
  const [q, setQ] = useState<Questionario>(Q_DEFAULT);
  const [est, setEst] = useState<Estimate | null>(null);
  const [opcoes, setOpcoes] = useState<Opcao[]>([]);
  const [name, setName] = useState('');
  const [precosOpen, setPrecosOpen] = useState(false);
  useEffect(() => { if (arg?.startsWith('crm:')) { const [, l, m] = arg.split(':'); setLeadId(l || ''); setMeetingId(m || ''); clearArg(); } }, [arg]); // eslint-disable-line
  useEffect(() => { setStd((s) => ({ ...s, tipo: kind === 'custom' ? s.tipo : kind })); }, [kind]);
  const lead = db.leads.find((l) => l.id === leadId);
  const r = calcStandard(std, prices);
  const er = est ? calcEstimate(est, prices) : null;
  const rec = useMemo(() => recommend(q), [q]);
  const pend = pendencias(q);
  const history = sims.filter((s) => (leadId ? s.lead_id === leadId : true)).slice(0, 20);
  const setPrazo = (m: Prazo) => setStd({ ...std, meses: m, setupIncluso: prices.prazos[m].setup === 'incluso' });

  const opStd = (): Opcao => ({ nome: r.titulo, resumo: prices.prazos[std.meses as Prazo]?.texto && std.tipo !== 'site' ? prices.prazos[std.meses as Prazo].texto : 'Pagamento único', itens: r.itens, entrada: r.entrada, mensal: r.mensal, meses: r.meses, total: r.total, condicao: r.condicao });
  const opCustom = (): Opcao | null => er && est ? ({ nome: `Projeto sob medida${q.segmento ? ` · ${q.segmento}` : ''}`, resumo: `Entrega estimada em ${er.semanas[0]} a ${er.semanas[1]} semanas`, itens: est.modulos.map((m) => m.nome), entrada: er.entrada, mensal: er.mensal, meses: est.meses, total: er.total, condicao: `${est.meses} meses de suporte e hospedagem` }) : null;
  const addOption = (o: Opcao | null) => { if (!o) return; if (opcoes.some((x) => x.nome === o.nome && x.total === o.total)) { toast('Essa opção já está na proposta.'); return; } setOpcoes([...opcoes, o]); toast('Opção adicionada à proposta.'); };

  const save = async () => {
    const lista = opcoes.length ? opcoes : [kind === 'custom' ? opCustom() : opStd()].filter(Boolean) as Opcao[];
    if (!lista.length) { toast('Monte pelo menos uma opção.', 'erro'); return; }
    const principal = lista[0];
    const tipo: OfertaPublica['tipo'] = kind;
    const offer: OfertaPublica = {
      tipo, opcoes: lista.map((o, i) => ({ ...o, destaque: lista.length > 1 && i === 0 ? true : o.destaque })),
      etapas: kind === 'custom' && est ? est.etapas.filter((e) => e.horas > 0).map((e) => ({ nome: e.nome, prazo: '' })) : defaultEtapas(tipo),
      integracoes: kind === 'custom' ? q.integracoes.map((i) => INTEGRACOES.find((x) => x.id === i)?.nome || i) : [],
      modulos: kind === 'custom' && est ? est.modulos.map((m) => m.nome) : [],
    };
    const row = await insertRow<SimRow>('crm_simulations', {
      lead_id: leadId || null, kind, name: name.trim() || `${KIND_LABEL[kind]}${lead ? ` · ${lead.empresa}` : ''}`,
      inputs: kind === 'custom' ? { questionario: q } : { padrao: std },
      internal: kind === 'custom' && est && er ? { estimativa: est, resultado: er } : {},
      offer, upfront_cents: principal.entrada, monthly_cents: principal.mensal, months: principal.meses, total_cents: principal.total,
    });
    if (!row) return;
    toast(`Simulação salva (versão ${row.version}).`);
    if (meetingId) { await updateRow('meetings', meetingId, { simulation_id: row.id }); toast('Ligada à reunião. Gere a apresentação por lá.'); }
  };
  const carregar = (s: (typeof sims)[number]) => {
    setLeadId(s.lead_id || ''); setKind(s.kind as Kind); setName(s.name);
    const inp = s.inputs as { padrao?: StdInput; questionario?: Questionario };
    if (inp.padrao) setStd(inp.padrao);
    if (inp.questionario) { setQ(inp.questionario); const int = s.internal as { estimativa?: Estimate }; setEst(int.estimativa || suggestEstimate(inp.questionario, prices)); }
    setOpcoes(s.offer?.opcoes || []);
    toast(`Versão ${s.version} carregada. Salvar cria uma versão nova.`);
  };

  return (
    <>
      <div className="ph">
        <div><h2 className="h2">Simular CRM</h2><p>Monte a oferta, compare com os planos padrão e salve uma versão para o cliente.</p></div>
        <div className="acts">
          {meetingId && <button className="btn" onClick={() => go('reunioes', meetingId)}><Ico n="arrow" s={14} style={{ transform: 'rotate(180deg)' }} /> Voltar para a reunião</button>}
          {me?.role !== 'member' && <button className="btn" onClick={() => setPrecosOpen(true)}><Ico n="money" s={16} /> Preços padrão</button>}
          <button className="btn pri" onClick={() => void save()}><Ico n="check" s={16} /> Salvar versão</button>
        </div>
      </div>
      <div className="simgrid">
        <div className="card stack">
          <div className="grid2">
            <Field label="Cliente (lead)"><select value={leadId} onChange={(e) => setLeadId(e.target.value)}><option value="">Sem cliente (só simular)</option>{db.leads.map((l) => <option key={l.id} value={l.id}>{l.empresa}</option>)}</select></Field>
            <Field label="Nome desta simulação"><input value={name} onChange={(e) => setName(e.target.value)} placeholder={`${KIND_LABEL[kind]}${lead ? ` · ${lead.empresa}` : ''}`} /></Field>
          </div>
          <Field label="O que o cliente quer"><div className="seg wide">{(Object.keys(KIND_LABEL) as Kind[]).map((k) => <button key={k} className={kind === k ? 'on' : ''} onClick={() => { setKind(k); if (k === 'custom' && !est) setEst(suggestEstimate(q, prices)); }}>{KIND_LABEL[k]}</button>)}</div></Field>

          {kind !== 'custom' ? <>
            {kind !== 'crm' && <Money label={`${prices.site.nome} (pagamento único)`} v={std.sitePreco} set={(c) => setStd({ ...std, sitePreco: c })} hint={prices.site.itens.join(' · ')} />}
            {kind !== 'site' && <>
              <div className="plans">{(Object.keys(prices.planos) as PlanId[]).map((p) => <button key={p} className={'plan' + (std.plano === p ? ' on' : '')} onClick={() => setStd({ ...std, plano: p })}><b>{prices.planos[p].nome}</b><strong>{reaisCurto(prices.planos[p].mensal)}<small>/mês</small></strong><span>{prices.planos[p].itens.slice(0, 3).join(' · ')}</span></button>)}</div>
              <Field label="Prazo do contrato"><div className="seg">{([3, 6, 12] as Prazo[]).map((m) => <button key={m} className={std.meses === m ? 'on' : ''} onClick={() => setPrazo(m)}>{m} meses</button>)}</div></Field>
              <p className="mut small">{prices.prazos[std.meses as Prazo].texto}.</p>
              <div className="grid2">
                <label className="check"><input type="checkbox" checked={std.setupIncluso} onChange={(e) => setStd({ ...std, setupIncluso: e.target.checked })} /><span><b>Implantação inclusa</b><small>Desmarque para cobrar à parte.</small></span></label>
                {!std.setupIncluso && <Money label="Implantação" v={std.setup} set={(c) => setStd({ ...std, setup: c })} />}
              </div>
              <div className="grid2">
                <Field label={`Desconto na mensalidade: ${std.descontoMensalPct}%`}><input type="range" min={0} max={40} step={1} value={std.descontoMensalPct} onChange={(e) => setStd({ ...std, descontoMensalPct: Number(e.target.value) })} /></Field>
                <Money label="Desconto na entrada" v={std.descontoEntrada} set={(c) => setStd({ ...std, descontoEntrada: c })} />
              </div>
            </>}
            <div className="lines">
              <div className="ln-h"><b>Extras</b><button className="btn sm" onClick={() => setStd({ ...std, extras: [...std.extras, { id: uid(), nome: '', valor: 0, recorrente: false }] })}><Ico n="plus" s={14} /> Adicionar</button></div>
              {std.extras.map((x, i) => <div key={x.id} className="ln ln4"><input className="inp" value={x.nome} placeholder="Ex.: integração com WhatsApp" onChange={(e) => setStd({ ...std, extras: std.extras.map((y, k) => (k === i ? { ...y, nome: e.target.value } : y)) })} />
                <div className="money"><span>R$</span><input inputMode="decimal" defaultValue={centsToInput(x.valor)} onChange={(e) => setStd({ ...std, extras: std.extras.map((y, k) => (k === i ? { ...y, valor: toCents(e.target.value) } : y)) })} /></div>
                <label className="check sm"><input type="checkbox" checked={x.recorrente} onChange={(e) => setStd({ ...std, extras: std.extras.map((y, k) => (k === i ? { ...y, recorrente: e.target.checked } : y)) })} /><span>mensal</span></label>
                <button className="ib" aria-label="Remover extra" onClick={() => setStd({ ...std, extras: std.extras.filter((_, k) => k !== i) })}><Ico n="trash" s={15} /></button></div>)}
            </div>
          </> : <Questionnaire q={q} setQ={(nq) => { setQ(nq); }} onSuggest={() => setEst(suggestEstimate(q, prices))} />}
        </div>

        <div className="simout">
          {kind !== 'custom' ? (
            <div className="card stack">
              <h3><Ico n="money" s={18} /> {r.titulo}<em>{r.condicao}</em></h3>
              <table className="tb lines-tb"><tbody>{r.linhas.map((l, i) => <tr key={i}><td>{l.rotulo}</td><td className="mut">{l.tipo === 'mensal' ? 'por mês' : 'na entrada'}</td><td className="num">{reais(l.valor)}</td></tr>)}</tbody></table>
              <div className="totals">
                <div><small>Entrada</small><b>{reais(r.entrada)}</b></div>
                <div><small>Mensalidade</small><b>{reais(r.mensal)}</b></div>
                <div className="hl"><small>Total {r.meses ? `em ${r.meses} meses` : ''}</small><b>{reais(r.total)}</b></div>
              </div>
              <p className="mut small">Conta: {reais(r.entrada)}{r.meses ? ` + ${r.meses} × ${reais(r.mensal)}` : ''} = <b>{reais(r.total)}</b>{r.meses ? ', antes de cobranças extras.' : '.'}</p>
              <button className="btn" onClick={() => addOption(opStd())}><Ico n="plus" s={16} /> Adicionar como opção da proposta</button>
            </div>
          ) : (
            <>
              <div className={'card rec ' + (rec.padrao ? 'ok' : 'custom')}><Ico n={rec.padrao ? 'check' : 'build'} s={20} /><div><b>{rec.padrao ? 'Um plano padrão resolve' : 'Precisa de projeto sob medida'}</b><p>{rec.motivo}</p>
                {rec.padrao && rec.plano && <button className="btn sm" onClick={() => { setKind('site_crm'); setStd({ ...std, tipo: q.integracoes.includes('site') ? 'site_crm' : 'crm', plano: rec.plano! }); }}>Usar o {prices.planos[rec.plano].nome}</button>}</div></div>
              {est && er && <Estimator est={est} setEst={setEst} er={er} prices={prices} std={calcStandard({ ...std, tipo: 'crm', meses: est.meses, plano: rec.plano || 'completo', setupIncluso: prices.prazos[est.meses].setup === 'incluso' }, prices)} onAdd={() => addOption(opCustom())} pend={pend} q={q} />}
            </>
          )}
          <div className="card stack">
            <h3><Ico n="list" s={18} /> Opções da proposta<em>vão para a apresentação</em></h3>
            {opcoes.length ? opcoes.map((o, i) => <div key={i} className="optrow"><div><b>{o.nome}</b><small>{o.mensal ? `${reaisCurto(o.entrada)} + ${o.meses}× ${reaisCurto(o.mensal)}` : reaisCurto(o.entrada)} · total {reaisCurto(o.total)}</small></div><button className="ib" aria-label="Tirar da proposta" onClick={() => setOpcoes(opcoes.filter((_, k) => k !== i))}><Ico n="x" s={15} /></button></div>)
              : <p className="mut">Sem opções extras: ao salvar, vai a configuração atual.</p>}
          </div>
          <div className="card">
            <h3><Ico n="clock" s={18} /> Versões salvas{lead ? ` · ${lead.empresa}` : ''}</h3>
            {history.length ? <div className="list">{history.map((s) => <div key={s.id} className="li"><div className="t"><b>v{s.version} · {s.name}</b><span>{dataHoraBR(s.created_at)} · {reaisCurto(s.total_cents)}</span></div><button className="btn sm" onClick={() => carregar(s)}>Abrir</button></div>)}</div> : <Empty icon="clock" title="Nenhuma versão ainda" text="Cada vez que salvar, uma versão nova fica guardada com os valores daquele dia." />}
          </div>
        </div>
      </div>
      {precosOpen && <PricesModal p={prices} onClose={() => setPrecosOpen(false)} />}
    </>
  );
}

function Opt({ label, v, set, options }: { label: string; v: string; set: (s: string) => void; options: string[] }) {
  return <Field label={label}><select value={v} onChange={(e) => set(e.target.value)}><option value="">Escolha…</option>{options.map((o) => { const [val, lab] = o.split('|'); return <option key={val} value={val}>{lab || val}</option>; })}<option value={ND}>{ND}</option></select></Field>;
}
function Questionnaire({ q, setQ, onSuggest }: { q: Questionario; setQ: (q: Questionario) => void; onSuggest: () => void }) {
  const s = (k: keyof Questionario) => (v: string) => setQ({ ...q, [k]: v });
  const tog = (k: 'modulos' | 'integracoes' | 'relatorios', id: string) => setQ({ ...q, [k]: q[k].includes(id) ? q[k].filter((x) => x !== id) : [...q[k].filter((x) => x !== ND), id] });
  return (
    <div className="quest stack">
      <h4 className="sub">1. O negócio</h4>
      <div className="grid2">
        <Opt label="Segmento" v={q.segmento} set={s('segmento')} options={['Loja de veículos', 'Comércio', 'Serviços', 'Indústria', 'Saúde', 'Educação', 'Alimentação']} />
        <Opt label="Como faz hoje" v={q.processo} set={s('processo')} options={['Caderno ou papel', 'Planilhas', 'WhatsApp e memória', 'Outro sistema']} />
      </div>
      <Field label="Principal problema (com as palavras do cliente)"><input value={q.problema === ND ? '' : q.problema} onChange={(e) => s('problema')(e.target.value)} placeholder="Ex.: os vendedores esquecem de retornar os clientes" /></Field>
      <h4 className="sub">2. Equipe e uso</h4>
      <div className="grid3">
        <Opt label="Tamanho da equipe" v={q.equipe} set={s('equipe')} options={['1 a 3 pessoas', '4 a 10 pessoas', '11 a 30 pessoas', 'Mais de 30']} />
        <Opt label="Usuários do sistema" v={q.usuarios} set={s('usuarios')} options={['1', '2', '3', '5', '8', '10', '15', '25']} />
        <Opt label="Unidades / lojas" v={q.unidades} set={s('unidades')} options={['1', '2', '3', '5']} />
      </div>
      <h4 className="sub">3. O que o sistema precisa ter</h4>
      <div className="chips">{MODULOS.map((m) => <button key={m.id} className={'chip-t' + (q.modulos.includes(m.id) ? ' on' : '')} onClick={() => tog('modulos', m.id)} title={m.descricao}>{m.nome}{!m.padrao && <em>sob medida</em>}</button>)}
        <button className={'chip-t' + (q.modulos.includes(ND) ? ' on' : '')} onClick={() => setQ({ ...q, modulos: [ND] })}>{ND}</button></div>
      {(q.modulos.includes('permissoes') || q.modulos.includes('rel_vendedor')) && <Opt label="Permissões" v={q.permissoes} set={s('permissoes')} options={['Gerente vê tudo, vendedor vê só os seus', 'Por unidade', 'Por função']} />}
      <h4 className="sub">4. Dados e integrações</h4>
      <Opt label="Migração de dados" v={q.migracao} set={s('migracao')} options={['nao|Não precisa', 'planilha|Importar planilhas', 'sistema|Migrar de outro sistema']} />
      <div className="chips">{INTEGRACOES.map((x) => <button key={x.id} className={'chip-t' + (q.integracoes.includes(x.id) ? ' on' : '')} onClick={() => tog('integracoes', x.id)}>{x.nome}</button>)}
        <button className={'chip-t' + (q.integracoes.includes(ND) ? ' on' : '')} onClick={() => setQ({ ...q, integracoes: [ND] })}>{ND}</button></div>
      <div className="grid2">
        <Opt label="Automações (quantas)" v={q.automacoes} set={s('automacoes')} options={['0', '1', '2', '3', '5']} />
        <Opt label="Uso esperado" v={q.uso} set={s('uso')} options={['Todo dia, o dia todo', 'Algumas vezes por dia', 'Poucas vezes por semana']} />
      </div>
      <h4 className="sub">5. Entrega</h4>
      <div className="grid3">
        <Opt label="Treinamento" v={q.treinamento} set={s('treinamento')} options={['remoto|Remoto', 'presencial|Presencial']} />
        <Opt label="Suporte" v={q.suporte} set={s('suporte')} options={['basico|Básico (horário comercial)', 'prioritario|Prioritário']} />
        <Opt label="Prazo desejado" v={q.prazo} set={s('prazo')} options={['Até 30 dias', '1 a 3 meses', 'Mais de 3 meses']} />
      </div>
      <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={onSuggest}><Ico n="refresh" s={16} /> Recalcular a estimativa com estas respostas</button>
    </div>
  );
}

function Estimator({ est, setEst, er, prices, std, onAdd, pend, q }: { est: Estimate; setEst: (e: Estimate) => void; er: ReturnType<typeof calcEstimate>; prices: Prices; std: ReturnType<typeof calcStandard>; onAdd: () => void; pend: string[]; q: Questionario }) {
  const hrs = (arr: 'modulos' | 'etapas', i: number, v: string) => {
    const list = est[arr].map((x, k) => (k === i ? { ...x, horas: Math.max(0, Number(v.replace(/\D/g, '')) || 0) } : x));
    const next = { ...est, [arr]: list } as Estimate;
    if (arr === 'modulos') next.etapas = est.etapas.map((e) => (e.id === 'desenvolvimento' ? { ...e, horas: list.reduce((a, b) => a + b.horas, 0) } : e));
    setEst(next);
  };
  const lines = (k: 'servicosUnicos' | 'recorrentes', label: string, ph: string) => (
    <div className="lines">
      <div className="ln-h"><b>{label}</b><button className="btn sm" onClick={() => setEst({ ...est, [k]: [...est[k], { id: uid(), nome: '', valor: 0 }] })}><Ico n="plus" s={14} /> Adicionar</button></div>
      {est[k].map((x, i) => <div key={x.id} className="ln"><input className="inp" value={x.nome} placeholder={ph} onChange={(e) => setEst({ ...est, [k]: est[k].map((y, j) => (j === i ? { ...y, nome: e.target.value } : y)) })} /><div className="money"><span>R$</span><input inputMode="decimal" defaultValue={centsToInput(x.valor)} onChange={(e) => setEst({ ...est, [k]: est[k].map((y, j) => (j === i ? { ...y, valor: toCents(e.target.value) } : y)) })} /></div><button className="ib" aria-label="Remover" onClick={() => setEst({ ...est, [k]: est[k].filter((_, j) => j !== i) })}><Ico n="trash" s={15} /></button></div>)}
    </div>
  );
  return (
    <>
      <div className="card stack internal">
        <h3><Ico n="lock" s={18} /> Estimativa interna<em>horas, custo e margem não vão para o cliente</em></h3>
        <div className="est2">
          <div><h4 className="sub">Módulos (horas de desenvolvimento)</h4>{est.modulos.length ? est.modulos.map((m, i) => <div key={m.id} className="hrow"><span>{m.nome}</span><input className="inp" inputMode="numeric" value={m.horas} onChange={(e) => hrs('modulos', i, e.target.value)} aria-label={`Horas de ${m.nome}`} /><small>h</small></div>) : <p className="mut">Marque os módulos no questionário.</p>}</div>
          <div><h4 className="sub">Etapas</h4>{est.etapas.map((m, i) => <div key={m.id} className="hrow"><span>{m.nome}</span><input className="inp" inputMode="numeric" value={m.horas} disabled={m.id === 'desenvolvimento'} onChange={(e) => hrs('etapas', i, e.target.value)} aria-label={`Horas de ${m.nome}`} /><small>h</small></div>)}<div className="hrow tot"><span>Total</span><b>{er.horas} h</b></div></div>
        </div>
        <div className="grid3">
          <Field label="Custo interno por hora"><div className="money"><span>R$</span><input inputMode="decimal" defaultValue={centsToInput(est.valorHora)} onChange={(e) => setEst({ ...est, valorHora: toCents(e.target.value) })} /></div></Field>
          <Field label="Suporte por mês"><div className="money"><input inputMode="numeric" value={est.suporteHorasMes} onChange={(e) => setEst({ ...est, suporteHorasMes: Number(e.target.value.replace(/\D/g, '')) || 0 })} /><span>h</span></div></Field>
          <Field label={`Margem alvo: ${est.margemPct}%`}><input type="range" min={0} max={70} value={est.margemPct} onChange={(e) => setEst({ ...est, margemPct: Number(e.target.value), entradaFinal: null, mensalFinal: null })} /></Field>
        </div>
        {lines('servicosUnicos', 'Serviços externos (uma vez)', 'Ex.: design de logo, compra de tema')}
        {lines('recorrentes', 'Custos mensais (infraestrutura, licenças)', 'Ex.: hospedagem, API do WhatsApp')}
        <table className="tb lines-tb"><tbody>
          <tr><td>Mão de obra ({er.horas} h × {reais(est.valorHora)})</td><td className="num">{reais(er.custoMaoObra)}</td></tr>
          <tr><td>Custo total da entrada (mão de obra + serviços)</td><td className="num">{reais(er.custoUnico)}</td></tr>
          <tr><td>Custo mensal (infra + {est.suporteHorasMes} h de suporte)</td><td className="num">{reais(er.custoMensal)}</td></tr>
          <tr><td>Entrada sugerida (margem {est.margemPct}%)</td><td className="num">{reais(er.entradaSugerida)}</td></tr>
          <tr><td>Mensalidade sugerida (margem {est.margemPct}%)</td><td className="num">{reais(er.mensalSugerida)}</td></tr>
        </tbody></table>
      </div>
      <div className="card stack">
        <h3><Ico n="money" s={18} /> Oferta final</h3>
        <div className="grid3">
          <Field label="Entrada"><div className="money"><span>R$</span><input inputMode="decimal" value={centsToInput(er.entrada)} onChange={(e) => setEst({ ...est, entradaFinal: toCents(e.target.value) })} /></div></Field>
          <Field label="Mensalidade"><div className="money"><span>R$</span><input inputMode="decimal" value={centsToInput(er.mensal)} onChange={(e) => setEst({ ...est, mensalFinal: toCents(e.target.value) })} /></div></Field>
          <Field label="Contrato"><select value={est.meses} onChange={(e) => setEst({ ...est, meses: Number(e.target.value) as Prazo })}>{[3, 6, 12].map((m) => <option key={m} value={m}>{m} meses</option>)}</select></Field>
        </div>
        <div className="totals">
          <div><small>Horas estimadas</small><b>{er.horas} h</b></div>
          <div><small>Entrega</small><b>{er.semanas[0]}–{er.semanas[1]} semanas</b></div>
          <div><small>Margem estimada</small><b style={{ color: er.margemTotalPct < 20 ? 'var(--bad)' : undefined }}>{er.margemTotalPct.toFixed(0)}%</b></div>
          <div className="hl"><small>Total em {est.meses} meses</small><b>{reais(er.total)}</b></div>
        </div>
        <div className="cmp-std"><b>Comparando com o plano padrão:</b> {std.titulo} em {std.meses} meses sai {reais(std.total)} ({reais(std.entrada)} + {std.meses} × {reais(std.mensal)}). Diferença: {reais(er.total - std.total)}.</div>
        <div className="assume"><b>Premissas:</b> equipe de {prices.horasSemana} h/semana no projeto; escopo dos módulos marcados; {q.migracao === 'sistema' ? 'migração de outro sistema' : q.migracao === 'planilha' ? 'importação de planilha' : 'sem migração de dados'}; valores revisados se o escopo mudar.</div>
        {pend.length > 0 && <div className="warn"><Ico n="alert" s={16} /><span><b>Em aberto:</b> {pend.join(', ')}.</span></div>}
        <button className="btn" onClick={onAdd}><Ico n="plus" s={16} /> Adicionar como opção da proposta</button>
      </div>
    </>
  );
}

function PricesModal({ p, onClose }: { p: Prices; onClose: () => void }) {
  const [x, setX] = useState<Prices>(p);
  const plano = (id: PlanId, k: 'mensal' | 'usuarios', v: number) => setX({ ...x, planos: { ...x.planos, [id]: { ...x.planos[id], [k]: v } } });
  return (
    <Modal title="Preços padrão" wide onClose={onClose} foot={<><button className="btn" onClick={() => setX(DEFAULT_PRICES)}>Voltar ao padrão</button><button className="btn" onClick={onClose}>Cancelar</button><button className="btn pri" onClick={async () => { if (await setSetting('precos', x)) { toast('Preços atualizados. Simulações antigas continuam com os valores daquele dia.'); onClose(); } }}><Ico n="check" s={16} /> Salvar preços</button></>}>
      <div className="grid2">
        <Field label={x.site.nome}><div className="money"><span>R$</span><input defaultValue={centsToInput(x.site.preco)} onChange={(e) => setX({ ...x, site: { ...x.site, preco: toCents(e.target.value) } })} /></div></Field>
        <Field label="Implantação padrão (contrato de 3 meses)"><div className="money"><span>R$</span><input defaultValue={centsToInput(x.setupPadrao)} onChange={(e) => setX({ ...x, setupPadrao: toCents(e.target.value) })} /></div></Field>
      </div>
      {(Object.keys(x.planos) as PlanId[]).map((id) => <div key={id} className="grid2"><Field label={`${x.planos[id].nome} · mensal`}><div className="money"><span>R$</span><input defaultValue={centsToInput(x.planos[id].mensal)} onChange={(e) => plano(id, 'mensal', toCents(e.target.value))} /></div></Field><Field label="Usuários incluídos"><input inputMode="numeric" defaultValue={x.planos[id].usuarios} onChange={(e) => plano(id, 'usuarios', Number(e.target.value) || 0)} /></Field></div>)}
      <div className="grid3">
        <Field label="Custo interno por hora"><div className="money"><span>R$</span><input defaultValue={centsToInput(x.horaInterna)} onChange={(e) => setX({ ...x, horaInterna: toCents(e.target.value) })} /></div></Field>
        <Field label="Margem alvo (%)"><input inputMode="numeric" defaultValue={x.margemAlvo} onChange={(e) => setX({ ...x, margemAlvo: Number(e.target.value) || 0 })} /></Field>
        <Field label="Horas da equipe por semana"><input inputMode="numeric" defaultValue={x.horasSemana} onChange={(e) => setX({ ...x, horasSemana: Number(e.target.value) || 1 })} /></Field>
      </div>
    </Modal>
  );
}
