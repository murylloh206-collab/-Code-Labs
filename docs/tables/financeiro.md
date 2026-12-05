---
type: Table
title: sales, fin_recurring, fin_entries, fin_payments (financeiro)
description: Vendas, contas a receber/pagar (parcelas e recorrências) e pagamentos; valores sempre em centavos (bigint).
resource: crm/supabase-v3.sql
tags: [supabase, crm, financeiro]
timestamp: 2026-12-01
---

# Convenções

- Dinheiro em **centavos** (`*_cents bigint`). Fuso `America/Sao_Paulo` via `sp_today()` e `sp_at(d date, t time default '09:00')`.
- Todas as 4 tabelas: RLS `for all` com `is_admin()`.

# sales

| Coluna | Tipo | Regras |
|---|---|---|
| id | uuid PK | |
| lead_id | uuid | → leads(id) on delete set null |
| customer | text | not null, length 1..200 |
| description | text | default `''` |
| kind | text | default `'projeto'`, in (`projeto`,`assinatura`,`outro`) |
| total_cents | bigint | not null, ≥ 0 |
| signed_on | date | default sp_today() |
| status | text | default `'confirmada'`, in (`confirmada`,`cancelada`) |
| created_by / created_at | | |

# fin_recurring

| Coluna | Tipo | Regras |
|---|---|---|
| id | uuid PK | |
| type | text | in (`receber`,`pagar`) |
| description | text | not null, 1..200 |
| category | text | default `'Outros'` |
| amount_cents | bigint | > 0 |
| day_of_month | smallint | default 10, 1..28 |
| start_month | date | default 1º do mês atual; precisa ser dia 1 |
| end_month | date | null ou dia 1 |
| active | boolean | default true |
| sale_id | uuid | → sales on delete cascade |
| lead_id | uuid | → leads on delete set null |

# fin_entries (lançamentos)

| Coluna | Tipo | Regras |
|---|---|---|
| id | uuid PK | |
| type | text | in (`receber`,`pagar`) |
| sale_id | uuid | → sales on delete cascade |
| recurring_id | uuid | → fin_recurring on delete set null |
| lead_id | uuid | → leads on delete set null |
| category | text | default `'Outros'` |
| description | text | 1..200 |
| reference_month | date | dia 1 (normalizado pelo trigger) |
| due_date | date | not null |
| amount_cents | bigint | > 0 |
| paid_cents | bigint | default 0 |
| status | text | in (`aberto`,`parcial`,`pago`,`cancelado`) — **calculado** |
| installment / installments | smallint | parcela X de N |
| cancelled | boolean | default false |
| created_at / updated_at | | |

Índices: unique `(recurring_id, reference_month) where recurring_id is not null`; `fin_entries_venc (due_date)`.

# fin_payments

id, entry_id (→ fin_entries on delete cascade), paid_on date default sp_today(), amount_cents > 0, method text, note text, created_by, created_at. Índice `fin_payments_data (paid_on)`.

# Regras

- `status` nunca é decidido pelo app: `cancelled → cancelado`; `paid_cents >= amount_cents → pago`; `paid_cents > 0 → parcial`; senão `aberto` (`trg_fin_entry_status` e `fin_recalc`).
- `fin_recalc(entry)` soma os pagamentos; pagamento acima do valor → erro "O pagamento passa do valor que falta neste lançamento."
- `fin_generate_month(p_month date default null) → integer`: gera os lançamentos recorrentes do mês; `due_date = mês + (day_of_month - 1)`. Rodar de novo não duplica.
- Editar uma recorrência altera só os meses **não pagos a partir do mês atual**; desativar ou pôr `end_month` cancela os meses futuros não pagos.
- Lançamentos `pagar` não cancelados viram evento `conta` em [calendar_events](calendar-events.md); `despesa_vence_hoje` em [notifications](notifications.md).
- Realtime ligado em `fin_entries`.
