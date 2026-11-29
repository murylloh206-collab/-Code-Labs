/** Números do financeiro, sempre em centavos e com definições fixas. */
import { sum } from './money';
import { monthEnd, monthStart, spYmd } from './tz';

export type Sale = { id: string; lead_id: string | null; customer: string; description: string; kind: 'projeto' | 'assinatura' | 'outro'; total_cents: number; signed_on: string; status: 'confirmada' | 'cancelada'; created_at: string };
export type Entry = { id: string; type: 'receber' | 'pagar'; sale_id: string | null; recurring_id: string | null; lead_id: string | null; category: string; description: string; reference_month: string; due_date: string; amount_cents: number; paid_cents: number; status: 'aberto' | 'parcial' | 'pago' | 'cancelado'; installment: number | null; installments: number | null; cancelled: boolean; created_at: string };
export type Payment = { id: string; entry_id: string; paid_on: string; amount_cents: number; method: string; note: string; created_at: string };
export type Recurring = { id: string; type: 'receber' | 'pagar'; description: string; category: string; amount_cents: number; day_of_month: number; start_month: string; end_month: string | null; active: boolean; sale_id: string | null; lead_id: string | null };
export type Opening = { saldo_inicial_cents: number; data_inicial: string };

export type Period = { from: string; to: string; label: string };
export const monthPeriod = (ymd = spYmd()): Period => ({ from: monthStart(ymd), to: monthEnd(ymd), label: 'neste mês' });

/**
 * Definições (iguais às do painel):
 *  - Valor contratado: soma das vendas confirmadas assinadas no período.
 *  - A receber: o que ainda falta pagar nas cobranças lançadas (todas, não só do período).
 *  - Recebido: pagamentos de cobranças (a receber) com data no período.
 *  - Despesas do mês: valor das contas a pagar com competência no período (canceladas fora).
 *  - Saldo do caixa: saldo inicial + tudo recebido − tudo pago, desde a data inicial até hoje.
 */
export function summary(sales: Sale[], entries: Entry[], payments: Payment[], opening: Opening, p: Period, hoje = spYmd()) {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const inP = (d: string) => d >= p.from && d <= p.to;
  const ativos = entries.filter((e) => !e.cancelled);
  const contratado = sum(sales.filter((s) => s.status === 'confirmada' && inP(s.signed_on)).map((s) => s.total_cents));
  const contratadoTotal = sum(sales.filter((s) => s.status === 'confirmada').map((s) => s.total_cents));
  const aReceber = sum(ativos.filter((e) => e.type === 'receber').map((e) => e.amount_cents - e.paid_cents));
  const vencido = sum(ativos.filter((e) => e.type === 'receber' && e.due_date < hoje).map((e) => e.amount_cents - e.paid_cents));
  const recebido = sum(payments.filter((x) => byId.get(x.entry_id)?.type === 'receber' && inP(x.paid_on)).map((x) => x.amount_cents));
  const pagoNoPeriodo = sum(payments.filter((x) => byId.get(x.entry_id)?.type === 'pagar' && inP(x.paid_on)).map((x) => x.amount_cents));
  const despesasMes = sum(ativos.filter((e) => e.type === 'pagar' && inP(e.reference_month) ).map((e) => e.amount_cents));
  const despesasAbertas = sum(ativos.filter((e) => e.type === 'pagar' && inP(e.due_date)).map((e) => e.amount_cents - e.paid_cents));
  const desde = opening.data_inicial || '0000-01-01';
  const entradas = sum(payments.filter((x) => byId.get(x.entry_id)?.type === 'receber' && x.paid_on >= desde && x.paid_on <= hoje).map((x) => x.amount_cents));
  const saidas = sum(payments.filter((x) => byId.get(x.entry_id)?.type === 'pagar' && x.paid_on >= desde && x.paid_on <= hoje).map((x) => x.amount_cents));
  const saldo = (opening.saldo_inicial_cents || 0) + entradas - saidas;
  return { contratado, contratadoTotal, aReceber, vencido, recebido, pagoNoPeriodo, despesasMes, despesasAbertas, saldo };
}

export const STATUS_LABEL: Record<Entry['status'], string> = { aberto: 'Em aberto', parcial: 'Pago em parte', pago: 'Pago', cancelado: 'Cancelado' };
export const CATEGORIAS_DESPESA = ['Infraestrutura', 'Ferramentas e licenças', 'Marketing', 'Impostos', 'Pró-labore', 'Equipe e freelas', 'Escritório', 'Outros'];
export const CATEGORIAS_RECEITA = ['Projeto', 'Assinatura de CRM', 'Site', 'Manutenção', 'Outros'];
