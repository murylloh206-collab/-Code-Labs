---
type: Table
title: profiles
description: Uma linha por pessoa da equipe do CRM (conta @codelabs.com), com o papel que define o que ela pode fazer.
resource: crm/supabase.sql
tags: [supabase, crm, auth, rls]
timestamp: 2026-12-01
---

# Schema

| Coluna | Tipo | Regras |
|---|---|---|
| id | uuid PK | `references auth.users(id) on delete cascade` |
| email | text | not null, unique |
| name | text | not null default `''` |
| role | text | not null default `'member'`, check in (`'owner'`,`'admin'`,`'member'`) |
| hidden | boolean | not null default false — true = só o admin geral enxerga a pessoa |
| active | boolean | not null default true |
| created_at | timestamptz | not null default now() |

# Políticas (RLS)

- `perfis visiveis` (select): `public.can_see(id)`
- `perfis editaveis` (update): `id = auth.uid() or public.is_owner()`

# Triggers

- `guard_profile` (before update): quem não é owner não muda `role`, `hidden`, `active` nem `email` ("Apenas o admin geral pode alterar papéis e acessos."); a empresa precisa sempre de pelo menos um owner ativo.
- `on_auth_user_created` (after insert em `auth.users`) → `handle_new_user()`:
  - o primeiro usuário vira `owner`;
  - usuários criados por `admin_create_user` herdam `crm_role`/`crm_hidden` de `raw_app_meta_data`;
  - qualquer outro cadastro entra como `member` com `active = false`;
  - (v3) usuários com `raw_app_meta_data.crm_client = true` (lojistas) **não** viram perfil.

# RPCs (só owner)

- `admin_create_user(p_email, p_password, p_name, p_role, p_hidden default false) → uuid` — e-mail precisa casar `^[a-z0-9._-]+@codelabs\.com$`, senha ≥ 8, papel em (`admin`,`member`).
- `admin_set_password(p_user uuid, p_password text)` — senha ≥ 8.
- `admin_set_active(p_user uuid, p_active boolean)` — não pode desativar a si mesmo; desativar seta `auth.users.banned_until = 'infinity'`.

# Notes

- Papéis e funções de permissão: [Papéis e RLS](../concepts/papeis-e-rls.md).
- Lojistas ficam em `client_members`, não aqui: [Catálogo de veículos](catalogo-veiculos.md).
