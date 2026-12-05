---
type: Runbook
title: Setup do Supabase do CRM
description: Configuração inicial do projeto Supabase do CRM — ordem dos SQLs, primeiro usuário (admin geral) e conexão do app.
resource: crm/README.md
tags: [supabase, crm, setup]
timestamp: 2026-12-01
---

# Passos

1. Criar o projeto em supabase.com.
2. SQL Editor, **nesta ordem** (todos podem rodar de novo sem estragar nada):
   1. `crm/supabase.sql` — perfis, tasks, leads, eventos, cofre, ajustes;
   2. `crm/supabase-releases.sql` — bucket `releases` + `app_releases`;
   3. `crm/supabase-v3.sql` — financeiro, reuniões, agenda, apresentações, conversas, avisos, catálogo;
   4. `crm/supabase-v4-whatsapp.sql` — colunas de contato/classificação do WhatsApp;
   5. `crm/supabase-v5-leads.sql` — lead uma vez por número, remover/voltar, aguardando resposta, temperatura nova.
3. Authentication → Sign In / Providers: **desligar "Allow new users to sign up"** (contas só pelo CRM).
4. Authentication → Users → Add user: e-mail do admin geral `@codelabs.com`, senha, **Auto Confirm User**. O primeiro usuário vira o `owner`.
5. Project Settings → API: copiar Project URL e chave anon public para `crm/.env` (a partir de `.env.example`) ou colar na tela de conexão.
6. Entrar no CRM como admin geral e criar as outras contas em **Equipe**.

# Notes

Tabelas: [profiles](../tables/profiles.md), [app_releases](../tables/app-releases.md). Papéis: [Papéis e RLS](../concepts/papeis-e-rls.md).
