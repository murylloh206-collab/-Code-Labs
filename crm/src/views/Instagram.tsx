import React, { useMemo, useState } from 'react';
import { Field, Modal } from '../components';
import { Ico } from '../icons';
import { actions, toast, useDb } from '../lib/store';
import { api } from '../lib/api';
import { addDays, dateBR, fileToDataUrl, MONTHS, pad, today, uid, WEEK, ymd } from '../lib/util';
import type { Post, PostKind, PostStatus } from '../types';

const KINDS: { id: PostKind; label: string }[] = [{ id: 'feed', label: 'Foto / feed' }, { id: 'carrossel', label: 'Carrossel' }, { id: 'reels', label: 'Reels (vídeo)' }, { id: 'stories', label: 'Stories' }];
const TAGS = '#codelabs #sitesobmedida #desenvolvimentoweb #divinolandia #empreendedorismo #pequenosnegocios';

const IDEIAS: { t: string; kind: PostKind; cap: string }[] = [
  { t: 'Antes e depois de um site', kind: 'carrossel', cap: 'Do papel ao ar! 🚀 Veja como um site bem pensado muda a primeira impressão do seu cliente.\n\nSlide 1: o antes · Slide 2: o depois · Slide 3: o resultado.\n\nQuer um assim? Chama no direct.' },
  { t: '3 motivos para ter um site próprio', kind: 'reels', cap: '3 motivos para o seu negócio ter um site e não depender só do Instagram:\n1) Você é achado no Google\n2) Passa confiança\n3) O pedido chega direto no seu WhatsApp\n\nQuer saber como? Link na bio.' },
  { t: 'Bastidores: montando um projeto', kind: 'stories', cap: 'Hoje no estúdio: montando o site de um cliente. Quer ver o processo completo? Responde aqui!' },
  { t: 'Prova social: depoimento de cliente', kind: 'feed', cap: '"Depois do site, os pedidos chegam organizados no WhatsApp." 💬\n\nObrigado pela confiança! Quer o seu resultado? Chama a gente.' },
  { t: 'Cardápio digital: como funciona', kind: 'reels', cap: 'Seu cardápio em PDF te dá dor de cabeça? Veja como um cardápio digital com pedido direto no WhatsApp economiza seu tempo.' },
  { t: 'Monte seu site com a sua cara', kind: 'stories', cap: 'Você já pode ver como seria o site do SEU negócio, direto do nosso site! Coloca o nome, a logo e as cores. Link na bio. ✦' },
  { t: 'Dica rápida: foto boa no seu negócio', kind: 'feed', cap: 'Dica rápida: fotos com luz natural vendem mais que qualquer filtro. Salva esse post para lembrar!' },
  { t: 'Mito ou verdade sobre sites', kind: 'carrossel', cap: 'Site é caro? Site é só para empresa grande? Desmentimos os 5 mitos mais comuns. Arrasta para o lado ➡️' },
  { t: 'Novo no portfólio', kind: 'feed', cap: 'Projeto novo no ar! ✨ Conta com a gente para tirar a sua ideia do papel.\n\nVeja mais no portfólio: link na bio.' },
  { t: 'Pergunta para a caixinha', kind: 'stories', cap: 'Qual a maior dificuldade do seu negócio hoje? Responde na caixinha que a gente conta como a tecnologia pode ajudar.' },
];

const blank = (data: string): Post => ({ id: uid(), titulo: '', legenda: '', hashtags: TAGS, data, hora: '18:30', tipo: 'feed', status: 'agendado' });

