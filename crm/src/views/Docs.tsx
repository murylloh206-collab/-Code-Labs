import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CLoader, Ico } from '../icons';
import { Field, Empty, Modal } from '../components';
import { useNav } from '../App';
import { actions, toast, useDb } from '../lib/store';
import { api } from '../lib/api';
import { DOC_KINDS, SLOTS, investBlocks, makeDoc } from '../lib/docTemplates';
import { pdfName, renderDoc } from '../lib/pdf';
import { dateBR, fileToDataUrl, uid } from '../lib/util';
import type { Block, DocData, DocKind, Lead, Section } from '../types';

const BLOCK_LABEL: Record<Block['t'], string> = { p: 'Texto', h3: 'Subtítulo', ul: 'Lista', table: 'Tabela', callout: 'Destaque', figure: 'Tela', sign: 'Assinaturas' };
const NEW_BLOCK: Record<Block['t'], () => Block> = {
  p: () => ({ t: 'p', text: '' }), h3: () => ({ t: 'h3', text: '' }), ul: () => ({ t: 'ul', items: [''] }),
  table: () => ({ t: 'table', head: ['Coluna 1', 'Coluna 2'], rows: [['', '']] }), callout: () => ({ t: 'callout', text: '', tone: 'cinza' }),
  figure: () => ({ t: 'figure', src: '', caption: '' }), sign: () => ({ t: 'sign', left: 'Nome\nCONTRATADA', right: 'Nome\nCONTRATANTE' }),
};

function BlockEditor({ b, onChange, onDelete, onMove }: { b: Block; onChange: (b: Block) => void; onDelete: () => void; onMove: (d: -1 | 1) => void }) {
  return (
    <div className="blk">
      <span className="k">{BLOCK_LABEL[b.t]}</span>
      <div className="body">
        {(b.t === 'p') && <textarea rows={3} value={b.text} onChange={(e) => onChange({ ...b, text: e.target.value })} />}
        {(b.t === 'h3') && <input value={b.text} onChange={(e) => onChange({ ...b, text: e.target.value })} />}
        {(b.t === 'ul') && <textarea rows={Math.max(3, b.items.length)} value={b.items.join('\n')} onChange={(e) => onChange({ ...b, items: e.target.value.split('\n') })} placeholder="Um item por linha" />}
        {(b.t === 'table') && <><textarea rows={Math.max(3, b.rows.length + 1)} value={[b.head, ...b.rows].map((r) => r.join(' | ')).join('\n')} onChange={(e) => { const ls = e.target.value.split('\n').map((l) => l.split('|').map((c) => c.trim())); const head = ls[0] || ['']; onChange({ ...b, head, rows: ls.slice(1).map((r) => head.map((_, i) => r[i] || '')) }); }} /><small style={{ color: 'var(--mut)' }}>Uma linha por linha da tabela, colunas separadas por | . A primeira linha é o cabeçalho.</small></>}
        {(b.t === 'callout') && <><textarea rows={2} value={b.text} onChange={(e) => onChange({ ...b, text: e.target.value })} /><select className="inp" value={b.tone || 'cinza'} onChange={(e) => onChange({ ...b, tone: e.target.value as 'cinza' | 'lime' | 'amarelo' })}><option value="cinza">Cinza</option><option value="lime">Lime (dica)</option><option value="amarelo">Amarelo (atenção)</option></select></>}
        {(b.t === 'figure') && <>
          {b.src ? <img src={b.src} alt="" style={{ maxHeight: 110, maxWidth: '100%', objectFit: 'contain', borderRadius: 8, border: '1px solid var(--line)' }} /> : <small style={{ color: 'var(--bad)' }}>Sem imagem. Escolha um arquivo abaixo.</small>}
          <input type="file" accept="image/*" onChange={async (e) => { const f = e.target.files?.[0]; if (f) onChange({ ...b, src: await fileToDataUrl(f, 1700) }); }} />
          <input placeholder="Legenda da tela" value={b.caption} onChange={(e) => onChange({ ...b, caption: e.target.value })} />
        </>}
        {(b.t === 'sign') && <div className="grid2"><textarea rows={2} value={b.left} onChange={(e) => onChange({ ...b, left: e.target.value })} /><textarea rows={2} value={b.right} onChange={(e) => onChange({ ...b, right: e.target.value })} /></div>}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <button className="ib" style={{ width: 28, height: 24 }} onClick={() => onMove(-1)} aria-label="Subir"><Ico n="up" s={12} /></button>
        <button className="ib" style={{ width: 28, height: 24 }} onClick={() => onMove(1)} aria-label="Descer"><Ico n="down" s={12} /></button>
        <button className="ib" style={{ width: 28, height: 24 }} onClick={onDelete} aria-label="Remover bloco"><Ico n="x" s={12} /></button>
      </div>
    </div>
  );
}

