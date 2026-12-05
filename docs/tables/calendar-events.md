---
type: Table
title: calendar_events
description: Agenda única do CRM — um evento por coisa (reunião, conta, retorno, lembrete); remarcar em qualquer lugar atualiza todos.
resource: crm/supabase-v3.sql
tags: [supabase, crm, agenda]
timestamp: 2026-12-01
---

# Schema

| Coluna | Tipo | Regras |
|---|---|---|
| id | uuid PK | |
| kind | text | in (`reuniao`,`conta`,`acompanhamento`,`lembrete`) |
| title | text | 1..200 |
| description | text | |
| starts_at | timestamptz | not null |
| ends_at | timestamptz | |
| all_day | boolean | default false |
| color | text | |
| remind_min | integer | default 30, 0..10080 |
| done | boolean | default false |
| amount_cents | bigint | para `conta`: valor que falta pagar |
| lead_id | uuid | → leads on delete set null |
| meeting_id | uuid unique | → meetings on delete cascade |
| followup_meeting_id | uuid unique | → meetings on delete cascade |
| entry_id | uuid unique | → fin_entries on delete cascade |
| created_by / created_at / updated_at | | |

Índice `calendar_inicio (starts_at)`. RLS all: `is_admin()`. Realtime ligado.

# Regras

- Criado por triggers de [meetings](meetings.md) (`reuniao`, `acompanhamento`) e de [fin_entries](financeiro.md) (`conta`, só `type = 'pagar'`, `all_day`, às 09:00 SP).
- `trg_event_back` (after update): mudar `starts_at`/`done` propaga para a reunião, o retorno ou o vencimento do lançamento; protegido por `pg_trigger_depth() > 1`.
- `generate_daily_alerts()` gera `acompanhamento_hoje` para retornos de hoje não feitos.
