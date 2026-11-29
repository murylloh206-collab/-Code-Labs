import type { Block, DocData, Settings } from '../types';
import fRegular from '../assets/fonts/Poppins-Regular.ttf?inline';
import fMedium from '../assets/fonts/Poppins-Medium.ttf?inline';
import fBold from '../assets/fonts/Poppins-Bold.ttf?inline';
import fItalic from '../assets/fonts/Poppins-Italic.ttf?inline';

const BLUE = '#1732f3', LIME = '#dcfd4e', INK = '#141414';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const rich = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');

const LOGO = (c1: string, c2: string, h = 20) =>
  `<svg viewBox="0 0 120 80" height="${h}" style="display:block"><polygon points="34,14 34,28 16,40 34,52 34,66 0,46 0,34" fill="${c2}"/><path d="M73 25 A18 18 0 1 0 73 55" fill="none" stroke="${c1}" stroke-width="13"/><polygon points="86,14 86,28 104,40 86,52 86,66 120,46 120,34" fill="${c2}"/></svg>`;

const CSS = `
@font-face{font-family:'Poppins';font-weight:400;src:url(${fRegular}) format('truetype')}
@font-face{font-family:'Poppins';font-weight:500;src:url(${fMedium}) format('truetype')}
@font-face{font-family:'Poppins';font-weight:700;src:url(${fBold}) format('truetype')}
@font-face{font-family:'Poppins';font-weight:400;font-style:italic;src:url(${fItalic}) format('truetype')}
@page{size:A4;margin:0}
*{box-sizing:border-box}html,body{margin:0;padding:0}
body{font-family:'Poppins',sans-serif;color:${INK};font-size:10.2pt;line-height:1.55;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sheet{width:210mm;height:297mm;position:relative;overflow:hidden;background:#fff;page-break-after:always;break-after:page}
.sheet:last-child{page-break-after:auto;break-after:auto}
.hd{position:absolute;left:20mm;right:20mm;top:12mm;display:flex;justify-content:space-between;align-items:flex-start;font-size:7.4pt;color:#6b6b73;letter-spacing:.04em}
.hd .lg{display:flex;flex-direction:column;align-items:center;gap:1px;color:${INK};font-weight:700;font-size:5pt;letter-spacing:0}
.ft{position:absolute;left:20mm;right:20mm;bottom:11mm;display:flex;justify-content:space-between;align-items:center;font-size:7.5pt;color:#444}
.ft .pw{display:flex;align-items:center;gap:7px}.ft .pw b{display:flex;align-items:center;gap:3px;font-weight:700;color:${INK};font-size:6pt}
.ft .pn{background:${BLUE};color:#fff;width:8mm;height:5.4mm;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:7.5pt}
.body{position:absolute;left:20mm;right:20mm;top:30mm;bottom:25mm;overflow:hidden}
.b{display:flow-root;padding-bottom:4.2mm}
.eyebrow{color:${BLUE};font-weight:700;font-size:7.4pt;letter-spacing:.04em;text-transform:uppercase}
h2{font-size:17pt;line-height:1.2;margin:2.2mm 0 0;font-weight:700;letter-spacing:-.01em}
.bar{display:block;width:13mm;height:2.2mm;background:${LIME};margin-top:3.4mm}
p{margin:0}
h3{margin:0;color:${BLUE};font-size:10.6pt;font-weight:700}
ul{margin:0;padding:0;list-style:none}ul li{position:relative;padding-left:5.5mm;margin:0 0 1.6mm}ul li:before{content:"";position:absolute;left:0;top:1.6mm;width:1.1mm;height:3.6mm;background:${INK}}
table{width:100%;border-collapse:collapse;font-size:8.8pt;table-layout:fixed}
th{background:#0d0d0f;color:#fff;text-align:left;font-weight:700;padding:2.4mm 3.2mm}td{padding:2.4mm 3.2mm;vertical-align:top;border-bottom:.2mm solid #e8e8ee}tr:nth-child(even) td{background:#f3f3f7}td:first-child{font-weight:500}
.co{border-radius:1mm;padding:3.4mm 4mm;font-size:9.3pt;line-height:1.5;background:#eef0f5;border-left:1.1mm solid ${INK}}
.co.lime{background:#f4ffc2;border-left-color:#9fc600}.co.amarelo{background:#fff7cf;border-left-color:#e0a100}
figure{margin:0}figure img{display:block;width:100%;max-height:105mm;object-fit:contain;object-position:left top;border:.2mm solid #e2e2ea;border-radius:1mm;background:#fafafa}
figcaption{font-style:italic;font-size:7.8pt;color:#666;margin-top:1.8mm}
.sign{display:grid;grid-template-columns:1fr 1fr;gap:16mm;margin-top:22mm}.sign div{border-top:.3mm solid ${INK};padding-top:2mm;font-size:8.6pt;text-align:center}
.cover{background:${BLUE};color:#fff}.cover .mid{position:absolute;left:0;right:0;top:78mm;display:flex;flex-direction:column;align-items:center;gap:6mm}
.cover .wm{font-size:22pt;font-weight:700;letter-spacing:-.01em}
.cover .tt{position:absolute;left:20mm;right:20mm;bottom:62mm}.cover .tt i{display:block;width:12mm;height:2.2mm;background:${LIME};margin-bottom:6mm}
.cover h1{margin:0;font-size:30pt;line-height:1.1;font-weight:700;letter-spacing:-.015em}.cover .sub{font-size:11.5pt;opacity:.9;margin-top:3mm}
.cover .dt{position:absolute;left:20mm;bottom:22mm;color:${LIME};font-size:7.4pt;letter-spacing:.05em;font-weight:500}
.cover .mid:before{content:"";position:absolute;top:-24mm;width:90mm;height:90mm;border-radius:50%;background:radial-gradient(closest-side,rgba(255,255,255,.1),transparent)}
.endp{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5mm;text-align:center}
.endp .pw{display:flex;align-items:center;gap:5mm;font-size:15pt;font-weight:700}.endp .pw s{display:block;width:12mm;height:.5mm;background:#fff;text-decoration:none}.endp small{font-size:7.6pt;color:#cbd2ff;letter-spacing:.02em;margin-top:4mm}
@media screen{html{background:#d8dae3}body{padding:14px 0}.sheet{margin:0 auto 14px;box-shadow:0 8px 30px rgba(20,20,40,.25)}}
`;

