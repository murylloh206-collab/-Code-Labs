---
type: Table
title: messages
description: Mensagens de todos os canais (WhatsApp, Instagram, site, e-mail, manual), recebidas e enviadas, com status de entrega.
resource: crm/supabase-v3.sql, crm/supabase-v4-whatsapp.sql, crm/supabase-v5-leads.sql
tags: [supabase, crm, whatsapp, instagram, inbox]
timestamp: 2026-12-01
---

# Schema

| Coluna | Tipo | Regras |
|---|---|---|
| id | uuid PK | |
| lead_id | uuid | → leads on delete cascade |
| identity_id | uuid | → channel_identities on delete set null |
| channel | text | in (`instagram`,`whatsapp`,`site`,`email`,`manual`) |
| direction | text | in (`in`,`out`) |
| sender_name | text | |
| body | text | |
| external_id | text | id do provedor; unique `(channel, external_id)` → mensagens repetidas não duplicam |
| client_key | uuid unique | idempotência do app |
| status | text | default `'recebida'`, in (`recebida`,`pendente`,`enviando`,`enviada`,`entregue`,`lida`,`falhou`) |
| error | text | |
| attempts | integer | default 0 |
| sent_by | uuid | default auth.uid() |
| provider_at | timestamptz | horário no provedor |
| created_at / updated_at | timestamptz | |
| is_auto | boolean | v5: saudação/ausência do WhatsApp Business (texto em `app_settings['whatsapp_automaticas'].textos` ou enviada até 6 s depois da mensagem do cliente). Não conta como resposta nem na temperatura |

Índices: `messages_lead (lead_id, created_at)`, `messages_identity (identity_id, created_at)`. Realtime ligado.

# Políticas (RLS)

- select: `is_admin()`.
- insert (`mensagens escrever`, v4): `is_admin()` e
  - `direction = 'out' and status = 'pendente' and channel <> 'manual' and (lead_id or identity_id not null)`, **ou**
  - `channel = 'manual' and status in ('enviada','recebida') and lead_id is not null`.
- Ninguém da equipe faz update: o status é mudado só pelas edge functions (service role).

# Ciclo de envio

`pendente` → (função `*-send` trava) `enviando` → `enviada` → `entregue` → `lida`; ou `falhou` (pode tentar de novo). Nunca reenvia uma mensagem com `external_id`.

# Triggers

- `message_identity` → resumo em [channel_identities](channel-identities.md).
- `message_awaiting` (v5; insert e update de `status`, `is_auto`, `identity_id`, `created_at`) → `conv_recompute(identity)` ([Aguardando nossa resposta](../concepts/aguardando-resposta.md)).
- `message_notify` → aviso `nova_mensagem` ou `cliente_retornou` em [notifications](notifications.md); ignora `out`, `manual` e mensagens com mais de 10 min (histórico importado).

# Notes

APIs: [whatsapp-webhook](../apis/whatsapp-webhook.md), [whatsapp-send](../apis/whatsapp-send.md), [whatsapp-sync](../apis/whatsapp-sync.md), [instagram-webhook](../apis/instagram-webhook.md), [instagram-send](../apis/instagram-send.md).
