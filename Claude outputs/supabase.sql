-- =====================================================================
--  <Code> Labs CRM · banco de dados (Supabase)
--  Cole tudo no SQL Editor do Supabase e clique em RUN.
--  Pode rodar de novo sem medo: o script só cria o que ainda não existe
--  e atualiza as regras de acesso.
-- =====================================================================
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- 1. PERFIS (quem pode entrar e o que cada um pode fazer)
--    owner  = admin geral (Muryllo): tudo, cria usuários e distribui tasks
--    admin  = sócio (Davi): vê leads, métricas, simulação e cofre; conclui as próprias tasks
--    member = colaborador: só vê e conclui as próprias tasks
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  name text not null default '',
  role text not null default 'member' check (role in ('owner','admin','member')),
  hidden boolean not null default false,      -- true = só o admin geral enxerga essa pessoa
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and active
$$;
create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() = 'owner', false)
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('owner','admin'), false)
$$;
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_role() is not null
$$;
-- quem eu posso enxergar
create or replace function public.can_see(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when p = auth.uid() then public.is_staff()
    when public.is_owner() then true
    when public.my_role() = 'admin' then exists (select 1 from public.profiles x where x.id = p and not x.hidden and x.active)
    when public.my_role() = 'member' then exists (select 1 from public.profiles x where x.id = p and x.role = 'owner')
    else false end
$$;

drop policy if exists "perfis visiveis" on public.profiles;
create policy "perfis visiveis" on public.profiles for select to authenticated using (public.can_see(id));
drop policy if exists "perfis editaveis" on public.profiles;
create policy "perfis editaveis" on public.profiles for update to authenticated using (id = auth.uid() or public.is_owner());

-- quem não é o admin geral só pode trocar o próprio nome
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner() then
    if new.role <> old.role or new.hidden <> old.hidden or new.active <> old.active or new.email <> old.email then
      raise exception 'Apenas o admin geral pode alterar papéis e acessos.';
    end if;
  end if;
  if old.role = 'owner' and (new.role <> 'owner' or not new.active)
     and (select count(*) from public.profiles where role = 'owner' and active and id <> old.id) = 0 then
    raise exception 'A empresa precisa de pelo menos um admin geral.';
  end if;
  return new;
end $$;
drop trigger if exists guard_profile on public.profiles;
create trigger guard_profile before update on public.profiles for each row execute function public.guard_profile();

-- cria o perfil quando um usuário é criado
--   * o primeiro usuário vira o admin geral
--   * usuários criados pelo admin geral (tela Equipe) já vêm com o papel certo
--   * qualquer outro cadastro entra desativado
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r text := coalesce(new.raw_app_meta_data->>'crm_role', '');
  h boolean := coalesce((new.raw_app_meta_data->>'crm_hidden')::boolean, false);
  a boolean := true;
begin
  if not exists (select 1 from public.profiles where role = 'owner' and active) then
    r := 'owner'; h := false;
  elsif r not in ('admin','member') then
    r := 'member'; a := false;
  end if;
  insert into public.profiles (id, email, name, role, hidden, active)
  values (new.id, lower(new.email), coalesce(nullif(new.raw_user_meta_data->>'name',''), split_part(new.email,'@',1)), r, h, a)
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ---------- administração de usuários (só o admin geral) ----------
create or replace function public.admin_create_user(p_email text, p_password text, p_name text, p_role text, p_hidden boolean default false)
returns uuid language plpgsql security definer set search_path = public, auth, extensions as $$
declare
  new_id uuid := gen_random_uuid();
  e text := lower(trim(p_email));
begin
  if not public.is_owner() then raise exception 'Apenas o admin geral pode criar usuários.'; end if;
  if p_role not in ('admin','member') then raise exception 'Papel inválido.'; end if;
  if length(coalesce(p_password,'')) < 8 then raise exception 'A senha precisa ter pelo menos 8 caracteres.'; end if;
  if e !~ '^[a-z0-9._-]+@codelabs\.com$' then raise exception 'Use um e-mail @codelabs.com.'; end if;
  if exists (select 1 from auth.users where lower(email) = e) then raise exception 'Já existe um usuário com esse e-mail.'; end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', new_id, 'authenticated', 'authenticated', e,
    crypt(p_password, gen_salt('bf')), now(),
    jsonb_build_object('provider','email','providers',jsonb_build_array('email'),'crm_role',p_role,'crm_hidden',coalesce(p_hidden,false)),
    jsonb_build_object('name', trim(p_name)), now(), now(), '', '', '', '');

  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), new_id, new_id::text,
    jsonb_build_object('sub', new_id::text, 'email', e, 'email_verified', true), 'email', now(), now(), now());
  return new_id;
end $$;

