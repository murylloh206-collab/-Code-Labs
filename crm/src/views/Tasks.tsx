import React, { useEffect, useState } from 'react';
import { Avatar, Empty, Field, Modal } from '../components';
import { Ico } from '../icons';
import { useNav } from '../App';
import { actions, personName, toast, useDb } from '../lib/store';
import { can, useAuth } from '../lib/auth';
import { DIFF, type Difficulty, type Task } from '../types';
import { addDays, dateBR, today, ymd } from '../lib/util';
import { TaskRow } from './Dashboard';

type Tab = 'hoje' | 'atrasadas' | 'proximas' | 'feitas' | 'todas';

export default function Tasks() {
  const db = useDb();
  const { profile: me } = useAuth();
  const { arg, clearArg } = useNav();
  const [tab, setTab] = useState<Tab>('hoje');
  const [who, setWho] = useState<string>('eu');
  const [novo, setNovo] = useState(false);
  const [reps, setReps] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { if (arg === 'nova') setNovo(true); else if (arg) setOpen(arg); if (arg) clearArg(); }, [arg]); // eslint-disable-line
  if (!me) return null;
  const owner = can.manageTasks(me);
  const seesTeam = can.admin(me);
  const people = db.team.filter((p) => p.active);

  const base = db.tasks.filter((t) => (who === 'todos' ? true : who === 'eu' ? t.assignee === me.id : t.assignee === who));
  const td = today();
  const list = base.filter((t) => {
    if (tab === 'hoje') return t.due_date === td || (t.status === 'done' && t.done_at?.slice(0, 10) === td && t.due_date <= td);
    if (tab === 'atrasadas') return t.status === 'todo' && t.due_date < td;
    if (tab === 'proximas') return t.status === 'todo' && t.due_date > td;
    if (tab === 'feitas') return t.status === 'done';
    return true;
  }).sort((a, b) => (a.status === b.status ? 0 : a.status === 'todo' ? -1 : 1) || (tab === 'feitas' ? (b.done_at || '').localeCompare(a.done_at || '') : a.due_date.localeCompare(b.due_date)) || b.difficulty - a.difficulty);
  const count = (t: Tab) => base.filter((x) => (t === 'hoje' ? x.due_date === td && x.status === 'todo' : t === 'atrasadas' ? x.status === 'todo' && x.due_date < td : t === 'proximas' ? x.status === 'todo' && x.due_date > td : false)).length;

  const week = ymd(addDays(new Date(), -6));
  const doneWeek = base.filter((t) => t.status === 'done' && (t.done_at || '').slice(0, 10) >= week);
  const dueWeek = base.filter((t) => t.due_date >= week && t.due_date <= td);
  const rate = dueWeek.length ? Math.round((dueWeek.filter((t) => t.status === 'done').length / dueWeek.length) * 100) : 0;
  const hard = doneWeek.filter((t) => t.difficulty === 3).length;

  const groups = (() => {
    if (who !== 'todos') return [{ key: '', items: list }];
    const m = new Map<string, Task[]>();
    list.forEach((t) => { if (!m.has(t.assignee)) m.set(t.assignee, []); m.get(t.assignee)!.push(t); });
    return [...m.entries()].map(([k, items]) => ({ key: k, items }));
  })();

  return (
    <>
      <div className="ph">
        <div><h1>Tasks</h1><p>{owner ? 'Distribua as tarefas do dia. Cada pessoa marca como feita quando terminar.' : 'As tarefas que o admin geral passou para você. Marque como feita quando terminar.'}</p></div>
        {owner && <div className="acts"><button className="btn" onClick={() => setReps(true)}><Ico n="repeat" s={16} /> Tasks que repetem</button><button className="btn pri" onClick={() => setNovo(true)}><Ico n="plus" s={16} /> Nova task</button></div>}
      </div>

      <div className="tbar">
        <div className="seg">
          {(['hoje', 'atrasadas', 'proximas', 'feitas', 'todas'] as Tab[]).map((t) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{{ hoje: 'Hoje', atrasadas: 'Atrasadas', proximas: 'Próximas', feitas: 'Feitas', todas: 'Todas' }[t]}{count(t) > 0 && <span className="cnt">{count(t)}</span>}</button>)}
        </div>
        {seesTeam && people.length > 1 && (
          <div className="people">
            <button className={who === 'eu' ? 'on' : ''} onClick={() => setWho('eu')}>Eu</button>
            {people.filter((p) => p.id !== me.id).map((p) => <button key={p.id} className={who === p.id ? 'on' : ''} onClick={() => setWho(p.id)}><Avatar name={p.name} size={22} />{p.name.split(' ')[0]}</button>)}
            <button className={who === 'todos' ? 'on' : ''} onClick={() => setWho('todos')}>Todos</button>
          </div>
        )}
      </div>

      <div className="tstats">
        <div><small>Feitas nos últimos 7 dias</small><b>{doneWeek.length}</b></div>
        <div><small>Cumprimento no prazo</small><b>{dueWeek.length ? `${rate}%` : '—'}</b></div>
        <div><small>Difíceis concluídas</small><b>{hard}</b></div>
        <div><small>Pendentes no total</small><b>{base.filter((t) => t.status === 'todo').length}</b></div>
      </div>

      <div className="card">
        {list.length ? groups.map((g) => (
          <div key={g.key} className="tgroup">
            {g.key && <h4><Avatar name={personName(g.key)} size={26} />{personName(g.key)}<em>{g.items.filter((t) => t.status === 'done').length}/{g.items.length}</em></h4>}
            {g.items.map((t) => <TaskRow key={t.id} t={t} mine={t.assignee === me.id || owner} onOpen={() => setOpen(t.id)} />)}
          </div>
        )) : <Empty icon="task" title={tab === 'hoje' ? 'Nada para hoje' : tab === 'atrasadas' ? 'Nenhuma atrasada' : tab === 'feitas' ? 'Nenhuma task concluída ainda' : 'Nenhuma task aqui'} text={owner ? 'Use "Nova task" para distribuir o trabalho do dia.' : 'Quando o admin geral passar uma task para você, ela aparece aqui e você recebe um aviso.'} />}
      </div>

      {novo && <NewTask onClose={() => setNovo(false)} />}
      {reps && <Repeating onClose={() => setReps(false)} />}
      {open && db.tasks.find((t) => t.id === open) && <TaskDetail t={db.tasks.find((t) => t.id === open)!} onClose={() => setOpen(null)} />}
    </>
  );
}

