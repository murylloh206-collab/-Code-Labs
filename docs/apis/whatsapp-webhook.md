---
type: API
title: whatsapp-webhook
description: Edge function que recebe os eventos do gateway de WhatsApp (Evolution API ou Z-API) e grava contatos e mensagens.
resource: crm/supabase/functions/whatsapp-webhook/index.ts
tags: [supabase, edge-function, whatsapp, webhook]
timestamp: 2026-12-01
---

# Contrato

- `POST https://<projeto>.supabase.co/functions/v1/whatsapp-webhook?token=<WA_WEBHOOK_TOKEN>` (ou header `x-webhook-token`).
- Deploy **sem JWT**: `supabase functions deploy whatsapp-webhook --no-verify-jwt`.
- Respostas: não-POST → `200 ok`; token inválido → `403 forbidden` (comparação `safeEqual`); JSON inválido → `400 bad json`; instância diferente de `EVO_INSTANCE` → `200 ignorado`.
- Eventos assinados no gateway — Evolution: `MESSAGES_UPSERT`, `MESSAGES_UPDATE`, `SEND_MESSAGE`; Z-API: "Ao receber" e "Status da mensagem".

# Comportamento

- `status`: atualiza `messages.status` por `external_id`, só avançando (`lida` vale a partir de `enviada`/`entregue`; `entregue` a partir de `enviada`).
- Mensagem: ignora o próprio número (`WA_NUMBER`) e grupos; não duplica por `(channel, external_id)`; `ensureIdentity` cria/atualiza o contato em [channel_identities](../tables/channel-identities.md).
- `fromMe` (enviada pelo celular ou eco do CRM): casa com mensagem `enviando` dos últimos 5 min com o mesmo corpo e sem `external_id`; senão grava como `out`.
- Depois chama `reclassify` → [Classificação do WhatsApp](../concepts/classificacao-whatsapp.md).
- Usa service role (`SUPABASE_SERVICE_ROLE_KEY`).

# Segredos

`WA_PROVIDER` (`evolution`|`zapi`), `WA_NUMBER`, `WA_WEBHOOK_TOKEN`, `EVO_INSTANCE`.
