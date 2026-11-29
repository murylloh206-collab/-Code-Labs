/** Dinheiro em centavos (inteiros), para não errar arredondamento. */
const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const BRL0 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0, minimumFractionDigits: 0 });
/** R$ 1.234,56 a partir de centavos */
export const reais = (cents: number | null | undefined) => BRL.format((cents || 0) / 100);
/** R$ 1.235 (sem centavos quando o valor é redondo) */
export const reaisCurto = (cents: number | null | undefined) => ((cents || 0) % 100 === 0 ? BRL0 : BRL).format((cents || 0) / 100);
/** "1.234,56" ou "1234.56" ou "R$ 1.234" -> centavos */
export function toCents(v: string | number | null | undefined): number {
  if (typeof v === 'number') return Math.round(v * 100);
  const s = String(v || '').replace(/[^\d,.-]/g, '');
  if (!s) return 0;
  const norm = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : (s.match(/\./g) || []).length > 1 || /\.\d{3}$/.test(s) ? s.replace(/\./g, '') : s;
  const n = Number(norm);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}
/** texto para o campo de edição: 1234,5 */
export const centsToInput = (c: number) => (c ? (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 }) : '');
/** divide um total em N parcelas exatas (a sobra de centavos vai para a primeira) */
export function splitCents(total: number, n: number): number[] {
  const k = Math.max(1, Math.floor(n));
  const base = Math.floor(total / k);
  const out = Array(k).fill(base);
  out[0] += total - base * k;
  return out;
}
/** soma segura em centavos */
export const sum = (xs: number[]) => xs.reduce((a, b) => a + Math.round(b || 0), 0);
