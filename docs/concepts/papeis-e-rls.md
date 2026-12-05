---
type: Concept
title: Papéis e RLS do CRM
description: Os três papéis da equipe (owner, admin, member) e as funções SQL que aplicam as permissões no banco.
resource: crm/supabase.sql, crm/README.md
tags: [supabase, crm, rls, permissões]
timestamp: 2026-12-01
---

# Definição

| Papel (`profiles.role`) | Nome na UI | O que pode |
|---|---|---|
| `owner` | Admin geral | Tudo: cria contas, distribui tasks, leads, métricas, simulação, cofre, publica versões, cria lojas clientes. |
| `admin` | Admin | Leads, métricas, simulação, cofre, financeiro, reuniões, inbox. Conclui as tasks que recebe, mas não distribui. |
| `member` | Colaborador | Só vê e conclui as próprias tasks. |

Há ainda o **lojista** (usuário em `client_members`), que não tem perfil da equipe: [Catálogo de veículos](../tables/catalogo-veiculos.md).

# Funções (todas `stable security definer`)

- `my_role()` — papel do usuário logado, só se `active`.
- `is_owner()` — `my_role() = 'owner'`.
- `is_admin()` — `my_role() in ('owner','admin')`.
- `is_staff()` — qualquer papel ativo.
- `can_see(p uuid)` — a si mesmo: se for staff; owner vê todos; admin vê perfis ativos e não `hidden`; member só vê owners.

# Notes

- As permissões ficam no banco (RLS): mesmo que alguém mexa no app, o banco não entrega o que a pessoa não pode ver.
- Edge functions conferem `rpc('is_admin')` com o JWT do usuário antes de usar a service role.
- Detalhes: [profiles](../tables/profiles.md).
