---
type: API
title: instagram-send
description: Edge function que envia uma resposta pelo Instagram Direct (dentro da janela de 24 h) ou devolve o status da integração; só admins.
resource: crm/supabase/functions/instagram-send/index.ts
tags: [supabase, edge-function, instagram, meta]
timestamp: 2026-12-01
---

# Contrato

`POST /functions/v1/instagram-send` com o JWT do usuário; exige `is_admin()` (`403`).

| Body | Resposta |
|---|---|
| `{ "status": true }` | `{ ok, configured, account: "@username", last_event }` — `configured` exige `IG_ACCESS_TOKEN`, `IG_ACCOUNT_ID`, `IG_APP_SECRET` e `IG_VERIFY_TOKEN` |
| `{ "message_id": "<uuid>" }` | envia; `{ ok, status, error? }` |

Sem token/conta → `503` "O Instagram ainda não está conectado no servidor."

# Regras

- Mesma trava atômica de [whatsapp-send](whatsapp-send.md) (`pendente|falhou` → `enviando`, `channel = 'instagram'`).
- Só envia dentro da **janela de 24 h** desde a última mensagem recebida (`insideWindow`); erros da Graph API são traduzidos por `errorPt`.
- Para responder quem não é da equipe do app, a Meta exige análise do app (acesso avançado). Permissões: `instagram_business_basic`, `instagram_business_manage_messages`.
