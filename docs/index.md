---
type: Index
title: CodeLabs Knowledge Base
description: Referência central do monorepo CodeLabs — site Expo, CRM (Vite/Electron/Capacitor + Supabase), gateway WhatsApp (Evolution API) e edge functions.
timestamp: 2026-12-01T00:00:00Z
---

# CodeLabs

## Serviços / Apps
- [CodeLabs CRM](services/crm.md) — CRM interno (Vite + Electron + Capacitor) com dados no Supabase.
- [Site institucional (Expo)](services/site-expo.md) — site em Expo/RN Web que envia leads e pixel ao CRM.
- [Gateway WhatsApp (Evolution API)](services/evolution-gateway.md) — Evolution v2.3.7 + Postgres no Render.

## Tabelas (Supabase)
- [profiles](tables/profiles.md) — equipe do CRM e papel de cada pessoa.
- [tasks e task_templates](tables/tasks.md) — tarefas diárias distribuídas pelo admin geral.
- [leads](tables/leads.md) — possíveis clientes vindos do site, WhatsApp, Instagram ou da equipe.
- [events](tables/events.md) — eventos do pixel do site (métricas).
- [app_settings, posts, documents, simulations, owner_private](tables/dados-gerais-jsonb.md) — tabelas chave/JSON do CRM.
- [vault_meta e vault_items](tables/cofre.md) — cofre de senhas criptografado no aparelho.
- [app_releases](tables/app-releases.md) — versões publicadas do CRM (android/windows).
- [financeiro](tables/financeiro.md) — vendas, recorrências, lançamentos e pagamentos (centavos).
- [meetings](tables/meetings.md) — reuniões com leads, resultado e retorno.
- [calendar_events](tables/calendar-events.md) — agenda única (reunião, conta, retorno, lembrete).
- [crm_simulations e presentations](tables/crm-simulations-e-presentations.md) — propostas por lead e apresentações sem dados internos.
- [channel_identities](tables/channel-identities.md) — contatos por canal, com classificação do WhatsApp.
- [messages](tables/messages.md) — mensagens de todos os canais e status de envio.
- [notifications](tables/notifications.md) — caixa de avisos do CRM.
- [catálogo de veículos](tables/catalogo-veiculos.md) — lojas clientes, lojistas, veículos e contatos.

## Conceitos
- [Papéis e RLS](concepts/papeis-e-rls.md) — owner / admin / member e funções de permissão.
- [Classificação do WhatsApp](concepts/classificacao-whatsapp.md) — categoria, temperatura (Quente/Morno/Frio/Sem dados) e quem vira lead sozinho.
- [Aguardando nossa resposta](concepts/aguardando-resposta.md) — de quem é a vez em cada conversa e o que limpa o estado.

## APIs / Edge Functions
- [whatsapp-webhook](apis/whatsapp-webhook.md) — recebe eventos do gateway de WhatsApp.
- [whatsapp-send](apis/whatsapp-send.md) — envia mensagem / status da conexão.
- [whatsapp-sync](apis/whatsapp-sync.md) — importa contatos e histórico (Evolution).
- [instagram-webhook](apis/instagram-webhook.md) — webhook da Meta para o Instagram Direct.
- [instagram-send](apis/instagram-send.md) — responde pelo Instagram (janela de 24 h).

## Runbooks
- [Setup do Supabase do CRM](runbooks/setup-supabase-crm.md) — ordem dos SQLs e primeiro usuário.
- [Publicar versão do CRM](runbooks/publicar-versao-crm.md) — APK/instalador e atualização pelo CRM.
- [Ligar WhatsApp e Instagram](runbooks/ligar-whatsapp-crm.md) — segredos, deploy das funções e webhooks.
