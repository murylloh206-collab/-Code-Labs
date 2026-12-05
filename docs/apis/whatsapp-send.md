---
type: API
title: whatsapp-send
description: Edge function que envia uma mensagem pendente pelo gateway de WhatsApp ou devolve o status da conexão; só para admins.
resource: crm/supabase/functions/whatsapp-send/index.ts
tags: [supabase, edge-function, whatsapp]
timestamp: 2026-12-01
---

# Contrato

`POST /functions/v1/whatsapp-send` com o JWT do usuário (`Authorization`). CORS liberado. Exige `rpc('is_admin') = true`, senão `403`.

| Body | Resposta |
|---|---|
| `{ "status": true }` | `{ ok, configured, connected, provider, account: WA_NUMBER, last_event }` — `last_event` vem de `app_settings['integracao_whatsapp'].ultimo_evento` |
| `{ "message_id": "<uuid>" }` | envia a mensagem; `{ ok, status, error? }` |

Erros: `400` pedido inválido/mensagem não informada; `405` método; `503` "O WhatsApp ainda não está conectado no servidor."

# Regras

- Trava atômica: só envia se `channel = 'whatsapp'`, `direction = 'out'`, `status in ('pendente','falhou')` e `external_id is null` → passa para `enviando`. Nunca reenvia o que já saiu.
- Conectado = Evolution `instance.state == 'open'`; Z-API `connected`.
- Só roda quando alguém clica em Enviar no CRM.

# Segredos

`WA_PROVIDER`, `WA_NUMBER`, `WA_WEBHOOK_TOKEN`; Evolution: `EVO_URL`, `EVO_API_KEY`, `EVO_INSTANCE`; Z-API: `ZAPI_INSTANCE`, `ZAPI_TOKEN`, `ZAPI_CLIENT_TOKEN`.

Ver [messages](../tables/messages.md).
