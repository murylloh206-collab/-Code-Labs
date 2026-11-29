import React, { useEffect, useMemo, useState } from 'react';
import { Counter, Empty, Field, Modal } from '../components';
import { Ico } from '../icons';
import { useNav } from '../App';
import { toast, useDb } from '../lib/store';
import { insertRow, insertRows, reload, rpc, setSetting, updateRow, useLive, useSetting } from '../lib/live';
import { centsToInput, reais, splitCents, toCents } from '../lib/money';
import { addMonthsYmd, dataBR, mesLongo, monthEnd, monthStart, spYmd } from '../lib/tz';
import { CATEGORIAS_DESPESA, CATEGORIAS_RECEITA, STATUS_LABEL, summary, type Entry, type Opening, type Payment, type Recurring, type Sale } from '../lib/finance';

const STATUS_TONE: Record<Entry['status'], string> = { aberto: '', parcial: 'y', pago: 'g', cancelado: 'n' };

function MoneyField({ label, v, set, hint }: { label: string; v: number; set: (c: number) => void; hint?: string }) {
  const [t, setT] = useState(centsToInput(v));
  return <Field label={label} hint={hint}><div className="money"><span>R$</span><input inputMode="decimal" value={t} onChange={(e) => { setT(e.target.value); set(toCents(e.target.value)); }} /></div></Field>;
}

