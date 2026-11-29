/**
 * Tela de apresentação para o cliente (tablet deitado primeiro).
 * Recebe só o que veio da função apresentacao_publica (o banco filtra os campos).
 * Tela cheia pela Fullscreen API num clique; se não der, o modo imersivo já ocupa a tela toda.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Ico, Logo } from '../icons';
import { reaisCurto } from '../lib/money';
import type { Opcao, Secao } from '../lib/presentation';
import { CrmFluxo, SiteCatalogo, SitePainel, SobMedida, WhatsCrm } from './Demos';
import './present.css';

export type PublicPresentation = { id: string; versao: number; titulo: string; cliente: string | null; empresa: { nome: string; site?: string | null; whatsapp?: string | null; instagram?: string | null }; secoes: Secao[] };

type FsDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
const fsElement = () => (document as FsDoc).fullscreenElement || (document as FsDoc).webkitFullscreenElement || null;
export const fullscreenSupported = () => !!(document.fullscreenEnabled || (document as Document & { webkitFullscreenEnabled?: boolean }).webkitFullscreenEnabled);

export default function Player({ data, onClose, startFullscreen }: { data: PublicPresentation; onClose: () => void; startFullscreen?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const [dir, setDir] = useState(1);
  const [fs, setFs] = useState(false);
  const [fsMsg, setFsMsg] = useState('');
  const [reduced, setReduced] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || localStorage.getItem('crm-menos-movimento') === '1');
  const [step, setStep] = useState(0);
  const secs = data.secoes;
  const s = secs[i];
  const total = secs.length;

  const go = useCallback((n: number) => { setI((cur) => { const nx = Math.max(0, Math.min(total - 1, n)); setDir(nx >= cur ? 1 : -1); return nx; }); }, [total]);
  const next = useCallback(() => go(i + 1), [go, i]);
  const prev = useCallback(() => go(i - 1), [go, i]);

  // estado real da tela cheia (inclusive quando a pessoa sai pelo Esc ou pelo navegador)
  useEffect(() => {
    const sync = () => setFs(!!fsElement());
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync as EventListener);
    sync();
    return () => { document.removeEventListener('fullscreenchange', sync); document.removeEventListener('webkitfullscreenchange', sync as EventListener); if (fsElement()) void exitFs(); };
  }, []);

  const enterFs = async () => {
    setFsMsg('');
    const el = root.current as FsEl | null;
    try {
      if (!el || !fullscreenSupported()) throw new Error('sem suporte');
      if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' }); else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
      try { await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.('landscape'); } catch { /* nem todo aparelho deixa travar */ }
    } catch {
      setFsMsg('Este aparelho não liberou a tela cheia. A apresentação continua no modo imersivo, ocupando toda a área disponível.');
    }
  };
  const exitFs = async () => { try { if (document.exitFullscreen) await document.exitFullscreen(); else await (document as FsDoc).webkitExitFullscreen?.(); } catch { /* já saiu */ } };
  useEffect(() => { if (startFullscreen) void enterFs(); }, []); // eslint-disable-line

  // teclado (setas, Page Up/Down, espaço). Não mexemos no F11/F12.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input,textarea,select')) return;
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); next(); }
      else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); prev(); }
      else if (e.key === 'Home') go(0);
      else if (e.key === 'End') go(total - 1);
      else if (e.key === 'Escape' && !fsElement()) onClose();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [next, prev, go, total, onClose]);

  // deslizar o dedo
  const touch = useRef<{ x: number; y: number; t: number } | null>(null);
  const onDown = (e: React.PointerEvent) => { if ((e.target as HTMLElement).closest('button,a,.pr-steps')) return; touch.current = { x: e.clientX, y: e.clientY, t: Date.now() }; };
  const onUp = (e: React.PointerEvent) => {
    const t = touch.current; touch.current = null; if (!t) return;
    const dx = e.clientX - t.x, dy = e.clientY - t.y;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.4 && Date.now() - t.t < 800) (dx < 0 ? next : prev)();
  };

  // passos das demonstrações
  const nPassos = s?.tipo === 'demo' ? Math.max(1, (s.passos || []).length || 3) : 0;
  useEffect(() => { setStep(0); }, [i]);
  useEffect(() => {
    if (!nPassos || reduced) return;
    const t = window.setInterval(() => setStep((x) => (x + 1 < nPassos ? x + 1 : x)), 2600);
    return () => window.clearInterval(t);
  }, [i, nPassos, reduced]);
  useEffect(() => { if (reduced && nPassos) setStep(nPassos - 1); }, [reduced, nPassos, i]);

  const toggleReduced = () => { const v = !reduced; setReduced(v); localStorage.setItem('crm-menos-movimento', v ? '1' : '0'); document.documentElement.classList.toggle('menos-movimento', v); };

  return (
    <div ref={root} className={'pshow' + (reduced ? ' reduced' : '') + (fs ? ' is-fs' : '')} role="dialog" aria-modal="true" aria-label={`Apresentação para ${data.cliente || 'o cliente'}`} onPointerDown={onDown} onPointerUp={onUp}>
      <header className="pr-top">
        <div className="pr-brand"><Logo size={22} chev="var(--chev-dark)" ink="#fff" /><span>{data.empresa.nome}</span></div>
        <div className="pr-acts">
          <button className="pr-btn" onClick={toggleReduced} aria-pressed={reduced} title="Menos movimento"><Ico n="spark" s={18} /><span>{reduced ? 'Animações desligadas' : 'Menos movimento'}</span></button>
          {fs
            ? <button className="pr-btn" onClick={() => void exitFs()}><Ico n="down" s={18} /><span>Sair da tela cheia</span></button>
            : <button className="pr-btn" onClick={() => void enterFs()}><Ico n="up" s={18} /><span>Entrar em tela cheia</span></button>}
          <button className="pr-btn close" onClick={onClose} aria-label="Sair da apresentação"><Ico n="x" s={18} /><span>Sair</span></button>
        </div>
      </header>
      {fsMsg && <div className="pr-msg" role="status">{fsMsg}<button onClick={() => setFsMsg('')} aria-label="Fechar aviso"><Ico n="x" s={14} /></button></div>}

      <main className="pr-stage" aria-live="polite">
        {s && <div key={s.id} className={'pr-slide t-' + s.tipo + (dir > 0 ? ' fwd' : ' back')}><Slide s={s} step={step} setStep={setStep} data={data} /></div>}
      </main>

      <footer className="pr-nav">
        <button className="pr-arrow" onClick={prev} disabled={i === 0} aria-label="Anterior"><Ico n="arrow" s={26} style={{ transform: 'rotate(180deg)' }} /></button>
        <div className="pr-prog" aria-label={`Tela ${i + 1} de ${total}`}>
          <div className="pr-dots">{secs.map((x, k) => <button key={x.id} className={k === i ? 'on' : k < i ? 'done' : ''} onClick={() => go(k)} aria-label={`Ir para a tela ${k + 1}`} />)}</div>
          <small>{i + 1} de {total}</small>
        </div>
        <button className="pr-arrow" onClick={next} disabled={i === total - 1} aria-label="Próxima"><Ico n="arrow" s={26} /></button>
      </footer>
    </div>
  );
}

