import React, { useEffect, useState } from 'react';
import { Field, Modal } from '../components';
import { Ico } from '../icons';
import { useNav } from '../App';
import { toast, useDb } from '../lib/store';
import { deleteRow, insertRow, updateRow, useLive } from '../lib/live';
import { reais, toCents, centsToInput } from '../lib/money';
import { addDaysYmd, addMonthsYmd, DIAS_SEMANA, diaLongo, fromSp, mesLongo, monthStart, spHm, spYmd, weekStart, weekday } from '../lib/tz';

export type Ev = {
  id: string; kind: 'reuniao' | 'conta' | 'acompanhamento' | 'lembrete'; title: string; description: string; starts_at: string; ends_at: string | null;
  all_day: boolean; color: string; remind_min: number; done: boolean; amount_cents: number | null; lead_id: string | null;
  meeting_id: string | null; followup_meeting_id: string | null; entry_id: string | null;
};
export const KIND: Record<Ev['kind'], { label: string; color: string; icon: string }> = {
  reuniao: { label: 'Reunião', color: '#7e3bed', icon: 'cal' },
  conta: { label: 'Conta', color: '#e5484d', icon: 'money' },
  acompanhamento: { label: 'Retorno', color: '#e0a100', icon: 'clock' },
  lembrete: { label: 'Lembrete', color: '#3b82f6', icon: 'bell' },
};
export const evColor = (e: Ev) => (e.kind === 'lembrete' && e.color ? e.color : KIND[e.kind].color);
export const evDay = (e: Ev) => spYmd(e.starts_at);
const byDay = (evs: Ev[]) => { const m = new Map<string, Ev[]>(); evs.forEach((e) => { const d = evDay(e); if (!m.has(d)) m.set(d, []); m.get(d)!.push(e); }); m.forEach((l) => l.sort((a, b) => a.starts_at.localeCompare(b.starts_at))); return m; };

/** Marcadores de um dia: um ponto por tipo, com ícone (a cor não é a única diferença). */
function Markers({ evs }: { evs: Ev[] }) {
  const kinds = Array.from(new Set(evs.map((e) => e.kind)));
  return <span className="mk">{kinds.map((k) => <i key={k} style={{ background: KIND[k].color }} title={KIND[k].label}><Ico n={KIND[k].icon} s={9} w={3} /></i>)}</span>;
}