function Editor({ post, onClose }: { post: Post; onClose: () => void }) {
  const [p, setP] = useState(post);
  const exists = useDb().posts.some((x) => x.id === post.id);
  const set = <K extends keyof Post>(k: K, v: Post[K]) => setP((x) => ({ ...x, [k]: v }));
  const full = `${p.legenda}${p.hashtags ? '\n\n' + p.hashtags : ''}`;
  return (
    <Modal title={exists ? 'Editar post' : 'Novo post'} wide onClose={onClose} foot={
      <>
        {exists && <button className="btn bad" style={{ marginRight: 'auto' }} onClick={() => { actions.deletePost(p.id); onClose(); toast('Post excluído.'); }}><Ico n="trash" s={16} /> Excluir</button>}
        <button className="btn" onClick={onClose}>Cancelar</button>
        <button className="btn pri" onClick={() => { if (!p.titulo.trim()) { toast('Dê um título ao post.', 'erro'); return; } actions.savePost({ ...p, lembrado: false }); onClose(); toast('Post salvo!'); }}><Ico n="check" s={16} /> Salvar</button>
      </>
    }>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 250px', gap: 20 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Field label="Título (só para você se organizar)"><input value={p.titulo} onChange={(e) => set('titulo', e.target.value)} autoFocus /></Field>
          <div className="grid3">
            <Field label="Dia"><input type="date" value={p.data} onChange={(e) => set('data', e.target.value)} /></Field>
            <Field label="Hora do lembrete"><input type="time" value={p.hora} onChange={(e) => set('hora', e.target.value)} /></Field>
            <Field label="Tipo"><select value={p.tipo} onChange={(e) => set('tipo', e.target.value as PostKind)}>{KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></Field>
          </div>
          <Field label="Legenda"><textarea style={{ minHeight: 130 }} value={p.legenda} onChange={(e) => set('legenda', e.target.value)} /></Field>
          <Field label="Hashtags"><input value={p.hashtags} onChange={(e) => set('hashtags', e.target.value)} /></Field>
          <div className="grid2">
            <Field label="Situação"><select value={p.status} onChange={(e) => set('status', e.target.value as PostStatus)}><option value="ideia">Ideia</option><option value="agendado">Agendado (com lembrete)</option><option value="publicado">Publicado</option></select></Field>
            <Field label="Imagem do post"><input type="file" accept="image/*" onChange={async (e) => { const f = e.target.files?.[0]; if (f) set('imagem', await fileToDataUrl(f, 1080)); }} /></Field>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn sm" onClick={async () => { await navigator.clipboard.writeText(full); toast('Legenda copiada! É só colar no Instagram.'); }}><Ico n="copy" s={14} /> Copiar legenda</button>
            <button className="btn sm" onClick={() => api.open('https://www.instagram.com/')}><Ico n="insta" s={14} /> Abrir Instagram</button>
          </div>
          <small style={{ color: 'var(--mut)', lineHeight: 1.5 }}>O Instagram só deixa programas postarem sozinhos em contas comerciais autorizadas. Por isso o CRM guarda a legenda pronta e <b>avisa na hora marcada</b>: você copia, cola e publica em 10 segundos.</small>
        </div>
        <div className="phone"><div className="scr"><div className="ph1"><i />startcodelabs</div><div className="img">{p.imagem ? <img src={p.imagem} alt="" /> : <span>{p.tipo === 'reels' ? '▶ Reels' : 'Imagem'}</span>}</div><div className="cap"><b>startcodelabs </b>{p.legenda || 'Sua legenda aparece aqui…'}</div></div></div>
      </div>
    </Modal>
  );
}

function Ideas({ onClose, date }: { onClose: () => void; date: string }) {
  return (
    <Modal title="Ideias prontas de post" onClose={onClose} wide>
      <p style={{ color: 'var(--mut)' }}>Escolha uma ideia e ela vira um rascunho no dia {dateBR(date)}. Depois é só ajustar e agendar.</p>
      <div className="ideas">
        {IDEIAS.map((i) => (
          <button key={i.t} className="idea" onClick={() => { actions.savePost({ ...blank(date), titulo: i.t, legenda: i.cap, tipo: i.kind, status: 'ideia' }); toast('Ideia adicionada ao calendário!'); onClose(); }}>
            <b>{i.t}</b><span>{KINDS.find((k) => k.id === i.kind)?.label} · {i.cap.slice(0, 80)}…</span>
          </button>
        ))}
      </div>
      <button className="btn" onClick={() => { const base = new Date(); actions.addPosts([0, 2, 4, 6].map((n, k) => ({ ...blank(ymd(addDays(base, n + 1))), titulo: IDEIAS[k].t, legenda: IDEIAS[k].cap, tipo: IDEIAS[k].kind, status: 'ideia' as PostStatus, hora: k % 2 ? '12:00' : '18:30' }))); toast('Semana planejada com 4 ideias!'); onClose(); }}><Ico n="spark" s={16} /> Planejar a semana para mim</button>
    </Modal>
  );
}

export default function Instagram() {
  const db = useDb();
  const [cur, setCur] = useState(() => { const d = new Date(); d.setDate(1); return d; });
  const [edit, setEdit] = useState<Post | null>(null);
  const [ideas, setIdeas] = useState<string | null>(null);

  const cells = useMemo(() => {
    const first = new Date(cur); const start = addDays(first, -first.getDay());
    return Array.from({ length: 42 }, (_, i) => addDays(start, i));
  }, [cur]);
  const byDay = useMemo(() => { const m: Record<string, Post[]> = {}; db.posts.forEach((p) => (m[p.data] ||= []).push(p)); Object.values(m).forEach((a) => a.sort((x, y) => x.hora.localeCompare(y.hora))); return m; }, [db.posts]);
  const month = db.posts.filter((p) => p.data.startsWith(`${cur.getFullYear()}-${pad(cur.getMonth() + 1)}`));
  const nxt = db.posts.filter((p) => p.status === 'agendado' && p.data >= today()).sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora)).slice(0, 5);

  return (
    <>
      <div className="ph">
        <div><h1>Instagram</h1><p>{month.length} post(s) em {MONTHS[cur.getMonth()]} · {month.filter((p) => p.status === 'publicado').length} publicado(s)</p></div>
        <div className="acts">
          <button className="btn" onClick={() => setIdeas(today())}><Ico n="spark" s={16} /> Ideias prontas</button>
          <button className="btn pri" onClick={() => setEdit(blank(today()))}><Ico n="plus" s={16} /> Novo post</button>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 300px', gap: 14, alignItems: 'start' }}>
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            <button className="ib" onClick={() => setCur(new Date(cur.getFullYear(), cur.getMonth() - 1, 1))} aria-label="Mês anterior"><Ico n="arrow" s={16} style={{ transform: 'rotate(180deg)' }} /></button>
            <h3 style={{ fontSize: 18, minWidth: 190, textTransform: 'capitalize' }}>{MONTHS[cur.getMonth()]} {cur.getFullYear()}</h3>
            <button className="ib" onClick={() => setCur(new Date(cur.getFullYear(), cur.getMonth() + 1, 1))} aria-label="Próximo mês"><Ico n="arrow" s={16} /></button>
            <button className="btn gh sm" onClick={() => { const d = new Date(); d.setDate(1); setCur(d); }}>Hoje</button>
          </div>
          <div className="cal">
            {WEEK.map((w) => <div key={w} className="dow">{w}</div>)}
            {cells.map((d) => {
              const k = ymd(d); const ps = byDay[k] || [];
              return (
                <div key={k} className={'day' + (d.getMonth() !== cur.getMonth() ? ' off' : '') + (k === today() ? ' today' : '')} role="button" tabIndex={0} onClick={() => setEdit(blank(k))} onKeyDown={(e) => e.key === 'Enter' && setEdit(blank(k))} aria-label={`Dia ${d.getDate()}`}>
                  <span className="dn">{d.getDate()}</span>
                  {ps.slice(0, 3).map((p) => <button key={p.id} className={'pchip ' + p.status} onClick={(e) => { e.stopPropagation(); setEdit(p); }} title={p.titulo}><Ico n={p.tipo === 'reels' ? 'film' : p.tipo === 'stories' ? 'clock' : 'image'} s={11} />{p.hora} {p.titulo}</button>)}
                  {ps.length > 3 && <small style={{ color: 'var(--mut)' }}>+{ps.length - 3}</small>}
                </div>
              );
            })}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="card">
            <h3><Ico n="bell" s={18} /> Próximos lembretes</h3>
            {nxt.length ? <div className="list">{nxt.map((p) => <button key={p.id} className="li" onClick={() => setEdit(p)}><span className="chip">{dateBR(p.data).slice(0, 5)} · {p.hora}</span><div className="t"><b>{p.titulo}</b><span>{KINDS.find((k) => k.id === p.tipo)?.label}</span></div></button>)}</div> : <p style={{ color: 'var(--mut)', marginTop: 10, lineHeight: 1.5 }}>Nenhum post agendado. Clique em um dia do calendário para criar.</p>}
          </div>
          <div className="card">
            <h3><Ico n="bolt" s={18} /> Melhores horários</h3>
            <p style={{ color: 'var(--mut)', marginTop: 10, lineHeight: 1.6 }}>Para negócios locais, costuma render mais postar <b>terça e quinta, das 18h às 20h</b>, e aos <b>sábados pela manhã</b>. Stories funcionam bem no almoço (12h).</p>
            <button className="btn sm" style={{ marginTop: 12 }} onClick={() => setIdeas(today())}><Ico n="spark" s={14} /> Ver ideias de post</button>
          </div>
        </div>
      </div>
      {edit && <Editor post={edit} onClose={() => setEdit(null)} />}
      {ideas && <Ideas date={ideas} onClose={() => setIdeas(null)} />}
    </>
  );
}
