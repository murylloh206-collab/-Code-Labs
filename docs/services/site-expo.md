---
type: Service
title: Site institucional Code Labs (Expo)
description: Site da Code Labs em React Native + React Native Web (Expo SDK 58, TypeScript), que envia leads e eventos de pixel para o CRM.
resource: README.md, package.json, AGENTS.md
tags: [expo, react-native-web, site]
timestamp: 2026-12-01
---

# Definição

- Raiz do repositório: `expo ~58.0.26`, `react-native 0.88.1`, `react 19.3.0`, `react-native-web ~0.21.4`, `react-native-svg 15.16.0`.
- Código em `src/` (`site/`, `sections/`, `estudio/`, `ConsentManager.ts`, `CookieBanner.tsx`, `WhatsAppGateway.ts`, `theme.ts`…).
- Rodar: `npm install` → `npm run dev`. Build web: `npm run build:web`.

# Integração com o CRM

- Leads do formulário → insert anon em [leads](../tables/leads.md) (com `crm = '{}'`).
- Pixel → insert anon em [events](../tables/events.md), respeitando o consentimento do banner de cookies.
- Configuração em `src/site/config.ts` (código gerado em CRM → Ajustes → Site e pixel).

# Notes

- `AGENTS.md`: sempre conferir a documentação versionada do Expo (v58) antes de mexer em APIs do Expo/RN; usar `npx expo install` para dependências.
