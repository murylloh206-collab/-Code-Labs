---
type: Table
title: client_orgs, client_members, vehicles, vehicle_inquiries (catálogo de veículos)
description: Lojas clientes com catálogo de veículos próprio — painel do lojista, site público por slug e pedidos de contato.
resource: crm/supabase-v3.sql
tags: [supabase, clientes, catálogo, veículos]
timestamp: 2026-12-01
---

# client_orgs

| Coluna | Tipo | Regras |
|---|---|---|
| id | uuid PK | |
| name | text | 1..200 |
| slug | text unique | `^[a-z0-9]([a-z0-9-]{0,58}[a-z0-9])?$` |
| lead_id | uuid | → leads on delete set null |
| whatsapp | text | |
| catalog_active | boolean | default true — site/catálogo contratado (hospedagem) |
| hosting_until | date | null = sem prazo |
| crm_plan | text | in (`basico`,`profissional`,`completo`) |
| crm_active | boolean | default false — assinatura do CRM de vendas (independente) |

RLS: select `is_admin()` ou a própria org; insert/update/delete `is_owner()`.

# client_members (logins de lojista)

`user_id` PK → auth.users on delete cascade, `org_id` → client_orgs, `name`. Select: `is_admin() or user_id = auth.uid()`. Criados só por `admin_create_client_user(p_email, p_password, p_name, p_org)` (owner; e-mail não pode ser `@codelabs.com`; marca `crm_client = true`, então **não** vira [profile](profiles.md)).

# vehicles

id, org_id, marca, modelo (1..120), versao, ano_fab, ano_mod, km (≥ 0), cambio, combustivel, cor, preco_cents (≥ 0), descricao, fotos text[], status (`disponivel`,`oculto`,`vendido`; default `disponivel`), destaque, sold_at (setado pelo trigger quando vira `vendido`), created_at, updated_at. Índice `(org_id, status)`. RLS all: `is_admin() or org_id = my_org()`.

# vehicle_inquiries

id, org_id, vehicle_id (→ vehicles on delete set null), nome (1..120), whatsapp (≤ 30), mensagem (≤ 1000), responsavel, etapa (`novo`,`em_atendimento`,`retorno`,`vendido`,`perdido`), retorno_em, created_at. Select/update: `is_admin() or (org_id = my_org() and my_org_has_crm())`.

# Funções

- `my_org()` — org do usuário só se `catalog_active` e `hosting_until` não venceu.
- `my_org_has_crm()` — `client_orgs.crm_active`.
- `catalogo_publico(p_slug) → jsonb` (anon): `{ loja{nome,whatsapp}, veiculos[] }` só `disponivel`, ordenados por destaque e `updated_at`.
- `catalogo_contato(p_slug, p_vehicle, p_nome, p_whatsapp, p_mensagem) → boolean` (anon): sempre grava; a loja só vê no painel se tiver CRM ativo.
- Bucket `veiculos`: leitura pública; cada loja escreve só em `<org_id>/...`.
