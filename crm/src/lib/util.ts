export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
export const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Data de hoje no fuso da empresa (America/Sao_Paulo). */
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const parseYmd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
export const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const WEEK = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
export const brl = (n: number) => (n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const num = (n: number) => (n || 0).toLocaleString('pt-BR');
export const pct = (n: number, d = 1) => (n || 0).toLocaleString('pt-BR', { maximumFractionDigits: d, minimumFractionDigits: 0 }) + '%';
export const initials = (s: string) => (s || '?').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
export const digits = (s: string) => (s || '').replace(/\D/g, '');
export const waLink = (phone: string, text = '') => { let p = digits(phone); if (p && p.length <= 11) p = '55' + p; return `https://wa.me/${p}${text ? '?text=' + encodeURIComponent(text) : ''}`; };
export const fmtPhone = (s: string) => { const d = digits(s).replace(/^55(?=\d{10,11}$)/, ''); if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`; if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`; return s; };
export const dateBR = (iso: string) => { if (!iso) return ''; const d = iso.length <= 10 ? parseYmd(iso) : new Date(iso); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
export const ago = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'agora';
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  const d = Math.floor(s / 86400);
  return d === 1 ? 'ontem' : `há ${d} dias`;
};
export const mesAno = (d = new Date()) => `${MONTHS[d.getMonth()]} de ${d.getFullYear()}`.replace(/^./, (c) => c.toUpperCase());
export const debounce = <T extends (...a: never[]) => void>(fn: T, ms: number) => { let t: number; return (...a: Parameters<T>) => { window.clearTimeout(t); t = window.setTimeout(() => fn(...a), ms); }; };
export const fileToDataUrl = (f: File, max = 1600) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onerror = () => rej(new Error('leitura'));
    r.onload = () => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
        res(c.toDataURL(f.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.86));
      };
      img.onerror = () => res(String(r.result));
      img.src = String(r.result);
    };
    r.readAsDataURL(f);
  });