export default function Finance() {
  const { arg, clearArg } = useNav();
  const sales = useLive<Sale>('sales');
  const entries = useLive<Entry>('fin_entries');
  const pays = useLive<Payment>('fin_payments');
  const recs = useLive<Recurring>('fin_recurring');
  const opening = useSetting<Opening>('financeiro', { saldo_inicial_cents: 0, data_inicial: monthStart(spYmd()) });
  const [mes, setMes] = useState(monthStart(spYmd()));
  const [tab, setTab] = useState<'receber' | 'pagar' | 'vendas' | 'recorrentes' | 'ajustes'>('receber');
  const [venda, setVenda] = useState(false);
  const [desp, setDesp] = useState(false);
  const [pagar, setPagar] = useState<Entry | null>(null);
  useEffect(() => { void rpc('fin_generate_month', { p_month: monthStart(spYmd()) }).then((n) => { if (n) { void reload('fin_entries'); void reload('calendar_events'); } }); }, []);
  useEffect(() => { void rpc('fin_generate_month', { p_month: mes }).then((n) => { if (n) void reload('fin_entries'); }); }, [mes]);
  useEffect(() => { if (arg?.startsWith('despesa:')) { const e = entries.rows.find((x) => x.id === arg.slice(8)); if (e) { setTab(e.type); setMes(monthStart(e.due_date)); setPagar(e); clearArg(); } } }, [arg, entries.rows.length]); // eslint-disable-line
  const per = { from: mes, to: monthEnd(mes), label: mesLongo(mes) };
  const s = useMemo(() => summary(sales.rows, entries.rows, pays.rows, opening, per), [sales.rows, entries.rows, pays.rows, opening, mes]); // eslint-disable-line
  const list = entries.rows.filter((e) => e.type === tab && e.due_date >= per.from && e.due_date <= per.to).sort((a, b) => a.due_date.localeCompare(b.due_date));
  const atrasadas = entries.rows.filter((e) => e.type === tab && !e.cancelled && e.status !== 'pago' && e.due_date < per.from);
  const hoje = spYmd();

  return (
    <>
      <div className="ph">
        <div><h1>Financeiro</h1><p>Vendas, parcelas, assinaturas, despesas e o caixa da empresa.</p></div>
        <div className="acts">
          <div className="calnav"><button className="ib" onClick={() => setMes(addMonthsYmd(mes, -1))} aria-label="Mês anterior"><Ico n="arrow" s={16} style={{ transform: 'rotate(180deg)' }} /></button><b className="caltitle">{mesLongo(mes)}</b><button className="ib" onClick={() => setMes(addMonthsYmd(mes, 1))} aria-label="Próximo mês"><Ico n="arrow" s={16} /></button></div>
          <button className="btn" onClick={() => setDesp(true)}><Ico n="down" s={16} /> Nova despesa</button>
          <button className="btn pri" onClick={() => setVenda(true)}><Ico n="plus" s={16} /> Nova venda</button>
        </div>
      </div>
      <FinKpis s={s} mesLabel={mesLongo(mes)} />
      <div className="tbar"><div className="seg">{([['receber', 'A receber'], ['pagar', 'Despesas'], ['vendas', 'Vendas'], ['recorrentes', 'Recorrentes'], ['ajustes', 'Saldo inicial']] as const).map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div></div>

      {(tab === 'receber' || tab === 'pagar') && (
        <div className="card" style={{ padding: 0 }}>
          {atrasadas.length > 0 && <div className="warn" style={{ margin: 14 }}><Ico n="alert" s={16} /><span><b>{atrasadas.length} {tab === 'receber' ? 'cobrança(s)' : 'conta(s)'} de meses anteriores ainda em aberto</b>, somando {reais(atrasadas.reduce((a, e) => a + e.amount_cents - e.paid_cents, 0))}.</span><button className="btn sm" onClick={() => setMes(monthStart(atrasadas[0].due_date))}>Ver</button></div>}
          {list.length ? <div className="tbwrap"><table className="tb">
            <thead><tr><th>Vencimento</th><th>Descrição</th><th>Categoria</th><th className="num">Valor</th><th className="num">Pago</th><th>Situação</th><th /></tr></thead>
            <tbody>{list.map((e) => <tr key={e.id} className={e.cancelled ? 'off' : ''}>
              <td>{dataBR(e.due_date)}{e.status !== 'pago' && !e.cancelled && e.due_date < hoje && <span className="chip r" style={{ marginLeft: 6 }}>vencida</span>}</td>
              <td><b>{e.description}</b>{e.installments ? <small className="mut"> · parcela {e.installment}/{e.installments}</small> : null}{e.recurring_id && <small className="mut"> · recorrente</small>}</td>
              <td>{e.category}</td><td className="num">{reais(e.amount_cents)}</td><td className="num">{reais(e.paid_cents)}</td>
              <td><span className={'chip ' + STATUS_TONE[e.status]}>{STATUS_LABEL[e.status]}</span></td>
              <td className="acts-cell">{!e.cancelled && e.status !== 'pago' && <button className="btn sm pri" onClick={() => setPagar(e)}>{tab === 'receber' ? 'Registrar recebimento' : 'Registrar pagamento'}</button>}
                {e.paid_cents > 0 && <button className="btn sm" onClick={() => setPagar(e)}>Pagamentos</button>}
                {!e.cancelled && e.paid_cents === 0 && <button className="btn sm gh" onClick={async () => { if (confirm('Cancelar este lançamento? Ele deixa de contar nos totais.')) await updateRow('fin_entries', e.id, { cancelled: true }); }}>Cancelar</button>}</td>
            </tr>)}</tbody></table></div>
            : <Empty icon={tab === 'receber' ? 'money' : 'down'} title={tab === 'receber' ? 'Nada a receber neste mês' : 'Nenhuma despesa neste mês'} text={tab === 'receber' ? 'Registre uma venda com parcelas ou assinatura para gerar as cobranças.' : 'Cadastre as despesas fixas uma vez (recorrentes) e as do mês quando aparecerem.'} />}
        </div>
      )}
      {tab === 'vendas' && <Sales sales={sales.rows} entries={entries.rows} />}
      {tab === 'recorrentes' && <RecurringList recs={recs.rows} />}
      {tab === 'ajustes' && <OpeningForm o={opening} />}
      {venda && <NewSale onClose={() => setVenda(false)} />}
      {desp && <NewExpense onClose={() => setDesp(false)} />}
      {pagar && <PayModal e={pagar} pays={pays.rows.filter((p) => p.entry_id === pagar.id)} onClose={() => setPagar(null)} />}
    </>
  );
}

export function FinKpis({ s, mesLabel, compact }: { s: ReturnType<typeof summary>; mesLabel: string; compact?: boolean }) {
  return (
    <div className={'kpis k5' + (compact ? ' compact' : '')}>
      <div className="card kpi"><span className="ic"><Ico n="file" /></span><small>Valor contratado <em>· vendas em {mesLabel}</em></small><b><Counter value={s.contratado / 100} fmt={(n) => reais(Math.round(n * 100))} /></b><em>{reais(s.contratadoTotal)} em todas as vendas confirmadas</em></div>
      <div className="card kpi"><span className="ic"><Ico n="check" /></span><small>Recebido <em>· em {mesLabel}</em></small><b><Counter value={s.recebido / 100} fmt={(n) => reais(Math.round(n * 100))} /></b><em>pagamentos que entraram</em></div>
      <div className="card kpi"><span className="ic"><Ico n="clock" /></span><small>A receber <em>· saldo em aberto hoje</em></small><b><Counter value={s.aReceber / 100} fmt={(n) => reais(Math.round(n * 100))} /></b><em>{s.vencido ? `${reais(s.vencido)} já vencido` : 'nada vencido'}</em></div>
      <div className="card kpi"><span className="ic"><Ico n="down" /></span><small>Despesas do mês <em>· {mesLabel}</em></small><b><Counter value={s.despesasMes / 100} fmt={(n) => reais(Math.round(n * 100))} /></b><em>{s.despesasAbertas ? `${reais(s.despesasAbertas)} ainda a pagar` : 'tudo pago'}</em></div>
      <div className="card kpi hl"><span className="ic"><Ico n="money" /></span><small>Saldo do caixa <em>· hoje</em></small><b style={{ color: s.saldo < 0 ? 'var(--bad)' : undefined }}><Counter value={s.saldo / 100} fmt={(n) => reais(Math.round(n * 100))} /></b><em>saldo inicial + recebido − pago</em></div>
    </div>
  );
}

function NewSale({ onClose }: { onClose: () => void }) {
  const db = useDb();
  const [f, setF] = useState({ lead: '', customer: '', description: '', kind: 'projeto' as Sale['kind'], total: 0, signed: spYmd(), forma: 'parcelado' as 'avista' | 'parcelado' | 'mensal', parcelas: 3, entrada: 0, first: spYmd(), meses: 6, dia: 10, category: 'Projeto' });
  const [busy, setBusy] = useState(false);
  const customer = f.lead ? db.leads.find((l) => l.id === f.lead)?.empresa || '' : f.customer;
  const valores = f.forma === 'mensal' ? [] : f.forma === 'avista' ? [f.total] : [...(f.entrada ? [f.entrada] : []), ...splitCents(Math.max(0, f.total - f.entrada), f.parcelas)];
  const save = async () => {
    if (!customer.trim() || !f.description.trim()) { toast('Preencha o cliente e a descrição.', 'erro'); return; }
    if (!f.total) { toast('Informe o valor.', 'erro'); return; }
    setBusy(true);
    const total = f.forma === 'mensal' ? f.total * f.meses : f.total;
    const sale = await insertRow<Sale>('sales', { lead_id: f.lead || null, customer: customer.trim(), description: f.description.trim(), kind: f.forma === 'mensal' ? 'assinatura' : f.kind, total_cents: total, signed_on: f.signed });
    if (!sale) { setBusy(false); return; }
    if (f.forma === 'mensal') {
      const start = monthStart(f.first);
      await insertRow('fin_recurring', { type: 'receber', description: `${f.description.trim()} · ${customer.trim()}`, category: f.category, amount_cents: f.total, day_of_month: f.dia, start_month: start, end_month: addMonthsYmd(start, f.meses - 1), sale_id: sale.id, lead_id: f.lead || null });
      for (let i = 0; i < Math.min(2, f.meses); i++) await rpc('fin_generate_month', { p_month: addMonthsYmd(start, i) });
      await reload('fin_entries');
    } else {
      const n = valores.length;
      await insertRows('fin_entries', valores.map((v, i) => {
        const d = i === 0 ? f.first : addMonthsYmd(f.first, i).slice(0, 8) + String(Math.min(Number(f.first.slice(8)), 28)).padStart(2, '0');
        return { type: 'receber', sale_id: sale.id, lead_id: f.lead || null, category: f.category, description: n > 1 ? `${f.description.trim()} · ${customer.trim()} (${i + 1}/${n})` : `${f.description.trim()} · ${customer.trim()}`, reference_month: monthStart(d), due_date: d, amount_cents: v, installment: n > 1 ? i + 1 : null, installments: n > 1 ? n : null };
      }));
    }
    setBusy(false);
    toast('Venda registrada e cobranças lançadas.');
    onClose();
  };
  return (
    <Modal title="Nova venda" wide onClose={onClose} foot={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn pri" disabled={busy} onClick={() => void save()}><Ico n="check" s={16} /> Registrar venda</button></>}>
      <div className="grid2">
        <Field label="Cliente (lead)"><select value={f.lead} onChange={(e) => setF({ ...f, lead: e.target.value })}><option value="">Outro cliente (digitar)</option>{db.leads.map((l) => <option key={l.id} value={l.id}>{l.empresa}</option>)}</select></Field>
        {!f.lead && <Field label="Nome do cliente"><input value={f.customer} onChange={(e) => setF({ ...f, customer: e.target.value })} /></Field>}
      </div>
      <div className="grid2"><Field label="O que foi vendido"><input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Ex.: Site catálogo" /></Field><Field label="Categoria"><select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATEGORIAS_RECEITA.map((c) => <option key={c}>{c}</option>)}</select></Field></div>
      <Field label="Forma"><div className="seg">{([['avista', 'À vista'], ['parcelado', 'Parcelado'], ['mensal', 'Assinatura mensal']] as const).map(([k, l]) => <button key={k} type="button" className={f.forma === k ? 'on' : ''} onClick={() => setF({ ...f, forma: k, category: k === 'mensal' ? 'Assinatura de CRM' : f.category })}>{l}</button>)}</div></Field>
      <div className="grid3">
        <MoneyField label={f.forma === 'mensal' ? 'Valor por mês' : 'Valor total contratado'} v={f.total} set={(c) => setF({ ...f, total: c })} />
        <Field label="Data da venda"><input type="date" value={f.signed} onChange={(e) => setF({ ...f, signed: e.target.value })} /></Field>
        <Field label={f.forma === 'mensal' ? 'Primeira mensalidade' : 'Primeiro vencimento'}><input type="date" value={f.first} onChange={(e) => setF({ ...f, first: e.target.value })} /></Field>
      </div>
      {f.forma === 'parcelado' && <div className="grid2"><MoneyField label="Entrada (opcional)" v={f.entrada} set={(c) => setF({ ...f, entrada: c })} /><Field label="Parcelas (depois da entrada)"><select value={f.parcelas} onChange={(e) => setF({ ...f, parcelas: Number(e.target.value) })}>{[2, 3, 4, 5, 6, 10, 12].map((n) => <option key={n} value={n}>{n}×</option>)}</select></Field></div>}
      {f.forma === 'mensal' && <div className="grid2"><Field label="Meses de contrato"><select value={f.meses} onChange={(e) => setF({ ...f, meses: Number(e.target.value) })}>{[3, 6, 12, 24].map((n) => <option key={n} value={n}>{n} meses</option>)}</select></Field><Field label="Dia do vencimento"><input inputMode="numeric" value={f.dia} onChange={(e) => setF({ ...f, dia: Math.min(28, Math.max(1, Number(e.target.value) || 1)) })} /></Field></div>}
      <div className="prevbox">{f.forma === 'mensal' ? <span>Contratado: <b>{reais(f.total * f.meses)}</b> ({f.meses} × {reais(f.total)}). As mensalidades entram em "A receber" mês a mês.</span>
        : <span>Contratado: <b>{reais(f.total)}</b> · cobranças: {valores.map((v) => reais(v)).join(' + ')}{valores.length > 1 && ` = ${reais(valores.reduce((a, b) => a + b, 0))}`}</span>}</div>
    </Modal>
  );
}

function NewExpense({ onClose }: { onClose: () => void }) {
  const [f, setF] = useState({ description: '', category: CATEGORIAS_DESPESA[0], amount: 0, due: spYmd(), recorrente: false, dia: Number(spYmd().slice(8)) > 28 ? 28 : Number(spYmd().slice(8)), pago: false });
  const save = async () => {
    if (!f.description.trim() || !f.amount) { toast('Preencha a descrição e o valor.', 'erro'); return; }
    if (f.recorrente) {
      const r = await insertRow('fin_recurring', { type: 'pagar', description: f.description.trim(), category: f.category, amount_cents: f.amount, day_of_month: f.dia, start_month: monthStart(f.due) });
      if (!r) return;
      await rpc('fin_generate_month', { p_month: monthStart(f.due) }); await reload('fin_entries'); await reload('calendar_events');
    } else {
      const e = await insertRow<Entry>('fin_entries', { type: 'pagar', category: f.category, description: f.description.trim(), reference_month: monthStart(f.due), due_date: f.due, amount_cents: f.amount });
      if (!e) return;
      if (f.pago) await insertRow('fin_payments', { entry_id: e.id, amount_cents: f.amount, paid_on: spYmd() });
    }
    toast(f.recorrente ? 'Despesa fixa criada. Ela entra todo mês e aparece no calendário.' : 'Despesa lançada e colocada no calendário.');
    onClose();
  };
  return (
    <Modal title="Nova despesa" onClose={onClose} foot={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn pri" onClick={() => void save()}><Ico n="check" s={16} /> Salvar</button></>}>
      <Field label="Descrição"><input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Ex.: Hospedagem dos sites" /></Field>
      <div className="grid2"><Field label="Categoria"><select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATEGORIAS_DESPESA.map((c) => <option key={c}>{c}</option>)}</select></Field><MoneyField label="Valor" v={f.amount} set={(c) => setF({ ...f, amount: c })} /></div>
      <label className="check"><input type="checkbox" checked={f.recorrente} onChange={(e) => setF({ ...f, recorrente: e.target.checked })} /><span><b>Despesa fixa (todo mês)</b><small>Cria a conta de cada mês sozinha, sem duplicar.</small></span></label>
      <div className="grid2">{f.recorrente ? <><Field label="Começa no mês de"><input type="date" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} /></Field><Field label="Dia do vencimento"><input inputMode="numeric" value={f.dia} onChange={(e) => setF({ ...f, dia: Math.min(28, Math.max(1, Number(e.target.value) || 1)) })} /></Field></>
        : <><Field label="Vencimento"><input type="date" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} /></Field><label className="check" style={{ alignSelf: 'end' }}><input type="checkbox" checked={f.pago} onChange={(e) => setF({ ...f, pago: e.target.checked })} /><span><b>Já paguei</b></span></label></>}</div>
    </Modal>
  );
}