function Slide({ s, step, setStep, data }: { s: Secao; step: number; setStep: (n: number) => void; data: PublicPresentation }) {
  const cliente = data.cliente || '';
  switch (s.tipo) {
    case 'abertura':
      return (
        <div className="sl-open">
          <Logo size={70} chev="var(--chev-dark)" ink="#fff" />
          <small>Proposta para</small>
          <h1>{s.titulo || cliente}</h1>
          {s.subtitulo && <p className="sl-lead">{s.subtitulo}</p>}
          {s.texto && <p className="mut">{s.texto}</p>}
        </div>
      );
    case 'necessidade':
      return (
        <div className="sl-needs">
          <h2>{s.titulo}</h2>
          <ol>{(s.itens || []).filter(Boolean).map((t, k) => <li key={k} style={{ animationDelay: `${120 + k * 110}ms` }}><span>{k + 1}</span>{t}</li>)}</ol>
        </div>
      );
    case 'demo': {
      const passos = s.passos?.length ? s.passos : ['Passo 1', 'Passo 2', 'Passo 3'];
      return (
        <div className="sl-demo">
          <div className="sl-demo-t">
            {s.prototipo && <span className="pr-proto">Demonstração com dados de exemplo</span>}
            <h2>{s.titulo}</h2>
            {s.texto && <p>{s.texto}</p>}
            <ol className="pr-steps">{passos.map((p, k) => <li key={k}><button className={k === step ? 'on' : k < step ? 'done' : ''} onClick={() => setStep(k)}><span>{k + 1}</span>{p}</button></li>)}</ol>
          </div>
          <div className="sl-demo-v">
            {s.demo === 'site_catalogo' && <SiteCatalogo step={step} loja={cliente} />}
            {s.demo === 'site_painel' && <SitePainel step={step} loja={cliente} />}
            {s.demo === 'crm_fluxo' && <CrmFluxo step={step} />}
            {s.demo === 'whatsapp_crm' && <WhatsCrm step={step} />}
            {s.demo === 'sob_medida' && <SobMedida step={step} modulos={passos} />}
          </div>
        </div>
      );
    }
    case 'incluso':
      return <div className="sl-incl"><h2>{s.titulo}</h2><ul>{(s.itens || []).map((t, k) => <li key={k} style={{ animationDelay: `${80 + k * 60}ms` }}><Ico n="check" s={22} w={3} />{t}</li>)}</ul></div>;
    case 'comparacao':
      return (
        <div className="sl-cmp"><h2>{s.titulo}</h2>
          <div className="cmp-cols" style={{ gridTemplateColumns: `repeat(${Math.min(3, s.opcoes?.length || 1)},1fr)` }}>
            {(s.opcoes || []).map((o, k) => <div key={k} className={'cmp-col' + (o.destaque ? ' hl' : '')}><b>{o.nome}</b>{o.resumo && <p>{o.resumo}</p>}<ul>{(o.itens || []).map((t, j) => <li key={j}><Ico n="check" s={16} w={3} />{t}</li>)}</ul></div>)}
          </div>
        </div>
      );
    case 'precos':
      return (
        <div className="sl-price"><h2>{s.titulo}</h2>
          <div className="price-cards">{(s.opcoes || []).map((o, k) => <PriceCard key={k} o={o} />)}</div>
          {!s.opcoes?.length && <p className="mut">Valores a combinar.</p>}
        </div>
      );
    case 'etapas':
      return (
        <div className="sl-steps"><h2>{s.titulo}</h2>
          <div className="tl">{(s.etapas || []).map((e, k) => <div key={k} className="tl-i" style={{ animationDelay: `${100 + k * 120}ms` }}><span>{k + 1}</span><b>{e.nome}</b><small>{e.prazo}</small>{e.texto && <p>{e.texto}</p>}</div>)}</div>
        </div>
      );
    default:
      return (
        <div className="sl-next">
          <h2>{s.titulo}</h2>
          {s.texto && <p className="sl-lead">{s.texto}</p>}
          <div className="contacts">{data.empresa.whatsapp && <span><Ico n="phone" s={20} />{data.empresa.whatsapp}</span>}{data.empresa.site && <span><Ico n="link" s={20} />{data.empresa.site}</span>}{data.empresa.instagram && <span><Ico n="insta" s={20} />{data.empresa.instagram}</span>}</div>
        </div>
      );
  }
}

function PriceCard({ o }: { o: Opcao }) {
  return (
    <div className={'price' + (o.destaque ? ' hl' : '')}>
      <b className="p-name">{o.nome}</b>
      {o.resumo && <p className="p-sum">{o.resumo}</p>}
      <div className="p-rows">
        {o.entrada > 0 && <div><span>Na entrada</span><strong>{reaisCurto(o.entrada)}</strong></div>}
        {o.mensal > 0 && <div><span>Por mês</span><strong>{reaisCurto(o.mensal)}</strong></div>}
        {o.mensal > 0 && <div><span>Contrato</span><strong>{o.meses} meses</strong></div>}
      </div>
      <div className="p-total"><span>{o.mensal > 0 ? `Total em ${o.meses} meses` : 'Total'}</span><strong>{reaisCurto(o.total)}</strong></div>
      {o.condicao && <small className="p-cond">{o.condicao}</small>}
    </div>
  );
}
