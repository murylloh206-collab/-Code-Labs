import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Ico } from './icons';
import { initials } from './lib/util';
import { useToasts } from './lib/store';

/** Pilha de janelas abertas: Esc e Tab valem só para a de cima; o foco volta para quem abriu. */
const stack: HTMLElement[] = [];
function useDialog(ref: React.RefObject<HTMLElement>, onClose: () => void) {
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const back = document.activeElement as HTMLElement | null;
    stack.push(el);
    const sel = 'button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
    const first = () => Array.from(el.querySelectorAll<HTMLElement>(sel)).filter((x) => x.offsetParent !== null);
    if (!el.contains(document.activeElement)) { const auto = el.querySelector<HTMLElement>('[autofocus]'); (auto || first().find((x) => !x.classList.contains('ib')) || el).focus({ preventScroll: true }); }
    const k = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== el) return;
      if (e.key === 'Escape') { e.stopPropagation(); close.current(); return; }
      if (e.key === 'Tab') {
        const f = first(); if (!f.length) return;
        const a = f[0], b = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); b.focus(); }
        else if (!e.shiftKey && document.activeElement === b) { e.preventDefault(); a.focus(); }
      }
    };
    window.addEventListener('keydown', k);
    document.body.classList.add('noscroll');
    return () => {
      window.removeEventListener('keydown', k);
      const i = stack.indexOf(el); if (i >= 0) stack.splice(i, 1);
      if (!stack.length) document.body.classList.remove('noscroll');
      if (back && document.contains(back)) back.focus({ preventScroll: true });
    };
  }, []); // eslint-disable-line
}

export function Modal({ title, onClose, children, wide, foot }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean; foot?: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useDialog(ref, onClose);
  // portal: fora da página animada (transform), senão o "fixed" fica preso a ela
  return createPortal(
    <div className="ov" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} tabIndex={-1} className={'modal' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label={title}>
        <header><h3>{title}</h3><button className="ib" onClick={onClose} aria-label="Fechar"><Ico n="x" /></button></header>
        <div className="mbody">{children}</div>
        {foot && <footer>{foot}</footer>}
      </div>
    </div>, document.body);
}

export function Drawer({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useDialog(ref, onClose);
  return createPortal(
    <div className="ov dr" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside ref={ref} tabIndex={-1} className="drawer" role="dialog" aria-modal="true">{children}</aside>
    </div>, document.body);
}

/** Número que conta de 0 até o valor. */
export function Counter({ value, fmt = (n: number) => Math.round(n).toLocaleString('pt-BR'), dur = 1100 }: { value: number; fmt?: (n: number) => string; dur?: number }) {
  const [v, setV] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const a = from.current, t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / dur);
      setV(a + (value - a) * (1 - Math.pow(1 - k, 4)));
      if (k < 1) raf = requestAnimationFrame(tick); else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, dur]);
  return <>{fmt(v)}</>;
}

const HUES = ['#7e3bed', '#ff5a36', '#1f9d6b', '#e0a100', '#3b82f6', '#d946a8'];
export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const h = HUES[(name.charCodeAt(0) + name.length) % HUES.length];
  return <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.38, background: `color-mix(in srgb,${h} 22%,var(--panel))`, color: h, borderColor: `color-mix(in srgb,${h} 40%,transparent)` }}>{initials(name)}</span>;
}

export function Toasts() {
  const ts = useToasts();
  return <div className="toasts" aria-live="polite">{ts.map((t) => <div key={t.id} className={'toast ' + t.tone}><Ico n={t.tone === 'ok' ? 'check' : 'x'} s={16} />{t.text}</div>)}</div>;
}

export function Empty({ icon, title, text, action }: { icon: string; title: string; text: string; action?: React.ReactNode }) {
  return <div className="empty"><span><Ico n={icon} s={28} /></span><b>{title}</b><p>{text}</p>{action}</div>;
}

export function Field({ label, children, hint, span }: { label: string; children: React.ReactNode; hint?: string; span?: number }) {
  return <label className="fld" style={span ? { gridColumn: `span ${span}` } : undefined}><span>{label}</span>{children}{hint && <em>{hint}</em>}</label>;
}

/* ------- gráficos em SVG ------- */
export function LineChart({ series, labels, h = 200 }: { series: { name: string; color: string; data: number[] }[]; labels: string[]; h?: number }) {
  const W = 640, pad = 28;
  const max = Math.max(1, ...series.flatMap((s) => s.data));
  const x = (i: number) => pad + (i * (W - pad * 2)) / Math.max(1, labels.length - 1);
  const y = (v: number) => h - pad - (v / max) * (h - pad * 2);
  const [hov, setHov] = useState<number | null>(null);
  return (
    <svg viewBox={`0 0 ${W} ${h}`} className="lc" onMouseLeave={() => setHov(null)} onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); const i = Math.round(((e.clientX - r.left) / r.width * W - pad) / ((W - pad * 2) / Math.max(1, labels.length - 1))); setHov(Math.max(0, Math.min(labels.length - 1, i))); }}>
      {[0, 0.25, 0.5, 0.75, 1].map((g) => <g key={g}><line x1={pad} x2={W - pad} y1={y(max * g)} y2={y(max * g)} className="grid" /><text x={4} y={y(max * g) + 4} className="tick">{Math.round(max * g)}</text></g>)}
      {series.map((s, si) => {
        const d = s.data.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
        return (
          <g key={s.name}>
            {si === 0 && <path d={`${d} L${x(s.data.length - 1)} ${h - pad} L${x(0)} ${h - pad} Z`} fill={s.color} opacity=".12" />}
            <path d={d} fill="none" stroke={s.color} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="draw" />
            {hov != null && <circle cx={x(hov)} cy={y(s.data[hov])} r="4.5" fill={s.color} />}
          </g>
        );
      })}
      {labels.map((l, i) => (i % Math.ceil(labels.length / 8) === 0 ? <text key={i} x={x(i)} y={h - 8} className="tick" textAnchor="middle">{l}</text> : null))}
      {hov != null && <g><line x1={x(hov)} x2={x(hov)} y1={pad / 2} y2={h - pad} className="cross" /><g transform={`translate(${Math.min(x(hov) + 8, W - 150)},${pad})`}><rect width="142" height={22 + series.length * 16} rx="8" className="tip" /><text x="10" y="16" className="tipt">{labels[hov]}</text>{series.map((s, i) => <text key={i} x="10" y={32 + i * 16} className="tipv" fill={s.color}>{s.name}: {s.data[hov]}</text>)}</g></g>}
    </svg>
  );
}

export function Funnel({ steps }: { steps: { label: string; value: number }[] }) {
  const max = Math.max(1, steps[0]?.value || 1);
  return (
    <div className="funnel">
      {steps.map((s, i) => (
        <div key={s.label} className="frow">
          <div className="fl"><b>{s.label}</b><span>{s.value.toLocaleString('pt-BR')}{i > 0 && steps[i - 1].value ? <em> · {Math.round((s.value / steps[i - 1].value) * 100)}% do passo anterior</em> : null}</span></div>
          <div className="fbar"><i style={{ width: `${Math.max(2, (s.value / max) * 100)}%`, animationDelay: `${i * 120}ms` }} /></div>
        </div>
      ))}
    </div>
  );
}

export function Meter({ value, color }: { value: number; color: string }) {
  return <span className="meter"><i style={{ width: `${value}%`, background: color, boxShadow: `0 0 12px ${color}` }} /></span>;
}