function Preview({ doc }: { doc: DocData }) {
  const db = useDb();
  const [html, setHtml] = useState('');
  const [busy, setBusy] = useState(true);
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  const [h, setH] = useState(1200);
  const emp = db.settings.empresa;
  useEffect(() => {
    let on = true; setBusy(true);
    const t = setTimeout(async () => { try { const x = await renderDoc(doc, emp); if (on) setHtml(x); } finally { if (on) setBusy(false); } }, 500);
    return () => { on = false; clearTimeout(t); };
  }, [doc, emp]);
  useEffect(() => { const el = wrap.current; if (!el) return; const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el); setW(el.clientWidth); return () => ro.disconnect(); }, []);
  const k = Math.min(1, (w - 8) / 794);
  return (
    <div ref={wrap} style={{ position: 'relative', minHeight: 300 }}>
      {busy && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: 60, zIndex: 2, pointerEvents: 'none' }}><CLoader size={44} label="Montando o PDF…" /></div>}
      {html && <div style={{ height: h * k, opacity: busy ? 0.35 : 1, transition: 'opacity .25s' }}><iframe title="Prévia do PDF" srcDoc={html} sandbox="allow-same-origin" style={{ width: 794, height: h, transform: `scale(${k})`, transformOrigin: 'top left' }} onLoad={(e) => { const d = (e.target as HTMLIFrameElement).contentDocument; if (d) setH(d.documentElement.scrollHeight + 8); }} /></div>}
    </div>
  );
}

