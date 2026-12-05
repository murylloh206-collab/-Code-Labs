---
type: Service
title: CodeLabs CRM
description: CRM interno da Code Labs (Vite + React) empacotado para Windows (Electron) e Android (Capacitor), com dados no Supabase.
resource: crm/README.md
tags: [crm, electron, capacitor, supabase]
timestamp: 2026-12-01
---

# Definição

- Código em `crm/` (Vite + React, `src/views/*`). Login por pessoa com conta `@codelabs.com`.
- Módulos: Tasks, Leads (funil, notas, PDF), Métricas do site, Simulação de divisão de lucro, Cofre de senhas, Equipe, Reuniões, Apresentação, Financeiro, Calendário, Caixa de entrada (Instagram/WhatsApp), aba WhatsApp, Catálogo de veículos, Atualizações.
- Versão única em `crm/package.json` (`2.0.0`): aparece em Ajustes → Aplicativo, vira o `versionName` do Android e a versão do instalador Windows; `versionCode = major*10000 + minor*100 + patch`.

# Comandos

| Comando | O que faz |
|---|---|
| `npm run app` | CRM em desenvolvimento |
| `npm run version:bump -- patch\|minor\|major` | sobe a versão (minor/patch até 99) |
| `npm run dist` | instalador Windows em `release/` (`.exe`, `.exe.blockmap`, `latest.yml`) |
| `npm run apk:release` | build + `cap sync` + `gradlew assembleRelease` + `apksigner` → `release/CodeLabs-CRM-<versão>.apk` |

# Notes

- Configuração: `.env` com `VITE_SUPABASE_URL` e a chave anon.
- Android: JDK 17 obrigatório (Capacitor 6); `CRM_JAVA_HOME` se estiver em outro lugar. Keystore `android/codelabs-release.jks` (alias `codelabs`) + `android/keystore.properties`, fora do git — **sem eles nenhuma versão nova instala por cima**.
- Windows ainda sem certificado de assinatura (SmartScreen avisa).
- Banco: SQLs na ordem `supabase.sql` → `supabase-releases.sql` → `supabase-v3.sql` → `supabase-v4-whatsapp.sql` ([Setup do Supabase](../runbooks/setup-supabase-crm.md)).
- Permissões: [Papéis e RLS](../concepts/papeis-e-rls.md).
