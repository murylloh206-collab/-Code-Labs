---
type: Table
title: vault_meta e vault_items (cofre de senhas)
description: Cofre de senhas criptografado no aparelho com a senha mestra; o banco só guarda texto cifrado.
resource: crm/supabase.sql
tags: [supabase, crm, segurança, cofre]
timestamp: 2026-12-01
---

# Schema

**vault_meta** (linha única)

| Coluna | Tipo | Regras |
|---|---|---|
| id | integer PK | default 1, check `id = 1` |
| salt | text | not null |
| iterations | integer | not null |
| check_iv / check_ct | text | not null — verificador da senha mestra |
| created_at / updated_at | timestamptz | |

**vault_items**: id uuid PK, iv text not null, ct text not null, created_by default auth.uid(), updated_at.

# Políticas (RLS)

- vault_meta: select/insert `is_admin()`; update/delete `is_owner()`.
- vault_items (all): `is_admin()`.

# Notes

- A senha mestra nunca sai do aparelho e não fica guardada em lugar nenhum. **Se for esquecida, nada pode ser recuperado.**
