---
type: Service
title: Gateway WhatsApp (Evolution API no Render)
description: Evolution API v2.3.7 com /manager/ e Postgres próprio, implantada no Render via Blueprint, que conecta o WhatsApp da empresa ao CRM.
resource: render.yaml, gateway/Dockerfile
tags: [whatsapp, evolution-api, render, docker]
timestamp: 2026-12-01
---

# Definição

- Imagem: `evoapicloud/evolution-api:v2.3.7`, porta `8080` (`gateway/Dockerfile`).
- Render Blueprint (`render.yaml`):
  - banco `codelabs-whatsapp-db` (`evolution_db`, usuário `evolution_user`, plano `basic-256mb`);
  - web service `codelabs-whatsapp-gateway`, runtime docker, plano `starter` (não hiberna, não desconecta o WhatsApp), health check `/`.

# Variáveis principais

| Chave | Valor |
|---|---|
| SERVER_URL | preencher manualmente (`https://codelabs-whatsapp-gateway.onrender.com`) |
| AUTHENTICATION_API_KEY | gerada pelo Render — Global API Key para entrar no `/manager/` |
| DATABASE_PROVIDER | `postgresql` (connection string do banco do Blueprint) |
| DATABASE_CONNECTION_CLIENT_NAME | `evolution_exchange` |
| DATABASE_SAVE_DATA_* | `true` (instância, mensagens, updates, contatos, chats, histórico) |
| CONFIG_SESSION_PHONE_CLIENT / NAME | `CodeLabs CRM` / `Chrome` |
| WHATSAPP_WEB_VERSION | `2.3000.1056523757` |
| LANGUAGE | `pt-BR` |
| CACHE_LOCAL_ENABLED / WEBSOCKET_ENABLED | `true`; Redis, RabbitMQ, SQS, S3 desligados |

# Notes

- Número da empresa: (19) 99595-2224, instância `codelabs`. Gateway **não oficial** (QR code): evite mensagens em massa para não ter o número bloqueado.
- A mesma Evolution pode ter outras instâncias (ex.: grupo de ofertas); o [webhook](../apis/whatsapp-webhook.md) ignora tudo que não seja `EVO_INSTANCE`.
- O WhatsApp desconecta aparelhos vinculados se o celular ficar ~14 dias sem abrir o app.
- Ligação com o CRM: [Ligar o WhatsApp no CRM](../runbooks/ligar-whatsapp-crm.md).