function PayModal({ e, pays, onClose }: { e: Entry; pays: Payment[]; onClose: () => void }) {
  const falta = e.amount_cents - e.paid_cents;
  const [v, setV] = useState(falta);
  const [d, setD] = useState(spYmd());
  const [m, setM] = useState('Pix');
  const save = async () => {
    if (v <= 0) { toast('Informe o valor.', 'erro'); return; }
    if (v > falta) { toast(`O máximo que falta é ${reais(falta)}.`, 'erro'); return; }
    if (await insertRow('fin_payments', { entry_id: e.id, amount_cents: v, paid_on: d, method: m })) { toast(v < falta ? 'Pagamento parcial registrado.' : 'Pago!'); onClose(); }
  };
  return (
    <Modal title={e.description} onClose={onClose} foot={<><button className="btn" onClick={onClose}>Fechar</button>{falta > 0 && !e.cancelled && <button className="btn pri" onClick={() => void save()}><Ico n="check" s={16} /> Registrar</button>}</>}>
      <div className="prevbox"><span>Valor: <b>{reais(e.amount_cents)}</b> · pago: <b>{reais(e.paid_cents)}</b> · falta: <b>{reais(falta)}</b> · vence em {dataBR(e.due_date)}</span></div>
      {pays.length > 0 && <table className="tb"><tbody>{pays.map((p) => <tr key={p.id}><td>{dataBR(p.paid_on)}</td><td>{p.method}</td><td className="num">{reais(p.amount_cents)}</td></tr>)}</tbody></table>}
      {falta > 0 && !e.cancelled && <div className="grid3"><MoneyField label="Valor (pode ser parcial)" v={v} set={setV} /><Field label="Data"><input type="date" value={d} onChange={(x) => setD(x.target.value)} /></Field><Field label="Forma"><select value={m} onChange={(x) => setM(x.target.value)}>{['Pix', 'Boleto', 'Cartão', 'Transferência', 'Dinheiro'].map((x) => <option key={x}>{x}</option>)}</select></Field></div>}
    </Modal>
  );
}

