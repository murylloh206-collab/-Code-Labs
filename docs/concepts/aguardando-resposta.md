---
type: Concept
title: Aguardando nossa resposta
description: Estado de cada conversa (WhatsApp/Instagram) que mostra se a próxima mensagem é nossa ou do cliente, calculado no banco a partir das mensagens.
resource: crm/supabase-v5-leads.sql, crm/src/views/LeadBits.tsx
tags: [crm, whatsapp, inbox, vendas]
timestamp: 2026-12-01
---

# Definição

`channel_identities.awaiting`, recalculado por `conv_recompute(identity)` a cada mensagem nova ou mudança de status:

- **`nos`**: existe mensagem do cliente que pede resposta (`msg_needs_reply`) depois de `max(última resposta de verdade, resolved_at)` e nos últimos 30 dias. `awaiting_since` = a primeira dessas; `awaiting_preview` = a última.
- **`cliente`**: a equipe respondeu de verdade por último (ou marcou "Aguardando cliente").
- **`''`**: nada pendente, ou "Marcar como resolvido".

Resposta de verdade = mensagem `out`, fora do canal `manual`, `is_auto = false`, com status `enviada`, `entregue` ou `lida`. Envio pendente ou que falhou **não** conta.

`msg_needs_reply` é falso para "ok", "obrigado", "valeu", "perfeito, combinado", emoji ou figurinha; verdadeiro para perguntas, cumprimentos e áudio.

# O que NÃO muda o estado

Abrir a conversa, `wa_mark_read` (só mexe em `unread`) e mensagens automáticas (`is_auto`).

# Onde aparece

- Início → "Aguardando nossa resposta": só leads não removidos, mais antigos primeiro, "<nome> respondeu", prévia, tempo esperando e "Responder agora".
- Leads → filtro "Aguardando nossa resposta"; barra na conversa com "Aguardando cliente" e "Marcar como resolvido" (`conv_set_state`).
- WhatsApp → filtro "Aguardando resposta" e a mesma barra no topo da conversa.

Ver [channel_identities](../tables/channel-identities.md) e [messages](../tables/messages.md).
