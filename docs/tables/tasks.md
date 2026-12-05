---
type: Table
title: tasks e task_templates
description: Tarefas diárias da equipe; só o owner cria e distribui, cada pessoa marca as suas como feitas.
resource: crm/supabase.sql
tags: [supabase, crm, tasks]
timestamp: 2026-12-01
---

# Schema — task_templates (tarefas que se repetem)

| Coluna | Tipo | Regras |
|---|---|---|
| id | uuid PK | default gen_random_uuid() |
| title | text | not null, length 1..200 |
| description | text | not null default `''` |
| assignee | uuid | not null → profiles(id) on delete cascade |
| difficulty | smallint | not null default 2, check 1..3 |
| repeat | text | not null default `'weekdays'`, check in (`'daily'`,`'weekdays'`) |
| active | boolean | not null default true |
| created_by | uuid | → profiles(id) on delete set null, default auth.uid() |
| created_at | timestamptz | default now() |

# Schema — tasks

| Coluna | Tipo | Regras |
|---|---|---|
| id | uuid PK | |
| title | text | not null, length 1..200 |
| description | text | default `''` |
| assignee | uuid | not null → profiles(id) on delete cascade |
| created_by | uuid | → profiles(id), default auth.uid() |
| difficulty | smallint | default 2, 1..3 |
| due_date | date | default `(now() at time zone 'America/Sao_Paulo')::date` |
| status | text | default `'todo'`, check in (`'todo'`,`'done'`) |
| done_at | timestamptz | preenchido pelo trigger |
| note | text | default `''` (comentário de quem fez) |
| template_id | uuid | → task_templates(id) on delete set null |
| created_at / updated_at | timestamptz | default now() |

Índices: `tasks_template_day` unique `(template_id, due_date) where template_id is not null`; `tasks_assignee_day (assignee, due_date)`.

# Políticas (RLS)

- tasks select: `assignee = auth.uid() or is_owner() or (is_admin() and can_see(assignee))`
- tasks insert/delete: `is_owner()`; update: `is_owner() or assignee = auth.uid()`
- task_templates (all): `is_owner()`

# Regras

- Trigger `guard_task`: quem não é owner só pode mudar `status` e `note` ("Só o admin geral pode editar a task. Você pode marcar como feita."). `status → done` seta `done_at = now()`; `status → todo` zera `done_at`.
- RPC `generate_daily_tasks() → integer`: chamada pelo CRM no login; cria as tasks do dia (fuso America/Sao_Paulo) a partir dos templates ativos de pessoas ativas. `weekdays` = só `isodow < 6`. Rodar de novo não duplica.
- Realtime ligado.

# Notes

Ver [profiles](profiles.md) e [Papéis e RLS](../concepts/papeis-e-rls.md).
