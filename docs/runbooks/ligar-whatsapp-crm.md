---
type: Runbook
title: Ligar o WhatsApp (e o Instagram) no CRM
description: Passo a passo para conectar o gateway de WhatsApp e o Instagram Direct às edge functions do Supabase.
resource: crm/README.md
tags: [whatsapp, instagram, supabase, setup]
timestamp: 2026-12-01
---

# WhatsApp

1. Gateway: Evolution API ([Render](../services/evolution-gateway.md)) — criar a instância `codelabs` e ler o QR code com o WhatsApp Business; ou Z-API (paga): copiar ID, token e Client-Token.
2. Segredos no Supabase (nunca no app):
   ```
   supabase secrets set WA_PROVIDER=evolution WA_NUMBER=5519995952224 WA_WEBHOOK_TOKEN=<frase-secreta>
   supabase secrets set EVO_URL=<url-da-evolution> EVO_API_KEY=... EVO_INSTANCE=codelabs
   # ou Z-API: WA_PROVIDER=zapi ZAPI_INSTANCE=... ZAPI_TOKEN=... ZAPI_CLIENT_TOKEN=...
   ```
3. Rodar `crm/supabase-v4-whatsapp.sql` (depois do v3) e `crm/supabase-v5-leads.sql` (depois do v4).
4. Deploy:
   ```
   supabase functions deploy whatsapp-webhook --no-verify-jwt
   supabase functions deploy whatsapp-send
   supabase functions deploy whatsapp-sync
   ```
5. Webhook no gateway: `https://<projeto>.supabase.co/functions/v1/whatsapp-webhook?token=<WA_WEBHOOK_TOKEN>` — Evolution: `MESSAGES_UPSERT`, `MESSAGES_UPDATE`, `SEND_MESSAGE`.
6. Em **Ajustes**, o cartão WhatsApp deve mostrar "conectado".
7. Aba **WhatsApp → Sincronizar**: traz todos os contatos e as últimas 60 mensagens de cada conversa.
8. **Ajustes → WhatsApp → Mensagens automáticas do WhatsApp Business**: colar a saudação e a ausência do celular (não contam como resposta).

# Instagram Direct

1. Conta profissional + app na Meta com `instagram_business_basic` e `instagram_business_manage_messages`.
2. `supabase secrets set IG_APP_SECRET=... IG_VERIFY_TOKEN=... IG_ACCESS_TOKEN=... IG_ACCOUNT_ID=... IG_GRAPH_VERSION=v25.0`
3. `supabase functions deploy instagram-webhook --no-verify-jwt` e `supabase functions deploy instagram-send`.
4. Webhook na Meta: `.../functions/v1/instagram-webhook`, token = `IG_VERIFY_TOKEN`, assinar `messages`.

APIs: [whatsapp-webhook](../apis/whatsapp-webhook.md), [whatsapp-send](../apis/whatsapp-send.md), [whatsapp-sync](../apis/whatsapp-sync.md), [instagram-webhook](../apis/instagram-webhook.md), [instagram-send](../apis/instagram-send.md).
