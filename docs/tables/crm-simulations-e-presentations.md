---
type: Table
title: crm_simulations e presentations
description: Propostas versionadas por lead (custos internos separados da oferta) e apresentações para o cliente, que o banco impede de conter dados internos.
resource: crm/supabase-v3.sql
tags: [supabase, crm, proposta, apresentação]
timestamp: 2026-12-01
---

# crm_simulations

| Coluna | Tipo | Regras |
|---|---|---|
| id | uuid PK | |
| lead_id | uuid | → leads on delete cascade |
| version | integer | auto: `max(version)+1` por lead (trigger `sim_version`) |
| kind | text | in (`site`,`site_crm`,`crm`,`custom`) |
| name | text | default `'Simulação'` |
| inputs | jsonb | |
| internal | jsonb | custos, horas, margem — **fica só na preparação** |
| offer | jsonb | o que pode ir para o cliente |
| upfront_cents / monthly_cents / total_cents | bigint | default 0 |
| months | integer | default 0 |

Unique `(lead_id, version) where lead_id is not null`. RLS all: `is_admin()`.

# presentations

| Coluna | Tipo | Regras |
|---|---|---|
| id | uuid PK | |
| meeting_id | uuid | not null → meetings on delete cascade |
| lead_id | uuid | copiado da reunião no insert |
| version | integer | auto por reunião; unique `(meeting_id, version)` |
| title | text | default `'Apresentação'` |
| content | jsonb | `{ secoes: [...] }` |
| prices | jsonb | default `'[]'` |

RLS all: `is_admin()`.

# Regras

- `trg_presentation_guard` recusa `content`/`prices` com as chaves `custo|custos|margem|cost|costs|margin|internal|interno|notas_internas|horas_internas|valor_hora|markup` ("A apresentação não pode conter custos, margem ou notas internas.").
- `apresentacao_publica(p_id uuid) → jsonb` (só admin): devolve uma **lista fechada** de campos — seções visíveis (`id, tipo, titulo, subtitulo, texto, itens, demo, passos, etapas, opcoes{nome,resumo,itens,entrada,mensal,meses,total,condicao,destaque}, prototipo`), ordenadas por `ordem`, mais `empresa` de `app_settings['empresa']` e `cliente = leads.empresa`.