function DiffPick({ v, set }: { v: Difficulty; set: (d: Difficulty) => void }) {
  return <div className="seg diff">{([1, 2, 3] as Difficulty[]).map((d) => <button type="button" key={d} className={v === d ? 'on' : ''} style={{ '--c': DIFF[d].color } as React.CSSProperties} onClick={() => set(d)}>{DIFF[d].label}</button>)}</div>;
}

function NewTask({ onClose }: { onClose: () => void }) {
  const db = useDb();
  const { profile: me } = useAuth();
  const people = db.team.filter((p) => p.active);
  const [f, setF] = useState({ title: '', description: '', difficulty: 2 as Difficulty, due: today(), repeat: 'none' as 'none' | 'daily' | 'weekdays' });
  const [to, setTo] = useState<string[]>(people.length === 1 ? [people[0].id] : []);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!f.title.trim()) { toast('Escreva o que precisa ser feito.', 'erro'); return; }
    if (!to.length) { toast('Escolha para quem é a task.', 'erro'); return; }
    setBusy(true);
    let ok = true;
    for (const a of to) {
      const base = { title: f.title.trim(), description: f.description.trim(), assignee: a, difficulty: f.difficulty };
      ok = (f.repeat === 'none' ? await actions.createTask({ ...base, due_date: f.due }) : await actions.createTemplate({ ...base, repeat: f.repeat })) && ok;
    }
    setBusy(false);
    if (ok) { toast(to.length > 1 ? `Task enviada para ${to.length} pessoas.` : `Task enviada para ${to[0] === me?.id ? 'você' : personName(to[0])}.`); onClose(); }
  };
  return (
    <Modal title="Nova task" onClose={onClose} foot={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn pri" disabled={busy} onClick={() => void save()}><Ico n="check" s={16} /> Enviar task</button></>}>
      <Field label="O que precisa ser feito *"><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Ex.: Responder os leads de ontem" autoFocus maxLength={200} /></Field>
      <Field label="Detalhes (opcional)"><textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Passo a passo, links, o que é considerado pronto…" /></Field>
      <Field label="Para quem">
        <div className="pick">{people.map((p) => <button type="button" key={p.id} className={to.includes(p.id) ? 'on' : ''} onClick={() => setTo(to.includes(p.id) ? to.filter((x) => x !== p.id) : [...to, p.id])}><Avatar name={p.name} size={24} />{p.id === me?.id ? `${p.name} (eu)` : p.name}{p.hidden && <span className="chip n" title="Só você vê esta pessoa">só você vê</span>}</button>)}</div>
      </Field>
      <Field label="Dificuldade"><DiffPick v={f.difficulty} set={(d) => setF({ ...f, difficulty: d })} /></Field>
      <div className="grid2">
        <Field label="Repetir">
          <select value={f.repeat} onChange={(e) => setF({ ...f, repeat: e.target.value as typeof f.repeat })}><option value="none">Não repetir</option><option value="weekdays">Todo dia útil (seg a sex)</option><option value="daily">Todo dia</option></select>
        </Field>
        {f.repeat === 'none' ? (
          <Field label="Para o dia">
            <input type="date" value={f.due} min={today()} onChange={(e) => setF({ ...f, due: e.target.value })} />
          </Field>
        ) : <Field label="Começa"><input value="Hoje" disabled /></Field>}
      </div>
      {f.repeat === 'none' && <div className="quick">{[0, 1, 2, 7].map((n) => { const d = ymd(addDays(new Date(), n)); return <button type="button" key={n} className={'chip ' + (f.due === d ? '' : 'n')} onClick={() => setF({ ...f, due: d })}>{n === 0 ? 'Hoje' : n === 1 ? 'Amanhã' : n === 7 ? 'Daqui 1 semana' : dateBR(d)}</button>; })}</div>}
    </Modal>
  );
}

