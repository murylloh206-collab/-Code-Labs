---
type: Table
title: app_settings, posts, documents, simulations, owner_private
description: Tabelas chave/JSON simples do CRM — ajustes da empresa, posts do Instagram, documentos, simulação de divisão de lucro e anotações privadas do owner.
resource: crm/supabase.sql
tags: [supabase, crm, settings, jsonb]
timestamp: 2026-12-01
---

# Schema

| Tabela | Colunas | RLS |
|---|---|---|
| app_settings | key text PK, data jsonb not null, updated_at | all: `is_admin()` |
| posts | id text PK, data jsonb not null, created_by uuid default auth.uid(), updated_at | all: `is_admin()` |
| documents | id text PK, data jsonb not null, created_by, updated_at | all: `is_admin()` |
| simulations | id uuid PK, name text default `'Simulação'`, data jsonb not null, created_by, updated_at | all: `is_admin()` |
| owner_private | key text PK, data jsonb not null, updated_at | all: `is_owner()` |

# Chaves conhecidas de app_settings

- `empresa` — `{ nome, site, whatsapp, instagram }`, usado por `apresentacao_publica`.
- `integracao_whatsapp` — `{ ultimo_evento }`, lido por [whatsapp-send](../apis/whatsapp-send.md) no status.
- `integracao_instagram` — `{ ultimo_evento }`, lido por [instagram-send](../apis/instagram-send.md).

# Notes

- `simulations` = simulação de divisão do lucro entre sócios (não confundir com [crm_simulations](crm-simulations-e-presentations.md), que são propostas por lead).
- `owner_private` guarda, por exemplo, o "repasse da minha parte", que só o admin geral vê.