export function MiniCalendar({ onDay }: { onDay: (d: string) => void }) {
  const { rows } = useLive<Ev>('calendar_events');
  const [m, setM] = useState(monthStart(spYmd()));
  const map = byDay(rows);
  const first = weekStart(m);
  const days = Array.from({ length: 42 }, (_, i) => addDaysYmd(first, i));
  const hoje = spYmd();
  return (
    <div className="minical">
      <div className="mc-h"><button className="ib" onClick={() => setM(addMonthsYmd(m, -1))} aria-label="Mês anterior"><Ico n="arrow" s={14} style={{ transform: 'rotate(180deg)' }} /></button><b>{mesLongo(m)}</b><button className="ib" onClick={() => setM(addMonthsYmd(m, 1))} aria-label="Próximo mês"><Ico n="arrow" s={14} /></button></div>
      <div className="mc-g">
        {['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map((d) => <span key={d} className="mc-dow">{d}</span>)}
        {days.map((d) => { const evs = map.get(d) || []; return (
          <button key={d} className={'mc-d' + (d.slice(0, 7) !== m.slice(0, 7) ? ' off' : '') + (d === hoje ? ' today' : '') + (evs.length ? ' has' : '')} onClick={() => onDay(d)}
            aria-label={`${diaLongo(d)}${evs.length ? `, ${evs.length} compromisso${evs.length > 1 ? 's' : ''}: ${Array.from(new Set(evs.map((e) => KIND[e.kind].label))).join(', ')}` : ''}`}>
            <span>{Number(d.slice(8))}</span>{evs.length > 0 && <Markers evs={evs} />}
          </button>); })}
      </div>
      <div className="mc-leg">{(Object.keys(KIND) as Ev['kind'][]).map((k) => <span key={k}><i style={{ background: KIND[k].color }}><Ico n={KIND[k].icon} s={9} w={3} /></i>{KIND[k].label}</span>)}</div>
    </div>
  );
}

/** Agenda de um dia (abre ao tocar num dia). */
export function DayModal({ day, onClose }: { day: string; onClose: () => void }) {
  const { rows } = useLive<Ev>('calendar_events');
  const db = useDb();
  const [edit, setEdit] = useState<Partial<Ev> | null>(null);
  const evs = rows.filter((e) => evDay(e) === day).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  return (
    <>
      <Modal title={diaLongo(day).replace(/^./, (c) => c.toUpperCase())} onClose={onClose} foot={<><button className="btn" onClick={onClose}>Fechar</button><button className="btn pri" onClick={() => setEdit({ kind: 'lembrete', starts_at: fromSp(day, '09:00') })}><Ico n="plus" s={16} /> Adicionar</button></>}>
        {evs.length ? <div className="agenda">{evs.map((e) => { const lead = db.leads.find((l) => l.id === e.lead_id); return (
          <button key={e.id} className={'ag-i' + (e.done ? ' done' : '')} onClick={() => setEdit(e)} style={{ '--c': evColor(e) } as React.CSSProperties}>
            <span className="ag-t">{e.all_day ? 'Dia todo' : spHm(e.starts_at)}</span>
            <span className="ag-b"><b><Ico n={KIND[e.kind].icon} s={14} /> {e.title}</b>{e.description && <small>{e.description}</small>}<small>{KIND[e.kind].label}{lead ? ` · ${lead.empresa}` : ''}{e.amount_cents ? ` · ${reais(e.amount_cents)}` : ''}{e.done ? ' · concluído' : ''}</small></span>
          </button>); })}</div> : <p className="mut">Nada marcado neste dia.</p>}
      </Modal>
      {edit && <EventModal ev={edit} onClose={() => setEdit(null)} />}
    </>
  );
}

export function EventModal({ ev, onClose }: { ev: Partial<Ev>; onClose: () => void }) {
  const db = useDb();
  const { go } = useNav();
  const linked = !!(ev.meeting_id || ev.followup_meeting_id || ev.entry_id);
  const [f, setF] = useState({
    title: ev.title || '', description: ev.description || '', kind: (ev.kind || 'lembrete') as Ev['kind'], date: ev.starts_at ? spYmd(ev.starts_at) : spYmd(), time: ev.starts_at ? spHm(ev.starts_at) : '09:00',
    all_day: !!ev.all_day, color: ev.color || '#3b82f6', remind_min: ev.remind_min ?? 30, done: !!ev.done, lead_id: ev.lead_id || '', amount: ev.amount_cents || 0,
  });
  const save = async () => {
    if (!f.title.trim()) { toast('Dê um título.', 'erro'); return; }
    const row: Record<string, unknown> = { starts_at: fromSp(f.date, f.all_day ? '09:00' : f.time), done: f.done, remind_min: f.remind_min };
    if (!linked) Object.assign(row, { title: f.title.trim(), description: f.description.trim(), kind: f.kind, all_day: f.all_day, color: f.kind === 'lembrete' ? f.color : '', lead_id: f.lead_id || null, amount_cents: f.amount || null });
    const ok = ev.id ? await updateRow('calendar_events', ev.id, row) : !!(await insertRow('calendar_events', row));
    if (ok) { toast(ev.id ? (linked ? 'Remarcado. A reunião ou a conta foi atualizada junto.' : 'Compromisso atualizado.') : 'Compromisso criado.'); onClose(); }
  };
  return (
    <Modal title={ev.id ? (linked ? `${KIND[f.kind].label}: remarcar` : 'Editar compromisso') : 'Novo compromisso'} onClose={onClose} foot={<>
      {ev.id && !linked && <button className="btn bad" style={{ marginRight: 'auto' }} onClick={async () => { if (confirm('Apagar este compromisso?') && await deleteRow('calendar_events', ev.id!)) onClose(); }}><Ico n="trash" s={16} /> Apagar</button>}
      {ev.meeting_id && <button className="btn" style={{ marginRight: 'auto' }} onClick={() => { onClose(); go('reunioes', ev.meeting_id!); }}>Abrir reunião</button>}
      {ev.entry_id && <button className="btn" style={{ marginRight: 'auto' }} onClick={() => { onClose(); go('financeiro', 'despesa:' + ev.entry_id); }}>Abrir no financeiro</button>}
      <button className="btn" onClick={onClose}>Cancelar</button><button className="btn pri" onClick={() => void save()}><Ico n="check" s={16} /> Salvar</button></>}>
      {linked && <p className="mut">Este compromisso vem {ev.entry_id ? 'de uma conta do financeiro' : 'de uma reunião'}. Aqui dá para remarcar e concluir; o resto se edita lá.</p>}
      <Field label="Título"><input value={f.title} disabled={linked} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
      {!linked && <Field label="Tipo"><div className="seg">{(['lembrete', 'acompanhamento'] as Ev['kind'][]).map((k) => <button key={k} type="button" className={f.kind === k ? 'on' : ''} onClick={() => setF({ ...f, kind: k })}><Ico n={KIND[k].icon} s={14} />{KIND[k].label}</button>)}</div></Field>}
      <div className="grid3">
        <Field label="Dia"><input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        {!f.all_day && <Field label="Horário (24 h)"><input type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></Field>}
        <Field label="Avisar antes"><select value={f.remind_min} onChange={(e) => setF({ ...f, remind_min: Number(e.target.value) })}>{[[0, 'Na hora'], [10, '10 min'], [30, '30 min'], [60, '1 hora'], [1440, '1 dia']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
      </div>
      {!linked && <>
        <label className="check"><input type="checkbox" checked={f.all_day} onChange={(e) => setF({ ...f, all_day: e.target.checked })} /><span><b>Dia todo</b></span></label>
        <Field label="Descrição"><textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <div className="grid3">
          <Field label="Cliente (lead)"><select value={f.lead_id} onChange={(e) => setF({ ...f, lead_id: e.target.value })}><option value="">Nenhum</option>{db.leads.map((l) => <option key={l.id} value={l.id}>{l.empresa}</option>)}</select></Field>
          <Field label="Valor (opcional)"><div className="money"><span>R$</span><input inputMode="decimal" defaultValue={centsToInput(f.amount)} onChange={(e) => setF({ ...f, amount: toCents(e.target.value) })} /></div></Field>
          {f.kind === 'lembrete' && <Field label="Cor"><div className="colors">{['#3b82f6', '#0ea5a4', '#d946a8', '#ff7a1a', '#1f9d6b'].map((c) => <button type="button" key={c} className={f.color === c ? 'on' : ''} style={{ background: c }} onClick={() => setF({ ...f, color: c })} aria-label={`Cor ${c}`} />)}</div></Field>}
        </div>
      </>}
      <label className="check"><input type="checkbox" checked={f.done} onChange={(e) => setF({ ...f, done: e.target.checked })} /><span><b>Concluído</b>{ev.meeting_id && <small>Marca a reunião como realizada.</small>}</span></label>
    </Modal>
  );
}

export default function Calendar() {
  const { arg, clearArg } = useNav();
  const { rows } = useLive<Ev>('calendar_events');
  const [mode, setMode] = useState<'mes' | 'semana'>('mes');
  const [ref, setRef] = useState(spYmd());
  const [day, setDay] = useState<string | null>(null);
  const [edit, setEdit] = useState<Partial<Ev> | null>(null);
  const [kinds, setKinds] = useState<Ev['kind'][]>(['reuniao', 'conta', 'acompanhamento', 'lembrete']);
  useEffect(() => { if (arg) { const e = rows.find((x) => x.id === arg); if (e) { setEdit(e); setRef(evDay(e)); } clearArg(); } }, [arg, rows.length]); // eslint-disable-line
  const map = byDay(rows.filter((e) => kinds.includes(e.kind)));
  const hoje = spYmd();
  const days = mode === 'mes' ? Array.from({ length: 42 }, (_, i) => addDaysYmd(weekStart(monthStart(ref)), i)) : Array.from({ length: 7 }, (_, i) => addDaysYmd(weekStart(ref), i));
  const move = (n: number) => setRef(mode === 'mes' ? addMonthsYmd(ref, n) : addDaysYmd(ref, 7 * n));
  const title = mode === 'mes' ? mesLongo(ref) : `Semana de ${days[0].slice(8)}/${days[0].slice(5, 7)} a ${days[6].slice(8)}/${days[6].slice(5, 7)}`;
  return (
    <>
      <div className="ph">
        <div><h1>Calendário</h1><p>Reuniões, retornos, contas e lembretes num lugar só. Remarcar aqui atualiza a reunião e o financeiro.</p></div>
        <div className="acts"><button className="btn pri" onClick={() => setEdit({ kind: 'lembrete', starts_at: fromSp(ref, '09:00') })}><Ico n="plus" s={16} /> Novo compromisso</button></div>
      </div>
      <div className="tbar">
        <div className="calnav"><button className="ib" onClick={() => move(-1)} aria-label="Anterior"><Ico n="arrow" s={16} style={{ transform: 'rotate(180deg)' }} /></button><button className="btn sm" onClick={() => setRef(hoje)}>Hoje</button><button className="ib" onClick={() => move(1)} aria-label="Próximo"><Ico n="arrow" s={16} /></button><b className="caltitle">{title}</b></div>
        <div className="seg"><button className={mode === 'semana' ? 'on' : ''} onClick={() => setMode('semana')}>Semana</button><button className={mode === 'mes' ? 'on' : ''} onClick={() => setMode('mes')}>Mês</button></div>
        <div className="kfilter">{(Object.keys(KIND) as Ev['kind'][]).map((k) => <label key={k} className={'kf' + (kinds.includes(k) ? ' on' : '')} style={{ '--c': KIND[k].color } as React.CSSProperties}><input type="checkbox" checked={kinds.includes(k)} onChange={() => setKinds(kinds.includes(k) ? kinds.filter((x) => x !== k) : [...kinds, k])} /><Ico n={KIND[k].icon} s={13} />{KIND[k].label}</label>)}</div>
      </div>
      <div className={'bigcal ' + mode}>
        {(mode === 'mes' ? ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'] : days.map((d) => `${DIAS_SEMANA[weekday(d)]} ${d.slice(8)}`)).map((d) => <div key={d} className="bc-dow">{d}</div>)}
        {days.map((d) => { const evs = map.get(d) || []; return (
          <div key={d} className={'bc-d' + (mode === 'mes' && d.slice(0, 7) !== ref.slice(0, 7) ? ' off' : '') + (d === hoje ? ' today' : '')}>
            <button className="bc-n" onClick={() => setDay(d)} aria-label={`Ver o dia ${diaLongo(d)}`}>{Number(d.slice(8))}</button>
            <div className="bc-evs">
              {evs.slice(0, mode === 'mes' ? 3 : 20).map((e) => <button key={e.id} className={'bc-e' + (e.done ? ' done' : '')} style={{ '--c': evColor(e) } as React.CSSProperties} onClick={() => setEdit(e)} title={e.title}><Ico n={KIND[e.kind].icon} s={11} /><span>{e.all_day ? '' : spHm(e.starts_at) + ' '}{e.title}</span></button>)}
              {mode === 'mes' && evs.length > 3 && <button className="bc-more" onClick={() => setDay(d)}>+{evs.length - 3} mais</button>}
            </div>
          </div>); })}
      </div>
      {day && <DayModal day={day} onClose={() => setDay(null)} />}
      {edit && <EventModal ev={edit} onClose={() => setEdit(null)} />}
    </>
  );
}