const head = (a: { eyebrow: string; title: string }) => `<div class="eyebrow">${esc(a.eyebrow)}</div><h2>${esc(a.title)}</h2><i class="bar"></i>`;

export function blockHtml(b: Block): string {
  switch (b.t) {
    case 'p': return `<p>${rich(b.text)}</p>`;
    case 'h3': return `<h3>${esc(b.text)}</h3>`;
    case 'ul': return `<ul>${b.items.filter(Boolean).map((i) => `<li>${rich(i)}</li>`).join('')}</ul>`;
    case 'table': {
      const w = b.widths && b.widths.length === b.head.length ? b.widths : b.head.map(() => 100 / b.head.length);
      return `<table><colgroup>${w.map((x) => `<col style="width:${x}%">`).join('')}</colgroup><thead><tr>${b.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r) => `<tr>${b.head.map((_, i) => `<td>${rich(r[i] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    }
    case 'callout': return `<div class="co ${b.tone === 'lime' ? 'lime' : b.tone === 'amarelo' ? 'amarelo' : ''}">${rich(b.text)}</div>`;
    case 'figure': return `<figure><img src="${b.src}" alt=""><figcaption>${esc(b.caption)}</figcaption></figure>`;
    case 'sign': return `<div class="sign"><div>${rich(b.left)}</div><div>${rich(b.right)}</div></div>`;
  }
}

type Item = { html: string; keep: boolean; h: number };
const wrap = (inner: string, extra = '') => `<div class="b" ${extra}>${inner}</div>`;

/** Mede cada bloco num iframe invisível e distribui nas páginas A4. */
export async function paginate(doc: DocData): Promise<Item[][]> {
  const items: Item[][] = [];
  const flat: { s: number; html: string; keep: boolean }[] = [];
  doc.sections.forEach((s, si) => {
    flat.push({ s: si, html: head(s), keep: true });
    s.blocks.forEach((b) => flat.push({ s: si, html: blockHtml(b), keep: b.t === 'h3' }));
  });
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;left:-9999px;top:0;width:170mm;height:400mm;border:0;visibility:hidden';
  document.body.appendChild(f);
  const d = f.contentDocument as Document;
  d.open();
  d.write(`<!doctype html><html><head><meta charset="utf-8"><style>${CSS}body{padding:0;width:170mm}.sheet{box-shadow:none}</style></head><body>${flat.map((x, i) => wrap(x.html, `data-i="${i}"`)).join('')}</body></html>`);
  d.close();
  await new Promise((r) => setTimeout(r, 30));
  await (d as Document & { fonts?: { ready: Promise<unknown> } }).fonts?.ready;
  await Promise.all(Array.from(d.images).map((im) => (im.decode ? im.decode().catch(() => null) : null)));
  const hs = flat.map((_, i) => (d.querySelector(`[data-i="${i}"]`) as HTMLElement).getBoundingClientRect().height);
  f.remove();
  const mm = 3.7795;
  const avail = (297 - 30 - 25) * mm;
  let cur: Item[] = [], used = 0, curS = -1;
  const flush = () => { if (cur.length) items.push(cur); cur = []; used = 0; };
  flat.forEach((x, i) => {
    if (x.s !== curS) { flush(); curS = x.s; }
    const need = hs[i] + (x.keep && flat[i + 1] && flat[i + 1].s === x.s ? Math.min(hs[i + 1], 40 * mm) : 0);
    if (used + need > avail && used > 0) flush();
    cur.push({ html: x.html, keep: x.keep, h: hs[i] });
    used += hs[i];
  });
  flush();
  return items;
}

export async function renderDoc(doc: DocData, emp: Settings['empresa']): Promise<string> {
  const pages = await paginate(doc);
  const label = `${esc(doc.rotulo)} · &lt;CODE&gt; LABS`;
  const cover = `<section class="sheet cover"><div class="mid">${LOGO('#fff', LIME, 150)}<div class="wm">&lt;Code&gt; Labs</div></div><div class="tt"><i></i><h1>${esc(doc.titulo)}</h1><div class="sub">${esc(doc.subtitulo)}</div></div><div class="dt">${esc(doc.cidadeData)}</div></section>`;
  const content = pages.map((its, i) => `<section class="sheet"><div class="hd"><div class="lg">${LOGO(INK, INK, 15)}</div><div>${label}</div></div><div class="body">${its.map((x) => wrap(x.html)).join('')}</div><div class="ft"><div class="pw">Powered by <b>${LOGO(INK, INK, 15)}</b></div><div class="pn">${i + 2}</div></div></section>`).join('');
  const end = doc.closing ? `<section class="sheet cover endp"><div class="pw"><s></s>Powered By ${LOGO('#fff', LIME, 30)} &lt;Code&gt; Labs<s></s></div><small>Tecnologia para o comércio local.${emp.site ? ' · ' + esc(emp.site) : ''}</small></section>` : '';
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(doc.titulo)} · ${esc(doc.cliente)}</title><style>${CSS}</style></head><body>${cover}${content}${end}</body></html>`;
}

export const pdfName = (d: DocData) => `${d.titulo} - ${d.cliente} - CodeLabs`.replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '-') + '.pdf';
