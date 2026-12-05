---
type: Table
title: notifications e notification_reads
description: Caixa de avisos do CRM (novo lead, mensagem, reunião amanhã, conta vencendo…) com leitura por pessoa.
resource: crm/supabase-v3.sql, crm/supabase-v4-whatsapp.sql
tags: [supabase, crm, avisos, inbox]
timestamp: 2026-12-01
---

# notifications

| Coluna | Tipo | Regras |
|---|---|---|
| id | uuid PK | |
| kind | text | in (`novo_lead`,`cliente_retornou`,`nova_mensagem`,`reuniao_amanha`,`acompanhamento_hoje`,`despesa_vence_hoje`,`falha_envio`) |
| title / body | text | |
| area | text | in (`leads`,`inbox`,`calendario`,`financeiro`,`reunioes`) |
| link_type | text | in (`lead`,`conversa`,`evento`,`despesa`,`reuniao`,`contato`) — `contato` entrou na v4 |
| link_id | uuid | |
| recipient | uuid | → profiles; null = todos os admins |
| dedupe_key | text unique | evita aviso repetido |
| created_at | timestamptz | |

RLS select: `is_admin() and (recipient is null or recipient = auth.uid())`. Realtime ligado.

# notification_reads

PK `(notification_id, user_id)`, `read_at`. RLS all: `user_id = auth.uid()`.

# Geração

- `notify(kind, title, body, area, link_type, link, key, recipient default null)` — `on conflict (dedupe_key) do nothing`; **sem execute** para anon/authenticated (só triggers e funções security definer).
- Chaves usadas: `lead:<id>`, `msg:<id>`, `reuniao_amanha:<id>:<dia>`, `retorno_hoje:<id>:<dia>`, `vence_hoje:<id>:<dia>`.
- `generate_daily_alerts() → integer` (admin): reunião amanhã, retorno hoje, despesa vence hoje. Rodar de novo não duplica.
- Origens: [leads](leads.md), [messages](messages.md), [meetings](meetings.md), [financeiro](financeiro.md).
