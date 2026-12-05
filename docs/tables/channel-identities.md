---
type: Table
title: channel_identities
description: Contatos de cada canal (WhatsApp, Instagram, site, e-mail) — é a "lista de contatos" do WhatsApp no CRM, com classificação e resumo da conversa.
resource: crm/supabase-v3.sql, crm/supabase-v4-whatsapp.sql, crm/supabase-v5-leads.sql
tags: [supabase, crm, whatsapp, instagram, contatos]
timestamp: 2026-12-01
---

# Schema

| Coluna | Tipo | Regras |
|---|---|---|
| id | uuid PK | |
| channel | text | in (`instagram`,`whatsapp`,`site`,`email`) |
| external_id | text | not null; unique `(channel, external_id)` — no WhatsApp é o telefone normalizado (começa com `55`) |
| lead_id | uuid | → leads on delete set null (null = ainda não é lead) |
| display_name / username | text | |
| created_at | timestamptz | |
| **v4:** picture_url | text | default `''` |
| category | text | in (`''`,`novo_cliente`,`orcamento`,`cliente`,`suporte`,`fornecedor`,`outros`) |
| category_manual | boolean | true = trocado à mão, a classificação automática não mexe |
| interest | text | v5: `quente`, `morno`, `frio`, `sem_dados` (os antigos `alto/medio/baixo/recusou` ainda são aceitos) |
| reason | text | motivo da classificação |
| classified_at | timestamptz | |
| last_message_at | timestamptz | |
| last_preview | text | `left(body, 140)` da última mensagem |
| last_direction | text | `in`/`out` |
| unread | integer | default 0 |
| archived | boolean | default false |
| updated_at | timestamptz | |
| **v5:** picture_at | timestamptz | última busca da foto (`/chat/fetchProfilePictureUrl`, no máximo a cada 3 dias) |
| awaiting | text | `''`, `nos`, `cliente` — ver [Aguardando nossa resposta](../concepts/aguardando-resposta.md) |
| awaiting_since / awaiting_preview | timestamptz / text | primeira mensagem pendente / prévia da última que pede resposta |
| last_reply_at | timestamptz | última resposta de verdade da equipe |
| resolved_at / resolved_as | timestamptz / text | "Marcar como resolvido" (`resolvido`) ou "Aguardando cliente" (`cliente`) |

Índice `ci_lista (channel, archived, last_message_at desc nulls last)`. RLS all: `is_admin()`. Realtime ligado.

# Regras

- `trg_message_identity` (after insert em [messages](messages.md)): atualiza `last_*`; `unread +1` só para mensagens `in` dos **últimos 10 min** (o histórico importado não conta); mensagem `out` recente zera `unread`; mensagem `in` recente desarquiva.
- RPCs (admin): `wa_mark_read(p_identity)` (só zera `unread`, não mexe em `awaiting`), `wa_to_lead(p_identity) → uuid` ("Marcar como lead" → `lead_from_identity(..,'manual')`), `relink_identity(p_identity, p_lead)`, `conv_set_state(p_identity, 'resolvido'|'cliente')`.
- v5: o mesmo número em outro formato (com ou sem o 9, `phoneVariants`) reaproveita o contato existente, no webhook e na sincronização.
- Classificação: [Classificação do WhatsApp](../concepts/classificacao-whatsapp.md).
