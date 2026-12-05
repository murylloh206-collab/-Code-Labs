---
type: API
title: instagram-webhook
description: Edge function que recebe o webhook da Meta para mensagens do Instagram Direct.
resource: crm/supabase/functions/instagram-webhook/index.ts
tags: [supabase, edge-function, instagram, meta, webhook]
timestamp: 2026-12-01
---

# Contrato

- `GET` — verificação da Meta (`hub.challenge` com `IG_VERIFY_TOKEN`); inválido → `403`.
- `POST` — confere `X-Hub-Signature-256` com `IG_APP_SECRET` em **todo** evento (`401 invalid signature`); JSON inválido → `400`.
- Deploy sem JWT: `supabase functions deploy instagram-webhook --no-verify-jwt`.
- Na Meta: URL `https://<projeto>.supabase.co/functions/v1/instagram-webhook`, assinar o campo `messages`.

# Comportamento

- Ignora mensagens repetidas pelo id da Meta; contato novo que escreve vira lead com origem `instagram`.
- Busca nome/username em `graph.instagram.com/<IG_GRAPH_VERSION>/<igsid>?fields=name,username` quando há `IG_ACCESS_TOKEN`.

# Segredos

`IG_APP_SECRET`, `IG_VERIFY_TOKEN`, `IG_ACCESS_TOKEN`, `IG_ACCOUNT_ID`, `IG_GRAPH_VERSION` (padrão `v25.0`).

Ver [messages](../tables/messages.md) e [instagram-send](instagram-send.md).
