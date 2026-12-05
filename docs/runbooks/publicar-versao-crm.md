---
type: Runbook
title: Publicar uma versão nova do CRM
description: Rotina para gerar o APK/instalador e publicar a atualização pelo próprio CRM.
resource: crm/README.md
tags: [crm, releases, android, windows]
timestamp: 2026-12-01
---

# Passos

1. `npm run version:bump -- patch` (ex.: 2.0.0 → 2.0.1).
2. Gerar os arquivos:
   - Android: `npm run apk:release` → `release/CodeLabs-CRM-<versão>.apk`;
   - Windows: `npm run dist` → `.exe`, `.exe.blockmap` e `latest.yml` em `release/`.
3. CRM como admin geral → **Atualizações**: plataforma, versão (botão "Usar X"), "O que mudou", **Atualização obrigatória** se preciso, arquivos (no Windows os 3 juntos) → **Publicar versão**.
4. Em segundos os aparelhos mostram "Versão X disponível" (realtime). O CRM também verifica ao abrir e a cada 30 min.

# Regras e limites

- A versão precisa ser maior que a última da plataforma e os arquivos precisam ser da mesma versão (o banco confere — [app_releases](../tables/app-releases.md)).
- Arquivos no bucket `releases`, pasta `<platform>/<versão>/`.
- **Plano Free: 50 MB por arquivo** → o instalador do Windows (~80 MB) não sobe; instalar o `.exe` à mão no PC. Para liberar: plano Pro + Storage → Settings → Upload file size limit = 300 MB.
- Keystore Android: sem o mesmo `.jks` e as mesmas senhas, a atualização não instala por cima.
- Windows sem certificado: SmartScreen → "Mais informações → Executar assim mesmo". Com `.pfx`: `CSC_LINK`, `CSC_KEY_PASSWORD` e `publisherName` em `electron-builder.config.cjs`.