function Studio({ initial, onBack }: { initial: DocData; onBack: () => void }) {
  const db = useDb();
  const [doc, setDoc] = useState(initial);
  const [valor, setValor] = useState(String(db.leads.find((l) => l.id === initial.leadId)?.valor || 1200));
  const [entrada, setEntrada] = useState(50);
  const [prazo, setPrazo] = useState(30);
  const [exporting, setExporting] = useState(false);
  const [perguntar, setPerguntar] = useState(false);
  const lead = db.leads.find((l) => l.id === doc.leadId);
  const ctx = useCallback((l?: Lead) => ({ lead: l, empresa: db.settings.empresa, valor: Number(valor.replace(/\./g, '').replace(',', '.')) || 0, entrada, prazo }), [db.settings.empresa, valor, entrada, prazo]);

  const upd = (p: Partial<DocData>) => setDoc((d) => ({ ...d, ...p, atualizadoEm: new Date().toISOString() }));
  const updSec = (id: string, fn: (s: Section) => Section) => upd({ sections: doc.sections.map((s) => (s.id === id ? fn(s) : s)) });
  const regen = () => { if (confirm('Refazer todo o texto com os dados acima? O que você editou nas seções será substituído (as telas anexadas são mantidas).')) {
    const fresh = makeDoc(doc.kind, ctx(lead));
    const figs = doc.sections.flatMap((s, si) => s.blocks.filter((b) => b.t === 'figure' && (b as { src: string }).src).map((b) => ({ si, b })));
    figs.forEach(({ si, b }) => { const t = fresh.sections[Math.min(si, fresh.sections.length - 1)]; t.blocks.push(b); });
    setDoc({ ...doc, ...{ titulo: fresh.titulo, subtitulo: fresh.subtitulo, cliente: fresh.cliente, sections: fresh.sections, cidadeData: fresh.cidadeData } });
    toast('Texto refeito com os dados novos.'); } };
  const pickLead = (id: string) => { const l = db.leads.find((x) => x.id === id); if (l) { setValor(String(l.valor || valor)); const f = makeDoc(doc.kind, { ...ctx(l), valor: l.valor || Number(valor) || 0 }); setDoc({ ...f, id: doc.id, criadoEm: doc.criadoEm }); } };
  const slots = SLOTS[doc.kind];
  const slotHas = (label: string) => doc.sections.some((s) => s.blocks.some((b) => b.t === 'figure' && (b as { caption: string; src: string }).src && (b as { caption: string }).caption === (slots.find((x) => x.label === label)?.caption)));
  const addSlot = async (label: string, f: File) => {
    const slot = slots.find((x) => x.label === label)!; const src = await fileToDataUrl(f, 1700);
    const si = Math.min(slot.section, doc.sections.length - 1);
    setDoc((d) => ({ ...d, sections: d.sections.map((s, i) => (i === si ? { ...s, blocks: [...s.blocks.filter((b) => !(b.t === 'figure' && b.caption === slot.caption)), { t: 'figure', src, caption: slot.caption } as Block] } : s)) }));
    toast('Tela adicionada ao PDF.');
  };

  const save = () => { actions.saveDoc(doc); toast('Rascunho salvo.'); };
  const exportPdf = async () => {
    setExporting(true);
    try {
      const html = await renderDoc(doc, db.settings.empresa);
      actions.saveDoc(doc);
      const r = await api.savePdf(html, pdfName(doc));
      if (r.ok) { toast('PDF gerado!'); if (lead && doc.kind === 'proposta' && !doc.enviadaEm) setPerguntar(true); }
      else if (!('canceled' in r && r.canceled)) toast('Não consegui gerar o PDF. ' + ((r as { error?: string }).error || ''), 'erro');
    } finally { setExporting(false); }
  };

  /** Proposta enviada ao cliente: fica registrada no documento e no lead, e avança a etapa (ou vira sugestão). */
  const registrarEnvio = () => {
    if (!lead) return;
    const d = { ...doc, enviadaEm: new Date().toISOString() };
    setDoc(d); actions.saveDoc(d); setPerguntar(false);
    const moveu = actions.registerProposal(lead.id, doc.titulo || 'Proposta comercial');
    toast(moveu ? 'Envio registrado. O lead foi para "Proposta enviada".' : 'Envio registrado no histórico do lead.');
  };

  return (
    <>
      <div className="ph">
        <div><button className="btn gh sm" onClick={onBack} style={{ marginLeft: -10 }}><Ico n="arrow" s={14} style={{ transform: 'rotate(180deg)' }} /> Todos os documentos</button><h1>{DOC_KINDS.find((k) => k.id === doc.kind)?.label}</h1><p>Texto já escrito no padrão <Cd />. Ajuste o que quiser e veja o PDF ao lado.</p></div>
        <div className="acts">
          {doc.kind === 'proposta' && lead && (doc.enviadaEm
            ? <span className="chip g" title="Envio registrado no lead"><Ico n="check" s={12} /> Enviada em {new Date(doc.enviadaEm).toLocaleDateString('pt-BR')}</span>
            : <button className="btn" onClick={registrarEnvio} title="Registra no lead que a proposta foi enviada ao cliente"><Ico n="send" s={16} /> Registrar envio ao cliente</button>)}
          <button className="btn" onClick={save}><Ico n="check" s={16} /> Salvar rascunho</button><button className="btn pri" onClick={exportPdf} disabled={exporting}><Ico n="down" s={16} /> {exporting ? 'Gerando…' : 'Gerar PDF'}</button></div>
      </div>
      {perguntar && lead && <Modal title="A proposta foi enviada ao cliente?" onClose={() => setPerguntar(false)} foot={<><button className="btn" onClick={() => setPerguntar(false)}>Ainda não</button><button className="btn pri" onClick={registrarEnvio}><Ico n="send" s={15} /> Sim, registrar envio</button></>}>
        <p>Registrar o envio coloca a proposta no histórico de <b>{lead.empresa}</b>{lead.estagioManual ? ' e sugere a etapa "Proposta enviada" (a etapa atual foi escolhida à mão).' : ' e move o lead para "Proposta enviada".'}</p>
        <p className="mut" style={{ fontSize: 13 }}>Se ainda vai mandar, use depois o botão “Registrar envio ao cliente”.</p>
      </Modal>}
      <div className="studio">
        <div className="editor">
          <div className="sec">
            <header><b>Dados do documento</b></header>
            <div className="grid2">
              <Field label="Cliente (lead)" span={2}><select value={doc.leadId || ''} onChange={(e) => { if (e.target.value) pickLead(e.target.value); else upd({ leadId: undefined }); }}><option value="">Sem lead (preencher à mão)</option>{db.leads.map((l) => <option key={l.id} value={l.id}>{l.empresa}</option>)}</select></Field>
              <Field label="Título da capa"><input value={doc.titulo} onChange={(e) => upd({ titulo: e.target.value })} /></Field>
              <Field label="Subtítulo da capa"><input value={doc.subtitulo} onChange={(e) => upd({ subtitulo: e.target.value })} /></Field>
              <Field label="Nome do cliente"><input value={doc.cliente} onChange={(e) => upd({ cliente: e.target.value })} /></Field>
              <Field label="Cidade e data da capa"><input value={doc.cidadeData} onChange={(e) => upd({ cidadeData: e.target.value })} /></Field>
              {['proposta', 'plano', 'contrato', 'escopo'].includes(doc.kind) && <>
                <Field label="Valor total (R$)"><input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" /></Field>
                <Field label="Entrada (%)"><input type="number" min={0} max={100} value={entrada} onChange={(e) => setEntrada(Number(e.target.value))} /></Field>
                <Field label="Prazo (dias)"><input type="number" min={1} value={prazo} onChange={(e) => setPrazo(Number(e.target.value))} /></Field>
              </>}
            </div>
            <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={regen}><Ico n="refresh" s={14} /> Refazer o texto com esses dados</button>
          </div>
          {slots.length > 0 && (
            <div className="sec">
              <header><b>Telas para o PDF</b><span className="chip">{slots.filter((s) => slotHas(s.label)).length}/{slots.length}</span></header>
              <small style={{ color: 'var(--mut)' }}>Arraste um print aqui ou clique. Ele entra na página certa com a legenda.</small>
              {slots.map((s) => <Slot key={s.label} label={s.label} done={slotHas(s.label)} onFile={(f) => addSlot(s.label, f)} />)}
            </div>
          )}
          <div className="sec" style={{ background: 'transparent', border: 0, padding: 0 }}>
            {doc.sections.map((s, si) => (
              <div key={s.id} className="sec" style={{ marginBottom: 10 }}>
                <header><span className="eb">SEÇÃO {si + 1}</span><b /><button className="ib" style={{ width: 30, height: 30 }} disabled={si === 0} onClick={() => { const a = [...doc.sections]; [a[si - 1], a[si]] = [a[si], a[si - 1]]; upd({ sections: a }); }} aria-label="Subir seção"><Ico n="up" s={14} /></button><button className="ib" style={{ width: 30, height: 30 }} disabled={si === doc.sections.length - 1} onClick={() => { const a = [...doc.sections]; [a[si + 1], a[si]] = [a[si], a[si + 1]]; upd({ sections: a }); }} aria-label="Descer seção"><Ico n="down" s={14} /></button><button className="ib" style={{ width: 30, height: 30 }} onClick={() => confirm('Remover esta seção?') && upd({ sections: doc.sections.filter((x) => x.id !== s.id) })} aria-label="Remover seção"><Ico n="trash" s={14} /></button></header>
                <div className="grid2"><Field label="Etiqueta azul"><input value={s.eyebrow} onChange={(e) => updSec(s.id, (x) => ({ ...x, eyebrow: e.target.value }))} /></Field><Field label="Título"><input value={s.title} onChange={(e) => updSec(s.id, (x) => ({ ...x, title: e.target.value }))} /></Field></div>
                {s.blocks.map((b, bi) => <BlockEditor key={bi} b={b} onChange={(nb) => updSec(s.id, (x) => ({ ...x, blocks: x.blocks.map((y, i) => (i === bi ? nb : y)) }))} onDelete={() => updSec(s.id, (x) => ({ ...x, blocks: x.blocks.filter((_, i) => i !== bi) }))} onMove={(d) => updSec(s.id, (x) => { const a = [...x.blocks]; const j = bi + d; if (j < 0 || j >= a.length) return x; [a[bi], a[j]] = [a[j], a[bi]]; return { ...x, blocks: a }; })} />)}
                <select className="inp" value="" onChange={(e) => { if (e.target.value) updSec(s.id, (x) => ({ ...x, blocks: [...x.blocks, NEW_BLOCK[e.target.value as Block['t']]()] })); }}><option value="">+ Adicionar bloco…</option>{(Object.keys(BLOCK_LABEL) as Block['t'][]).map((t) => <option key={t} value={t}>{BLOCK_LABEL[t]}</option>)}</select>
              </div>
            ))}
            <button className="btn" onClick={() => upd({ sections: [...doc.sections, { id: uid(), eyebrow: `${String(doc.sections.length + 1).padStart(2, '0')} · NOVA SEÇÃO`, title: 'Título da seção', blocks: [{ t: 'p', text: '' }] }] })}><Ico n="plus" s={16} /> Adicionar seção</button>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}><input type="checkbox" checked={doc.closing} onChange={(e) => upd({ closing: e.target.checked })} /> Página final azul “Powered By <Cd />”</label>
          </div>
        </div>
        <div className="prevwrap"><Preview doc={doc} /></div>
      </div>
    </>
  );
}