function Sales({ sales, entries }: { sales: Sale[]; entries: Entry[] }) {
  return (
    <div className="card" style={{ padding: 0 }}>
      {sales.length ? <div className="tbwrap"><table className="tb"><thead><tr><th>Data</th><th>Cliente</th><th>Descrição</th><th className="num">Contratado</th><th className="num">Recebido</th><th className="num">Falta</th><th>Situação</th><th /></tr></thead>
        <tbody>{sales.map((s) => { const es = entries.filter((e) => e.sale_id === s.id && !e.cancelled); const pago = es.reduce((a, e) => a + e.paid_cents, 0); const lanc = es.reduce((a, e) => a + e.amount_cents, 0); return (
          <tr key={s.id} className={s.status === 'cancelada' ? 'off' : ''}><td>{dataBR(s.signed_on)}</td><td><b>{s.customer}</b></td><td>{s.description}</td><td className="num">{reais(s.total_cents)}</td><td className="num">{reais(pago)}</td><td className="num">{reais(lanc - pago)}</td>
            <td><span className={'chip ' + (s.status === 'confirmada' ? 'g' : 'n')}>{s.status === 'confirmada' ? 'Confirmada' : 'Cancelada'}</span></td>
            <td>{s.status === 'confirmada' && <button className="btn sm gh" onClick={async () => { if (confirm('Cancelar a venda? As cobranças sem pagamento também são canceladas.')) { await updateRow('sales', s.id, { status: 'cancelada' }); for (const e of es.filter((x) => x.paid_cents === 0)) await updateRow('fin_entries', e.id, { cancelled: true }); } }}>Cancelar</button>}</td></tr>); })}</tbody></table></div>
        : <Empty icon="file" title="Nenhuma venda registrada" text="Registre cada venda confirmada. As parcelas e mensalidades viram cobranças em A receber." />}
    </div>
  );
}

