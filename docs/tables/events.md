---
type: Table
title: events
description: Eventos de analytics do site (pixel) — visitas, cliques, rolagem, erros, satisfação — base das métricas do site no CRM.
resource: crm/supabase.sql
tags: [supabase, analytics, site, pixel]
timestamp: 2026-12-01
---

# Schema

| Coluna | Tipo | Regras |
|---|---|---|
| id | bigint | generated always as identity PK |
| created_at | timestamptz | default now() |
| kind | text | not null, length ≤ 40 |
| page | text | length ≤ 120 |
| session | text | length ≤ 80 |
| meta | jsonb | `pg_column_size(meta) <= 4000` |

Índice: `events_created_idx (created_at desc)`.

# Políticas (RLS)

- `site insere eventos` (insert, anon): `true`
- `equipe ve eventos` (select): `is_admin()`

# Notes

- O pixel respeita o banner de cookies: visitas, cliques, rolagem e erros só contam com consentimento de estatísticas; a nota de satisfação é anônima.
- O código de ligação está em **Ajustes → Site e pixel** do CRM, para colar em `src/site/config.ts` do [site](../services/site-expo.md).