create or replace function public.admin_set_password(p_user uuid, p_password text)
returns void language plpgsql security definer set search_path = public, auth, extensions as $$
begin
  if not public.is_owner() then raise exception 'Apenas o admin geral pode trocar a senha de outra pessoa.'; end if;
  if length(coalesce(p_password,'')) < 8 then raise exception 'A senha precisa ter pelo menos 8 caracteres.'; end if;
  update auth.users set encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = now() where id = p_user;
end $$;

create or replace function public.admin_set_active(p_user uuid, p_active boolean)
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.is_owner() then raise exception 'Apenas o admin geral pode ativar ou desativar contas.'; end if;
  if p_user = auth.uid() then raise exception 'Você não pode desativar a sua própria conta.'; end if;
  update public.profiles set active = p_active where id = p_user;
  update auth.users set banned_until = case when p_active then null else 'infinity'::timestamptz end where id = p_user;
end $$;

revoke all on function public.admin_create_user(text,text,text,text,boolean) from public, anon;
revoke all on function public.admin_set_password(uuid,text) from public, anon;
revoke all on function public.admin_set_active(uuid,boolean) from public, anon;
grant execute on function public.admin_create_user(text,text,text,text,boolean) to authenticated;
grant execute on function public.admin_set_password(uuid,text) to authenticated;
grant execute on function public.admin_set_active(uuid,boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 2. TASKS (só o admin geral cria e distribui; cada um conclui as suas)
-- ---------------------------------------------------------------------
create table if not exists public.task_templates (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 200),
  description text not null default '',
  assignee uuid not null references public.profiles(id) on delete cascade,
  difficulty smallint not null default 2 check (difficulty between 1 and 3),
  repeat text not null default 'weekdays' check (repeat in ('daily','weekdays')),
  active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 200),
  description text not null default '',
  assignee uuid not null references public.profiles(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  difficulty smallint not null default 2 check (difficulty between 1 and 3),
  due_date date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  status text not null default 'todo' check (status in ('todo','done')),
  done_at timestamptz,
  note text not null default '',
  template_id uuid references public.task_templates(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists tasks_template_day on public.tasks (template_id, due_date) where template_id is not null;
create index if not exists tasks_assignee_day on public.tasks (assignee, due_date);
alter table public.tasks enable row level security;
alter table public.task_templates enable row level security;

drop policy if exists "tasks ver" on public.tasks;
create policy "tasks ver" on public.tasks for select to authenticated
  using (assignee = auth.uid() or public.is_owner() or (public.is_admin() and public.can_see(assignee)));
drop policy if exists "tasks criar" on public.tasks;
create policy "tasks criar" on public.tasks for insert to authenticated with check (public.is_owner());
drop policy if exists "tasks atualizar" on public.tasks;
create policy "tasks atualizar" on public.tasks for update to authenticated using (public.is_owner() or assignee = auth.uid());
drop policy if exists "tasks apagar" on public.tasks;
create policy "tasks apagar" on public.tasks for delete to authenticated using (public.is_owner());

drop policy if exists "modelos de task" on public.task_templates;
create policy "modelos de task" on public.task_templates for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- quem recebe a task só pode marcar como feita (e deixar um comentário)
create or replace function public.guard_task() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner() then
    if new.title <> old.title or new.description <> old.description or new.assignee <> old.assignee
       or new.difficulty <> old.difficulty or new.due_date <> old.due_date
       or new.created_by is distinct from old.created_by or new.template_id is distinct from old.template_id then
      raise exception 'Só o admin geral pode editar a task. Você pode marcar como feita.';
    end if;
  end if;
  if new.status = 'done' and old.status <> 'done' then new.done_at := now(); end if;
  if new.status = 'todo' then new.done_at := null; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists guard_task on public.tasks;
create trigger guard_task before update on public.tasks for each row execute function public.guard_task();

-- cria as tasks repetidas do dia (chamado pelo CRM quando alguém entra)
create or replace function public.generate_daily_tasks() returns integer
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'America/Sao_Paulo')::date; n integer;
begin
  if not public.is_staff() then return 0; end if;
  insert into public.tasks (title, description, assignee, created_by, difficulty, due_date, template_id)
  select t.title, t.description, t.assignee, t.created_by, t.difficulty, d, t.id
  from public.task_templates t
  join public.profiles p on p.id = t.assignee and p.active
  where t.active and (t.repeat = 'daily' or extract(isodow from d) < 6)
  on conflict (template_id, due_date) where template_id is not null do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.generate_daily_tasks() from public, anon;
grant execute on function public.generate_daily_tasks() to authenticated;

-- ---------------------------------------------------------------------
-- 3. LEADS E EVENTOS DO SITE (o site só insere; o CRM lê com login)
-- ---------------------------------------------------------------------
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  empresa text, contato text, whatsapp text, email text,
  origem text, interesse text, resumo text,
  dados jsonb
);
alter table public.leads add column if not exists crm jsonb not null default '{}'::jsonb;
alter table public.leads add column if not exists updated_at timestamptz not null default now();