function RecurringList({ recs }: { recs: Recurring[] }) {
  const [edit, setEdit] = useState<Recurring | null>(null);
  const [v, setV] = useState(0);
  return (
    <div className="card" style={{ padding: 0 }}>
      {recs.length ? <div className="tbwrap"><table className="tb"><thead><tr><th>Tipo</th><th>Descrição</th><th>Categoria</th><th className="num">Valor</th><th>Dia</th><th>Período</th><th /></tr></thead>
        <tbody>{recs.map((r) => <tr key={r.id} className={r.active ? '' : 'off'}><td><span className={'chip ' + (r.type === 'receber' ? 'g' : 'r')}>{r.type === 'receber' ? 'Receita' : 'Despesa'}</span></td><td><b>{r.description}</b></td><td>{r.category}</td><td className="num">{reais(r.amount_cents)}</td><td>{r.day_of_month}</td><td>{mesLongo(r.start_month)}{r.end_month ? ` até ${mesLongo(r.end_month)}` : ' em diante'}</td>
          <td className="acts-cell"><button className="btn sm" onClick={() => { setEdit(r); setV(r.amount_cents); }}>Mudar valor</button><button className="btn sm gh" onClick={async () => { if (r.active ? confirm('Parar esta recorrência? Os meses já pagos ficam como estão.') : true) await updateRow('fin_recurring', r.id, { active: !r.active }); }}>{r.active ? 'Parar' : 'Retomar'}</button></td></tr>)}</tbody></table></div>
        : <Empty icon="repeat" title="Nada recorrente ainda" text="Despesas fixas e assinaturas mensais aparecem aqui." />}
      {edit && <Modal title={`Mudar valor: ${edit.description}`} onClose={() => setEdit(null)} foot={<><button className="btn" onClick={() => setEdit(null)}>Cancelar</button><button className="btn pri" onClick={async () => { if (await updateRow('fin_recurring', edit.id, { amount_cents: v })) { toast('Valor atualizado a partir deste mês. Meses já pagos não mudam.'); setEdit(null); } }}>Salvar</button></>}>
        <p className="mut">O novo valor vale para este mês (se ainda não foi pago) e para os próximos. O que já foi pago fica como está.</p>
        <MoneyField label="Novo valor" v={v} set={setV} />
      </Modal>}
    </div>
  );
}

function OpeningForm({ o }: { o: Opening }) {
  const [v, setV] = useState(o.saldo_inicial_cents);
  const [d, setD] = useState(o.data_inicial);
  return (
    <div className="card stack" style={{ maxWidth: 560 }}>
      <h3><Ico n="money" s={18} /> Saldo inicial do caixa</h3>
      <p className="mut">O saldo do caixa começa daqui e soma tudo o que foi recebido menos tudo o que foi pago a partir desta data.</p>
      <div className="grid2"><MoneyField label="Saldo na data" v={v} set={setV} /><Field label="Data"><input type="date" value={d} onChange={(e) => setD(e.target.value)} /></Field></div>
      <button className="btn pri" style={{ alignSelf: 'flex-start' }} onClick={async () => { if (await setSetting('financeiro', { saldo_inicial_cents: v, data_inicial: d })) toast('Saldo inicial salvo.'); }}>Salvar</button>
    </div>
  );
}
