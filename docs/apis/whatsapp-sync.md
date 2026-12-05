---
type: API
title: whatsapp-sync
description: Edge function que importa contatos e histórico de conversas do WhatsApp da empresa (só Evolution API), em etapas.
resource: crm/supabase/functions/whatsapp-sync/index.ts
tags: [supabase, edge-function, whatsapp, importação]
timestamp: 2026-12-01
---

# Contrato

`POST /functions/v1/whatsapp-sync` com o JWT do usuário; só admins (`403`). Só funciona com `WA_PROVIDER = evolution` (`400` caso contrário); sem `EVO_URL`/`EVO_API_KEY`/`EVO_INSTANCE` → `503`.

| Etapa | Body | Faz |
|---|---|---|
| contatos | `{ "step": "contacts" }` | grava todos os contatos e devolve as conversas, da mais recente para a mais antiga |
| mensagens | `{ "step": "messages", "chats": [Chat...] }` | importa as últimas **60** mensagens (`POR_CONVERSA`) de até **15** conversas por chamada e classifica cada uma |

`Chat = { jid, phone, name, picture, at, unread }`. Chama a Evolution em `POST {EVO_URL}/chat/<path>/<EVO_INSTANCE>` com header `apikey`.

# Notes

- JIDs `@lid` usam `remoteJidAlt`/`senderPn` para achar o telefone; sem telefone, o contato é ignorado.
- No histórico importado, só quem falou nos **últimos 30 dias** vira lead sozinho ([Classificação](../concepts/classificacao-whatsapp.md)).
- Na UI: aba **WhatsApp → Sincronizar**.
