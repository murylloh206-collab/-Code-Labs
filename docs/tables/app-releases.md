---
type: Table
title: app_releases
description: Uma linha por versão publicada do app CRM, por plataforma (android/windows); alimenta a atualização pelo próprio CRM.
resource: crm/supabase-releases.sql
tags: [supabase, crm, releases, atualização]
timestamp: 2026-12-01
---

# Schema

| Coluna | Tipo | Regras |
|---|---|---|
| id | uuid PK | |
| platform | text | check in (`'android'`,`'windows'`) |
| version | text | check `^[0-9]+\.[0-9]{1,2}\.[0-9]{1,2}$` |
| version_code | integer | > 0 — sempre recalculado pelo trigger |
| file_path | text | length 3..300, precisa começar com `<platform>/<version>/` |
| size_bytes | bigint | default 0, ≥ 0 |
| notes | text | default `''`, ≤ 4000 |
| mandatory | boolean | default false |
| published_by | uuid | → profiles(id) on delete set null, default auth.uid() |
| created_at | timestamptz | |

Unique `(platform, version)`; índice `app_releases_platform_code (platform, version_code desc)`.

# Regras (trigger `guard_release`)

- `version_code = major*10000 + minor*100 + patch` (2.0.1 → 20001).
- Insert: a versão precisa ser maior que a última da mesma plataforma; `published_by = auth.uid()`.
- Update: só `notes` e `mandatory` mudam ("Para trocar a versão ou o arquivo, apague e publique de novo.").

# Políticas

- select: `is_staff()`; insert/update/delete: `is_owner()`.
- Bucket Storage `releases`: **leitura pública** (o electron-updater precisa de URL fixa); listar = staff; enviar/trocar/apagar = owner.
- Realtime ligado (o aviso de "nova versão" chega na hora).

# Notes

- Plano Free do Supabase: máx. 50 MB por arquivo — o APK (~10 MB) passa, o instalador do Windows (~80 MB) não.
- Procedimento: [Publicar versão do CRM](../runbooks/publicar-versao-crm.md).