const Cd = () => <>&lt;Code&gt; Labs</>;

function Slot({ label, done, onFile }: { label: string; done: boolean; onFile: (f: File) => void }) {
  const [over, setOver] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className={'drop' + (over ? ' over' : '')} style={done ? { borderStyle: 'solid', borderColor: 'var(--ok)', color: 'var(--ok)' } : undefined} onClick={() => ref.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) onFile(f); }} role="button" tabIndex={0}>
      <Ico n={done ? 'check' : 'image'} s={16} /> {label}{done ? ' · adicionada (clique para trocar)' : ''}
      <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} />
    </div>
  );
}

export default function Docs() {
  const db = useDb();
  const { arg, clearArg } = useNav();
  const [cur, setCur] = useState<DocData | null>(null);
  const start = (kind: DocKind, leadId?: string) => { const l = db.leads.find((x) => x.id === leadId); setCur(makeDoc(kind, { lead: l, empresa: db.settings.empresa, valor: l?.valor || 1200, entrada: 50, prazo: 30 })); };
  useEffect(() => { if (arg?.startsWith('lead:')) { start('proposta', arg.slice(5)); clearArg(); } }, [arg]); // eslint-disable-line
  if (cur) return <Studio key={cur.id} initial={cur} onBack={() => setCur(null)} />;
  return (
    <>
      <div className="ph"><div><h1>Documentos PDF</h1><p>Escolha o que você precisa. O texto vem pronto, no padrão da <Cd />, e você só ajusta.</p></div></div>
      <div className="kinds">
        {DOC_KINDS.map((k) => <button key={k.id} className="kind" onClick={() => start(k.id)}><span className="ic"><Ico n={k.icon} s={20} /></span><b>{k.label}</b><span>{k.desc}</span></button>)}
      </div>
      <div className="card">
        <h3><Ico n="file" s={18} /> Documentos salvos<em>{db.docs.length}</em></h3>
        {db.docs.length ? (
          <div className="list">{db.docs.map((d) => (
            <div key={d.id} className="li" style={{ cursor: 'default' }}>
              <span className="chip">{DOC_KINDS.find((k) => k.id === d.kind)?.label}</span>
              <div className="t"><b>{d.cliente}</b><span>Atualizado em {dateBR(d.atualizadoEm)}</span></div>
              <button className="btn sm" onClick={() => setCur(d)}><Ico n="edit" s={14} /> Abrir</button>
              <button className="ib" aria-label="Excluir documento" onClick={() => confirm('Excluir este documento?') && actions.deleteDoc(d.id)}><Ico n="trash" s={15} /></button>
            </div>))}</div>
        ) : <Empty icon="file" title="Nenhum documento ainda" text="Comece por uma proposta: abra um lead e clique em “Gerar proposta em PDF” ou escolha um tipo acima." />}
      </div>
    </>
  );
}
