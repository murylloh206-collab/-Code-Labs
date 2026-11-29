/** Troca de tema com animação: círculo que se abre, onda de choque e chuva de código no modo verde e preto. */
type Theme = 'claro' | 'escuro';
export const applyTheme = (t: Theme) => { document.documentElement.dataset.theme = t; };

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export async function switchTheme(next: Theme, origin: { x: number; y: number }, commit: () => void) {
  const apply = () => { applyTheme(next); commit(); };
  const dark = next === 'escuro';
  if (reduced()) { apply(); return; }
  const w = Math.max(origin.x, innerWidth - origin.x), h = Math.max(origin.y, innerHeight - origin.y);
  const r = Math.hypot(w, h);
  const vt = (document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> } }).startViewTransition;
  shock(origin, dark);
  if (vt) {
    const t = vt.call(document, apply);
    try {
      await t.ready;
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${origin.x}px ${origin.y}px)`, `circle(${r}px at ${origin.x}px ${origin.y}px)`] },
        { duration: dark ? 1150 : 850, easing: 'cubic-bezier(.65,0,.2,1)', pseudoElement: '::view-transition-new(root)' },
      );
    } catch { /* sem suporte */ }
  } else apply();
  if (dark) { codeRain(origin); logoFlash(); }
}

function shock(o: { x: number; y: number }, dark: boolean) {
  for (let i = 0; i < 3; i++) {
    const d = document.createElement('div');
    d.style.cssText = `position:fixed;left:${o.x}px;top:${o.y}px;width:20px;height:20px;margin:-10px 0 0 -10px;border-radius:50%;pointer-events:none;z-index:99998;border:${3 - i}px solid ${dark ? '#19ff7a' : '#7e3bed'};box-shadow:0 0 30px ${dark ? '#19ff7a' : '#a77bff'},inset 0 0 20px ${dark ? '#19ff7a55' : '#a77bff55'}`;
    document.body.appendChild(d);
    const k = innerWidth / 10;
    d.animate([{ transform: 'scale(0)', opacity: 0.95 }, { transform: `scale(${k})`, opacity: 0 }], { duration: 1100 + i * 220, delay: i * 130, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'forwards' }).onfinish = () => d.remove();
  }
}

function logoFlash() {
  const src = (document.querySelector('.brand .lmk i:nth-child(2)') as HTMLElement | null)?.style.maskImage || '';
  const parts = Array.from(document.querySelectorAll<HTMLElement>('.brand .lmk i')).map((i) => i.style.maskImage || i.style.webkitMaskImage);
  if (!src || parts.length < 3) return;
  const d = document.createElement('div');
  d.innerHTML = `<span style="position:relative;display:block;width:300px;height:176px">${parts.map((m, k) => `<i style="position:absolute;inset:0;-webkit-mask:${m} center/contain no-repeat;mask:${m} center/contain no-repeat;background:${k === 1 ? '#eafff2' : '#dcfd4e'}"></i>`).join('')}</span>`;
  d.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;z-index:99999;pointer-events:none;filter:drop-shadow(0 0 28px #19ff7a)';
  document.body.appendChild(d);
  d.animate([{ opacity: 0, transform: 'scale(.4) rotate(-8deg)' }, { opacity: 1, transform: 'scale(1)', offset: 0.35 }, { opacity: 1, transform: 'scale(1.05)', offset: 0.7 }, { opacity: 0, transform: 'scale(1.5)' }], { duration: 1500, easing: 'ease-out' }).onfinish = () => d.remove();
}

function codeRain(o: { x: number; y: number }) {
  const c = document.createElement('canvas');
  c.width = innerWidth; c.height = innerHeight;
  c.style.cssText = 'position:fixed;inset:0;z-index:99997;pointer-events:none';
  document.body.appendChild(c);
  const g = c.getContext('2d')!;
  const chars = '<C>{}/;01=>$#λ✦'.split('');
  const size = 18, cols = Math.ceil(c.width / size);
  const drops = Array.from({ length: cols }, () => -Math.random() * 40);
  const t0 = performance.now();
  const total = 2300;
  const tick = (t: number) => {
    const k = (t - t0) / total;
    if (k >= 1) { c.remove(); return; }
    g.fillStyle = 'rgba(2,8,4,.12)';
    g.globalCompositeOperation = 'destination-out';
    g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'source-over';
    g.font = `700 ${size}px ui-monospace,Consolas,monospace`;
    const fade = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
    for (let i = 0; i < cols; i++) {
      const x = i * size;
      const dist = Math.hypot(x - o.x, drops[i] * size - o.y);
      const y = drops[i] * size;
      if (y > 0) {
        g.fillStyle = `rgba(210,255,225,${0.95 * fade})`;
        g.fillText(chars[(Math.random() * chars.length) | 0], x, y);
        g.fillStyle = `rgba(25,255,122,${0.7 * fade})`;
        g.fillText(chars[(Math.random() * chars.length) | 0], x, y - size);
      }
      drops[i] += 0.55 + (dist < 400 ? 0.3 : 0) + (i % 5) * 0.07;
      if (drops[i] * size > c.height && Math.random() > 0.96) drops[i] = -Math.random() * 12;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
