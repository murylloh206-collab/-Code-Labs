/**
 * Datas e horas no fuso da empresa (America/Sao_Paulo), formato brasileiro e 24 h.
 * O Brasil não tem horário de verão desde 2019, então o fuso de São Paulo é sempre -03:00.
 */
export const TZ = 'America/Sao_Paulo';
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, ...o });
const ymdFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const hmFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** 'AAAA-MM-DD' do instante no fuso de São Paulo. */
export const spYmd = (d: Date | string = new Date()) => ymdFmt.format(typeof d === 'string' ? new Date(d) : d);
/** 'HH:MM' (24 h) no fuso de São Paulo. */
export const spHm = (d: Date | string) => hmFmt.format(typeof d === 'string' ? new Date(d) : d);
/** Instante ISO a partir de data e hora locais de São Paulo. */
export const fromSp = (ymd: string, hm = '09:00') => new Date(`${ymd}T${hm.length === 5 ? hm : '09:00'}:00-03:00`).toISOString();
/** 'DD/MM/AAAA' */
export const dataBR = (d: Date | string) => { if (!d) return ''; if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) { const [y, m, dd] = d.split('-'); return `${dd}/${m}/${y}`; } return fmt({ day: '2-digit', month: '2-digit', year: 'numeric' }).format(typeof d === 'string' ? new Date(d) : d); };
/** 'DD/MM/AAAA às HH:MM' */
export const dataHoraBR = (d: Date | string) => `${dataBR(d)} às ${spHm(d)}`;
/** 'qua., 26 de nov.' */
export const diaCurto = (d: Date | string) => fmt({ weekday: 'short', day: 'numeric', month: 'short' }).format(typeof d === 'string' ? new Date(d.length === 10 ? d + 'T12:00:00-03:00' : d) : d);
export const diaLongo = (d: Date | string) => fmt({ weekday: 'long', day: 'numeric', month: 'long' }).format(typeof d === 'string' ? new Date(d.length === 10 ? d + 'T12:00:00-03:00' : d) : d);
export const mesLongo = (ymd: string) => fmt({ month: 'long', year: 'numeric' }).format(new Date(ymd.slice(0, 7) + '-15T12:00:00-03:00'));
/** soma dias numa data 'AAAA-MM-DD' (sem depender do fuso do aparelho) */
export const addDaysYmd = (ymd: string, n: number) => { const d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const addMonthsYmd = (ymd: string, n: number) => { const [y, m] = ymd.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + n, 1)); return t.toISOString().slice(0, 7) + '-01'; };
export const monthStart = (ymd: string) => ymd.slice(0, 7) + '-01';
export const monthEnd = (ymd: string) => addDaysYmd(addMonthsYmd(ymd, 1), -1);
/** 0 = domingo */
export const weekday = (ymd: string) => new Date(ymd + 'T12:00:00Z').getUTCDay();
export const weekStart = (ymd: string) => addDaysYmd(ymd, -((weekday(ymd) + 6) % 7)); // segunda-feira
export const DIAS_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
