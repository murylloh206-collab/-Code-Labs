---
type: Table
title: meetings
description: Reuniões com leads — agenda, resultado, objeções, próximo passo e retorno; cada reunião gera eventos na agenda.
resource: crm/supabase-v3.sql
tags: [supabase, crm, reuniões]
timestamp: 2026-12-01
---

# Schema

| Coluna | Tipo | Regras |
|---|---|---|
| id | uuid PK | |
| lead_id | uuid | → leads on delete cascade |
| title | text | 1..200 |
| objective | text | default `''` |
| starts_at | timestamptz | not null |
| duration_min | integer | default 60, 5..600 |
| location | text | default `''` |
| status | text | default `'agendada'`, in (`agendada`,`realizada`,`cancelada`) |
| needs | jsonb | default `'[]'` |
| internal_notes | text | |
| simulation_id | uuid | FK `meetings_sim_fk` → crm_simulations on delete set null |
| outcome | text | in (`avancou`,`sem_decisao`,`ganho`,`perdido`) |
| outcome_notes / objections / next_step | text | |
| next_owner | uuid | → profiles on delete set null |
| follow_up_at | timestamptz | data do retorno |
| created_by / created_at / updated_at | | |

Índice `meetings_inicio (starts_at)`. RLS all: `is_admin()`. Realtime ligado.

# Regras

- Trigger `meeting_event`: cria/atualiza 1 evento `reuniao` em [calendar_events](calendar-events.md) (`meeting_id`); `cancelada` apaga o evento; `realizada` → `done = true`.
- Se `follow_up_at` existe → evento `acompanhamento` "Retorno: <empresa>" com dono `next_owner` (ou `created_by`).
- Remarcar pelo calendário atualiza a reunião (`trg_event_back`).
- `generate_daily_alerts()` gera `reuniao_amanha` para reuniões agendadas do dia seguinte.
- Apresentações por reunião: [presentations](crm-simulations-e-presentations.md).