function TaskDetail({ t, onClose }: { t: Task; onClose: () => void }) {
  const { profile: me } = useAuth();
  const db = useDb();
  const owner = can.manageTasks(me);
  const mine = t.assignee === me?.id;
  const [f, setF] = useState({ title: t.title, description: t.description, difficulty: t.difficulty, due_date: t.due_date, assignee: t.assignee });
  const [note, setNote] = useState(t.note);
  const dirty = f.title !== t.title || f.description !== t.description || f.difficulty !== t.difficulty || f.due_date !== t.due_date || f.assignee !== t.assignee;
  return (
    <Modal title={owner ? 'Editar task' : 'Task'} onClose={onClose} foot={<>
      {owner && <button className="btn bad" style={{ marginRight: 'auto' }} onClick={() => { if (confirm('Apagar esta task?')) { void actions.deleteTask(t.id); onClose(); } }}><Ico n="trash" s={16} /> Apagar</button>}
      {owner && dirty && <button className="btn" onClick={async () => { if (await actions.updateTask(t.id, f)) toast('Task atualizada.'); }}>Salvar alterações</button>}
      {(mine || owner) && <button className={'btn ' + (t.status === 'done' ? '' : 'pri')} onClick={async () => { if (await actions.setDone(t.id, t.status !== 'done', note)) { toast(t.status === 'done' ? 'Task reaberta.' : 'Boa! Task concluída.'); onClose(); } }}><Ico n="check" s={16} /> {t.status === 'done' ? 'Reabrir' : 'Marcar como feita'}</button>}
    </>}>
      {owner ? <>
        <Field label="Título"><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={200} /></Field>
        <Field label="Detalhes"><textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <div className="grid2">
          <Field label="Para quem"><select value={f.assignee} onChange={(e) => setF({ ...f, assignee: e.target.value })}>{db.team.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <Field label="Dia"><input type="date" value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} /></Field>
        </div>
        <Field label="Dificuldade"><DiffPick v={f.difficulty} set={(d) => setF({ ...f, difficulty: d })} /></Field>
      </> : <>
        <h2 className="td-t">{t.title}</h2>
        <div className="td-m"><span className="dchip" style={{ '--c': DIFF[t.difficulty].color } as React.CSSProperties}>{DIFF[t.difficulty].label}</span><span className="chip n">{t.due_date === today() ? 'Hoje' : dateBR(t.due_date)}</span>{t.template_id && <span className="chip n">Repete</span>}</div>
        {t.description ? <p className="td-d">{t.description}</p> : <p className="mut">Sem detalhes.</p>}
      </>}
      <div className="td-info"><span>Criada por <b>{personName(t.created_by)}</b> em {dateBR(t.created_at)}</span>{t.done_at && <span>Feita em <b>{dateBR(t.done_at)} às {new Date(t.done_at).toTimeString().slice(0, 5)}</b></span>}</div>
      {(mine || t.note) && <Field label="Comentário de quem fez" hint={mine ? 'Salvo quando você marcar como feita.' : undefined}><textarea value={note} disabled={!mine} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: Respondi 4 leads, 1 pediu proposta." /></Field>}
    </Modal>
  );
}

function Repeating({ onClose }: { onClose: () => void }) {
  const db = useDb();
  return (
    <Modal title="Tasks que repetem" onClose={onClose} wide foot={<button className="btn" onClick={onClose}>Fechar</button>}>
      <p className="mut">Essas tasks são criadas sozinhas todo dia para a pessoa escolhida, assim que alguém da equipe abre o CRM. Para criar uma nova, use "Nova task" e escolha "Repetir".</p>
      {db.templates.length ? <table className="tb"><thead><tr><th>Task</th><th>Para</th><th>Quando</th><th>Dificuldade</th><th /></tr></thead><tbody>
        {db.templates.map((r) => <tr key={r.id} style={{ opacity: r.active ? 1 : 0.5 }}>
          <td><b>{r.title}</b></td><td>{personName(r.assignee)}</td><td>{r.repeat === 'daily' ? 'Todo dia' : 'Dias úteis'}</td>
          <td><span className="dchip" style={{ '--c': DIFF[r.difficulty].color } as React.CSSProperties}>{DIFF[r.difficulty].label}</span></td>
          <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}><button className="btn sm" onClick={() => void actions.toggleTemplate(r.id, !r.active)}>{r.active ? 'Pausar' : 'Retomar'}</button> <button className="btn sm bad" onClick={() => { if (confirm('Parar de criar esta task? As que já existem continuam.')) void actions.deleteTemplate(r.id); }}><Ico n="trash" s={14} /></button></td>
        </tr>)}
      </tbody></table> : <Empty icon="repeat" title="Nenhuma task repetida" text='Ex.: "Responder leads do dia", todo dia útil, para o Davi.' />}
    </Modal>
  );
}