create table if not exists public.events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  kind text not null, page text, session text, meta jsonb
);
create index if not exists events_created_idx on public.events (created_at desc);
create index if not exists leads_created_idx on public.leads (created_at desc);
alter table public.leads enable row level security;
alter table public.events enable row level security;

do $$ begin
  alter table public.events add constraint events_tamanho check (length(kind) <= 40 and length(coalesce(page,'')) <= 120 and length(coalesce(session,'')) <= 80 and pg_column_size(meta) <= 4000);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.leads add constraint leads_tamanho check (pg_column_size(dados) <= 20000 and length(coalesce(resumo,'')) <= 4000);
exception when duplicate_object then null; end $$;

drop policy if exists "site insere leads" on public.leads;
create policy "site insere leads" on public.leads for insert to anon with check (crm = '{}'::jsonb);
drop policy if exists "equipe cria leads" on public.leads;
create policy "equipe cria leads" on public.leads for insert to authenticated with check (public.is_admin());
drop policy if exists "equipe ve leads" on public.leads;
create policy "equipe ve leads" on public.leads for select to authenticated using (public.is_admin());
drop policy if exists "equipe edita leads" on public.leads;
create policy "equipe edita leads" on public.leads for update to authenticated using (public.is_admin());
drop policy if exists "equipe apaga leads" on public.leads;
create policy "equipe apaga leads" on public.leads for delete to authenticated using (public.is_admin());

drop policy if exists "site insere eventos" on public.events;
create policy "site insere eventos" on public.events for insert to anon with check (true);
drop policy if exists "equipe ve eventos" on public.events;
create policy "equipe ve eventos" on public.events for select to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------
-- 4. INSTAGRAM, DOCUMENTOS E DADOS DA EMPRESA
-- ---------------------------------------------------------------------
create table if not exists public.posts (
  id text primary key, data jsonb not null,
  created_by uuid default auth.uid(), updated_at timestamptz not null default now()
);
create table if not exists public.documents (
  id text primary key, data jsonb not null,
  created_by uuid default auth.uid(), updated_at timestamptz not null default now()
);
create table if not exists public.app_settings (
  key text primary key, data jsonb not null, updated_at timestamptz not null default now()
);
alter table public.posts enable row level security;
alter table public.documents enable row level security;
alter table public.app_settings enable row level security;
drop policy if exists "posts equipe" on public.posts;
create policy "posts equipe" on public.posts for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "docs equipe" on public.documents;
create policy "docs equipe" on public.documents for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "ajustes equipe" on public.app_settings;
create policy "ajustes equipe" on public.app_settings for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------
-- 5. SIMULAÇÃO DE DIVISÃO E COFRE DE SENHAS (só admins)
-- ---------------------------------------------------------------------
create table if not exists public.simulations (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Simulação',
  data jsonb not null,
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);
alter table public.simulations enable row level security;
drop policy if exists "simulacoes admins" on public.simulations;
create policy "simulacoes admins" on public.simulations for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- anotações que só o admin geral enxerga (ex.: repasse da parte dele)
create table if not exists public.owner_private (
  key text primary key, data jsonb not null, updated_at timestamptz not null default now()
);
alter table public.owner_private enable row level security;
drop policy if exists "privado do admin geral" on public.owner_private;
create policy "privado do admin geral" on public.owner_private for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- cofre: o banco só guarda texto criptografado. A senha mestra nunca sai do aparelho.
create table if not exists public.vault_meta (
  id integer primary key default 1 check (id = 1),
  salt text not null, iterations integer not null,
  check_iv text not null, check_ct text not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.vault_items (
  id uuid primary key default gen_random_uuid(),
  iv text not null, ct text not null,
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);
alter table public.vault_meta enable row level security;
alter table public.vault_items enable row level security;
drop policy if exists "cofre meta ver" on public.vault_meta;
create policy "cofre meta ver" on public.vault_meta for select to authenticated using (public.is_admin());
drop policy if exists "cofre meta criar" on public.vault_meta;
create policy "cofre meta criar" on public.vault_meta for insert to authenticated with check (public.is_admin());
drop policy if exists "cofre meta trocar" on public.vault_meta;
create policy "cofre meta trocar" on public.vault_meta for update to authenticated using (public.is_owner());
drop policy if exists "cofre meta apagar" on public.vault_meta;
create policy "cofre meta apagar" on public.vault_meta for delete to authenticated using (public.is_owner());
drop policy if exists "cofre itens" on public.vault_items;
create policy "cofre itens" on public.vault_items for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------
-- 6. TEMPO REAL (o CRM atualiza sozinho quando chega lead ou task)
-- ---------------------------------------------------------------------
do $$ begin alter publication supabase_realtime add table public.tasks; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.leads; exception when others then null; end $$;
