---
type: Table
title: leads
description: Pedidos de contato/possíveis clientes vindos do site, WhatsApp, Instagram ou criados pela equipe.
resource: crm/supabase.sql, crm/supabase-v5-leads.sql
tags: [supabase, crm, leads, site, whatsapp]
timestamp: 2026-12-01
---

# Schema

| Coluna | Tipo | Regras |
|---|---|---|
| id | uuid PK | default gen_random_uuid() |
| created_at | timestamptz | default now() |
| empresa | text | nome da **loja** salvo pela equipe/site; pode ser null (v5: leads do WhatsApp não guardam mais "WhatsApp 1999…" aqui) |
| contato | text | nome da pessoa salvo pela equipe; tem prioridade sobre o nome do perfil do WhatsApp |
| whatsapp | text | |
| email | text | |
| origem | text | ex.: site, whatsapp, instagram |
| interesse | text | |
| resumo | text | length ≤ 4000 |
| dados | jsonb | `pg_column_size(dados) <= 20000` |
| crm | jsonb | not null default `'{}'` — estado interno do CRM (funil, notas…) |
| updated_at | timestamptz | default now() |
| removed_at / removed_by | timestamptz / uuid | v5: "Remover dos leads" — sai da lista, mantém contato, conversa e anotações; não volta sozinho |

`crm` (jsonb, gravado pelo app) inclui `estagio`, `estagioManual` (etapa escolhida à mão → o CRM só sugere), `sugIgnorada`, `propostaEnviadaEm` e `interesseManual` (temperatura fixada à mão: `nivel` = quente/morno/frio/sem_dados).

Índices: `leads_created_idx (created_at desc)`, `leads_phone_key (phone_key(whatsapp))`.

# Políticas (RLS)

- `site insere leads` (insert, **anon**): `crm = '{}'::jsonb` — o site só insere, nunca lê.
- `equipe cria/ve/edita/apaga leads` (authenticated): `is_admin()`.

# Triggers e automações

- `lead_notify` (after insert) → aviso `novo_lead` em [notifications](notifications.md).
- Mensagens novas com `lead_id` atualizam `leads.updated_at`.
- Conversa → lead (v5): `lead_from_identity(p_identity, p_modo)` — `ligar` (só liga a lead do mesmo número, com ou sem o 9), `auto` (liga ou cria; removido continua removido), `manual` ("Marcar como lead": cria ou traz de volta). Trava por contato e `pg_advisory_xact_lock` por `phone_key` → um lead por número. Lead novo entra em `estagio = 'novo'`; o histórico (`messages.lead_id`) vai junto. Só service role; o app usa `wa_to_lead(p_identity)` (admin). Ver [channel_identities](channel-identities.md).
- Realtime ligado.

# Notes

- Ligado a: [messages](messages.md), [meetings](meetings.md), [financeiro](financeiro.md), [crm_simulations](crm-simulations-e-presentations.md), [client_orgs](catalogo-veiculos.md).
- Um lead em "fechado" é tratado como cliente pela [classificação do WhatsApp](../concepts/classificacao-whatsapp.md).
