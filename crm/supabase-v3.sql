-- =====================================================================
--  <Code> Labs CRM · v3: reuniões, apresentação, simulação de CRM, agenda,
--  financeiro, caixa de entrada, conversas (Instagram) e catálogo de veículos.
--  Rode DEPOIS do supabase.sql (e do supabase-releases.sql, se usar).
--  Cole tudo no SQL Editor do Supabase e clique em RUN.
--  Pode rodar de novo: só cria o que falta e refaz funções e regras.
--  Valores em dinheiro ficam em CENTAVOS (bigint). Fuso: America/Sao_Paulo.
-- =====================================================================

create or replace function public.sp_today() returns date
language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
create or replace function public.sp_at(d date, t time default '09:00') returns timestamptz
language sql immutable as $$ select (d + t) at time zone 'America/Sao_Paulo' $$;

-- ---------------------------------------------------------------------
-- 1. FINANCEIRO (vendas, parcelas/cobranças, despesas, pagamentos, recorrências)
-- ---------------------------------------------------------------------
create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads(id) on delete set null,
  customer text not null check (length(customer) between 1 and 200),
  description text not null default '',
  kind text not null default 'projeto' check (kind in ('projeto','assinatura','outro')),
  total_cents bigint not null check (total_cents >= 0),
  signed_on date not null default public.sp_today(),
  status text not null default 'confirmada' check (status in ('confirmada','cancelada')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create table if not exists public.fin_recurring (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('receber','pagar')),
  description text not null check (length(description) between 1 and 200),
  category text not null default 'Outros',
  amount_cents bigint not null check (amount_cents > 0),
  day_of_month smallint not null default 10 check (day_of_month between 1 and 28),
  start_month date not null default date_trunc('month', public.sp_today())::date check (extract(day from start_month) = 1),
  end_month date check (end_month is null or extract(day from end_month) = 1),
  active boolean not null default true,
  sale_id uuid references public.sales(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete set null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create table if not exists public.fin_entries (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('receber','pagar')),
  sale_id uuid references public.sales(id) on delete cascade,
  recurring_id uuid references public.fin_recurring(id) on delete set null,
  lead_id uuid references public.leads(id) on delete set null,
  category text not null default 'Outros',
  description text not null check (length(description) between 1 and 200),
  reference_month date not null check (extract(day from reference_month) = 1),
  due_date date not null,
  amount_cents bigint not null check (amount_cents > 0),
  paid_cents bigint not null default 0,
  status text not null default 'aberto' check (status in ('aberto','parcial','pago','cancelado')),
  installment smallint, installments smallint,
  cancelled boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists fin_entries_recorrente_mes on public.fin_entries (recurring_id, reference_month) where recurring_id is not null;
create index if not exists fin_entries_venc on public.fin_entries (due_date);
create table if not exists public.fin_payments (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.fin_entries(id) on delete cascade,
  paid_on date not null default public.sp_today(),
  amount_cents bigint not null check (amount_cents > 0),
  method text not null default '',
  note text not null default '',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists fin_payments_data on public.fin_payments (paid_on);

alter table public.sales enable row level security;
alter table public.fin_recurring enable row level security;
alter table public.fin_entries enable row level security;
alter table public.fin_payments enable row level security;
drop policy if exists "vendas admins" on public.sales;
create policy "vendas admins" on public.sales for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "recorrencias admins" on public.fin_recurring;
create policy "recorrencias admins" on public.fin_recurring for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "lancamentos admins" on public.fin_entries;
create policy "lancamentos admins" on public.fin_entries for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "pagamentos admins" on public.fin_payments;
create policy "pagamentos admins" on public.fin_payments for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- status do lançamento sempre calculado pelos pagamentos (o app não decide sozinho)
create or replace function public.fin_recalc(p_entry uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pago bigint; tot bigint; canc boolean;
begin
  select coalesce(sum(amount_cents),0) into pago from public.fin_payments where entry_id = p_entry;
  select amount_cents, cancelled into tot, canc from public.fin_entries where id = p_entry;
  if tot is null then return; end if;
  if pago > tot then raise exception 'O pagamento passa do valor que falta neste lançamento.'; end if;
  update public.fin_entries set paid_cents = pago,
    status = case when canc then 'cancelado' when pago >= tot then 'pago' when pago > 0 then 'parcial' else 'aberto' end,
    updated_at = now()
  where id = p_entry;
end $$;
create or replace function public.trg_fin_payment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op in ('UPDATE','DELETE') then perform public.fin_recalc(old.entry_id); end if;
  if tg_op in ('INSERT','UPDATE') then perform public.fin_recalc(new.entry_id); end if;
  return null;
end $$;
drop trigger if exists fin_payment_recalc on public.fin_payments;
create trigger fin_payment_recalc after insert or update or delete on public.fin_payments for each row execute function public.trg_fin_payment();

create or replace function public.trg_fin_entry_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.amount_cents < new.paid_cents then raise exception 'O valor não pode ficar menor que o que já foi pago.'; end if;
  new.status := case when new.cancelled then 'cancelado' when new.paid_cents >= new.amount_cents then 'pago' when new.paid_cents > 0 then 'parcial' else 'aberto' end;
  new.reference_month := date_trunc('month', new.reference_month)::date;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists fin_entry_status on public.fin_entries;
create trigger fin_entry_status before insert or update on public.fin_entries for each row execute function public.trg_fin_entry_status();

-- gera os lançamentos recorrentes de um mês (rodar de novo não duplica)
create or replace function public.fin_generate_month(p_month date default null) returns integer
language plpgsql security definer set search_path = public as $$
declare m date := date_trunc('month', coalesce(p_month, public.sp_today()))::date; n integer;
begin
  if not public.is_admin() then return 0; end if;
  insert into public.fin_entries (type, recurring_id, sale_id, lead_id, category, description, reference_month, due_date, amount_cents, created_by)
  select r.type, r.id, r.sale_id, r.lead_id, r.category, r.description, m, m + (r.day_of_month - 1), r.amount_cents, r.created_by
  from public.fin_recurring r
  where r.active and r.start_month <= m and (r.end_month is null or r.end_month >= m)
  on conflict (recurring_id, reference_month) where recurring_id is not null do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.fin_generate_month(date) from public, anon;
grant execute on function public.fin_generate_month(date) to authenticated;

-- editar uma recorrência muda só os meses ainda não pagos, a partir do mês atual
create or replace function public.trg_fin_recurring_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.fin_entries e set
    amount_cents = new.amount_cents, description = new.description, category = new.category,
    due_date = e.reference_month + (new.day_of_month - 1)
  where e.recurring_id = new.id and e.paid_cents = 0 and not e.cancelled
    and e.reference_month >= date_trunc('month', public.sp_today())::date;
  if not new.active or new.end_month is not null then
    update public.fin_entries e set cancelled = true
    where e.recurring_id = new.id and e.paid_cents = 0 and not e.cancelled
      and e.reference_month >= date_trunc('month', public.sp_today())::date
      and (not new.active or e.reference_month > new.end_month);
  end if;
  return new;
end $$;
drop trigger if exists fin_recurring_update on public.fin_recurring;
create trigger fin_recurring_update after update on public.fin_recurring for each row execute function public.trg_fin_recurring_update();

-- ---------------------------------------------------------------------
-- 2. REUNIÕES
-- ---------------------------------------------------------------------
create table if not exists public.meetings (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads(id) on delete cascade,
  title text not null check (length(title) between 1 and 200),
  objective text not null default '',
  starts_at timestamptz not null,
  duration_min integer not null default 60 check (duration_min between 5 and 600),
  location text not null default '',
  status text not null default 'agendada' check (status in ('agendada','realizada','cancelada')),
  needs jsonb not null default '[]'::jsonb,
  internal_notes text not null default '',
  simulation_id uuid,
  outcome text check (outcome in ('avancou','sem_decisao','ganho','perdido')),
  outcome_notes text not null default '',
  objections text not null default '',
  next_step text not null default '',
  next_owner uuid references public.profiles(id) on delete set null,
  follow_up_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists meetings_inicio on public.meetings (starts_at);
alter table public.meetings enable row level security;
drop policy if exists "reunioes admins" on public.meetings;
create policy "reunioes admins" on public.meetings for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------
-- 3. AGENDA (um evento por coisa: a reunião, a conta e o acompanhamento
--    apontam para o MESMO evento; remarcar atualiza todos os lugares)
-- ---------------------------------------------------------------------
create table if not exists public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('reuniao','conta','acompanhamento','lembrete')),
  title text not null check (length(title) between 1 and 200),
  description text not null default '',
  starts_at timestamptz not null,
  ends_at timestamptz,
  all_day boolean not null default false,
  color text not null default '',
  remind_min integer not null default 30 check (remind_min between 0 and 10080),
  done boolean not null default false,
  amount_cents bigint,
  lead_id uuid references public.leads(id) on delete set null,
  meeting_id uuid unique references public.meetings(id) on delete cascade,
  followup_meeting_id uuid unique references public.meetings(id) on delete cascade,
  entry_id uuid unique references public.fin_entries(id) on delete cascade,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists calendar_inicio on public.calendar_events (starts_at);
alter table public.calendar_events enable row level security;
drop policy if exists "agenda admins" on public.calendar_events;
create policy "agenda admins" on public.calendar_events for all to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public.trg_meeting_event() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text;
begin
  select empresa into who from public.leads where id = new.lead_id;
  if new.status = 'cancelada' then
    delete from public.calendar_events where meeting_id = new.id;
  else
    insert into public.calendar_events (kind, title, description, starts_at, ends_at, lead_id, meeting_id, done, created_by)
    values ('reuniao', new.title, coalesce(who, ''), new.starts_at, new.starts_at + make_interval(mins => new.duration_min), new.lead_id, new.id, new.status = 'realizada', new.created_by)
    on conflict (meeting_id) do update set title = excluded.title, description = excluded.description, starts_at = excluded.starts_at,
      ends_at = excluded.ends_at, lead_id = excluded.lead_id, done = excluded.done, updated_at = now();
  end if;
  if new.follow_up_at is null then
    delete from public.calendar_events where followup_meeting_id = new.id;
  else
    insert into public.calendar_events (kind, title, description, starts_at, lead_id, followup_meeting_id, created_by)
    values ('acompanhamento', 'Retorno: ' || coalesce(who, new.title), coalesce(nullif(new.next_step, ''), 'Retornar o contato'), new.follow_up_at, new.lead_id, new.id, coalesce(new.next_owner, new.created_by))
    on conflict (followup_meeting_id) do update set title = excluded.title, description = excluded.description, starts_at = excluded.starts_at, lead_id = excluded.lead_id, updated_at = now();
  end if;
  return null;
end $$;
drop trigger if exists meeting_event on public.meetings;
create trigger meeting_event after insert or update on public.meetings for each row execute function public.trg_meeting_event();

create or replace function public.trg_entry_event() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.type <> 'pagar' or new.cancelled then
    delete from public.calendar_events where entry_id = new.id;
    return null;
  end if;
  insert into public.calendar_events (kind, title, description, starts_at, all_day, amount_cents, lead_id, entry_id, done, created_by)
  values ('conta', new.description, new.category, public.sp_at(new.due_date), true, new.amount_cents - new.paid_cents, new.lead_id, new.id, new.status = 'pago', new.created_by)
  on conflict (entry_id) do update set title = excluded.title, description = excluded.description, starts_at = excluded.starts_at,
    amount_cents = excluded.amount_cents, done = excluded.done, updated_at = now();
  return null;
end $$;
drop trigger if exists entry_event on public.fin_entries;
create trigger entry_event after insert or update on public.fin_entries for each row execute function public.trg_entry_event();

-- remarcar pelo calendário atualiza a reunião / a conta (sem criar outro evento)
create or replace function public.trg_event_back() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if pg_trigger_depth() > 1 then return null; end if;
  if new.starts_at is distinct from old.starts_at or new.done is distinct from old.done then
    if new.meeting_id is not null then
      update public.meetings set starts_at = new.starts_at,
        status = case when new.done and status = 'agendada' then 'realizada' when not new.done and status = 'realizada' then 'agendada' else status end
      where id = new.meeting_id;
    elsif new.followup_meeting_id is not null then
      update public.meetings set follow_up_at = new.starts_at where id = new.followup_meeting_id;
    elsif new.entry_id is not null then
      update public.fin_entries set due_date = (new.starts_at at time zone 'America/Sao_Paulo')::date where id = new.entry_id;
    end if;
  end if;
  return null;
end $$;
drop trigger if exists event_back on public.calendar_events;
create trigger event_back after update on public.calendar_events for each row execute function public.trg_event_back();

-- ---------------------------------------------------------------------
-- 4. SIMULAÇÕES DE CRM (versionadas por lead) E APRESENTAÇÕES
--    internal = custos, horas, margem (fica só na preparação)
--    offer    = o que pode ir para o cliente
-- ---------------------------------------------------------------------
create table if not exists public.crm_simulations (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads(id) on delete cascade,
  version integer not null default 1,
  kind text not null check (kind in ('site','site_crm','crm','custom')),
  name text not null default 'Simulação',
  inputs jsonb not null default '{}'::jsonb,
  internal jsonb not null default '{}'::jsonb,
  offer jsonb not null default '{}'::jsonb,
  upfront_cents bigint not null default 0,
  monthly_cents bigint not null default 0,
  months integer not null default 0,
  total_cents bigint not null default 0,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index if not exists crm_sim_versao on public.crm_simulations (lead_id, version) where lead_id is not null;
alter table public.crm_simulations enable row level security;
drop policy if exists "simulacoes crm admins" on public.crm_simulations;
create policy "simulacoes crm admins" on public.crm_simulations for all to authenticated using (public.is_admin()) with check (public.is_admin());
create or replace function public.trg_sim_version() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.lead_id is not null then
    select coalesce(max(version), 0) + 1 into new.version from public.crm_simulations where lead_id = new.lead_id;
  end if;
  return new;
end $$;
drop trigger if exists sim_version on public.crm_simulations;
create trigger sim_version before insert on public.crm_simulations for each row execute function public.trg_sim_version();
do $$ begin
  alter table public.meetings add constraint meetings_sim_fk foreign key (simulation_id) references public.crm_simulations(id) on delete set null;
exception when duplicate_object then null; end $$;

create table if not exists public.presentations (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete cascade,
  version integer not null default 1,
  title text not null default 'Apresentação',
  content jsonb not null,
  prices jsonb not null default '[]'::jsonb,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (meeting_id, version)
);
alter table public.presentations enable row level security;
drop policy if exists "apresentacoes admins" on public.presentations;
create policy "apresentacoes admins" on public.presentations for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- versão automática e bloqueio de dados internos no conteúdo do cliente
create or replace function public.trg_presentation_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.content::text || new.prices::text) ~* '"(custo|custos|margem|cost|costs|margin|internal|interno|notas_internas|horas_internas|valor_hora|markup)"\s*:' then
    raise exception 'A apresentação não pode conter custos, margem ou notas internas.';
  end if;
  if tg_op = 'INSERT' then
    select coalesce(max(version), 0) + 1 into new.version from public.presentations where meeting_id = new.meeting_id;
    select lead_id into new.lead_id from public.meetings where id = new.meeting_id;
  end if;
  return new;
end $$;
drop trigger if exists presentation_guard on public.presentations;
create trigger presentation_guard before insert or update on public.presentations for each row execute function public.trg_presentation_guard();

-- o que a tela de apresentação recebe: só campos para o cliente (lista fechada)
create or replace function public.apresentacao_publica(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare p public.presentations; emp jsonb; cli text; secs jsonb;
begin
  if not public.is_admin() then raise exception 'Sem permissão para abrir esta apresentação.'; end if;
  select * into p from public.presentations where id = p_id;
  if p.id is null then raise exception 'Apresentação não encontrada.'; end if;
  select data into emp from public.app_settings where key = 'empresa';
  select empresa into cli from public.leads where id = p.lead_id;
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id', s->'id', 'tipo', s->'tipo', 'titulo', s->'titulo', 'subtitulo', s->'subtitulo', 'texto', s->'texto',
      'itens', s->'itens', 'demo', s->'demo', 'passos', s->'passos', 'etapas', s->'etapas',
      'opcoes', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('nome', o->'nome', 'resumo', o->'resumo', 'itens', o->'itens',
                  'entrada', o->'entrada', 'mensal', o->'mensal', 'meses', o->'meses', 'total', o->'total', 'condicao', o->'condicao', 'destaque', o->'destaque')))
                 from jsonb_array_elements(coalesce(s->'opcoes', '[]'::jsonb)) o),
      'prototipo', s->'prototipo'
    )) order by (s->>'ordem')::int nulls last), '[]'::jsonb)
  into secs
  from jsonb_array_elements(coalesce(p.content->'secoes', '[]'::jsonb)) s
  where coalesce((s->>'visivel')::boolean, true);
  return jsonb_build_object('id', p.id, 'versao', p.version, 'titulo', p.title, 'cliente', cli,
    'empresa', jsonb_build_object('nome', coalesce(emp->>'nome', '<Code> Labs'), 'site', emp->>'site', 'whatsapp', emp->>'whatsapp', 'instagram', emp->>'instagram'),
    'secoes', secs);
end $$;
revoke all on function public.apresentacao_publica(uuid) from public, anon;
grant execute on function public.apresentacao_publica(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 5. CONVERSAS (Instagram, WhatsApp, site) E CAIXA DE ENTRADA
-- ---------------------------------------------------------------------
create table if not exists public.channel_identities (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel in ('instagram','whatsapp','site','email')),
  external_id text not null,
  lead_id uuid references public.leads(id) on delete set null,
  display_name text not null default '',
  username text not null default '',
  created_at timestamptz not null default now(),
  unique (channel, external_id)
);
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads(id) on delete cascade,
  identity_id uuid references public.channel_identities(id) on delete set null,
  channel text not null check (channel in ('instagram','whatsapp','site','email','manual')),
  direction text not null check (direction in ('in','out')),
  sender_name text not null default '',
  body text not null default '',
  external_id text,
  client_key uuid unique,
  status text not null default 'recebida' check (status in ('recebida','pendente','enviando','enviada','entregue','lida','falhou')),
  error text not null default '',
  attempts integer not null default 0,
  sent_by uuid default auth.uid(),
  provider_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (channel, external_id)
);
create index if not exists messages_lead on public.messages (lead_id, created_at);
alter table public.channel_identities enable row level security;
alter table public.messages enable row level security;
drop policy if exists "identidades admins" on public.channel_identities;
create policy "identidades admins" on public.channel_identities for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "mensagens ver" on public.messages;
create policy "mensagens ver" on public.messages for select to authenticated using (public.is_admin());
drop policy if exists "mensagens escrever" on public.messages;
create policy "mensagens escrever" on public.messages for insert to authenticated with check (public.is_admin() and ((direction = 'out' and status = 'pendente' and channel <> 'manual') or (channel = 'manual' and status in ('enviada','recebida'))));
-- a equipe não altera mensagens; quem muda o status é a função de envio (service role)
drop policy if exists "mensagens editar" on public.messages;

create or replace function public.relink_identity(p_identity uuid, p_lead uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Sem permissão.'; end if;
  update public.channel_identities set lead_id = p_lead where id = p_identity;
  update public.messages set lead_id = p_lead where identity_id = p_identity;
end $$;
revoke all on function public.relink_identity(uuid, uuid) from public, anon;
grant execute on function public.relink_identity(uuid, uuid) to authenticated;

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('novo_lead','cliente_retornou','nova_mensagem','reuniao_amanha','acompanhamento_hoje','despesa_vence_hoje','falha_envio')),
  title text not null, body text not null default '',
  area text not null check (area in ('leads','inbox','calendario','financeiro','reunioes')),
  link_type text check (link_type in ('lead','conversa','evento','despesa','reuniao')),
  link_id uuid,
  recipient uuid references public.profiles(id) on delete cascade,
  dedupe_key text unique,
  created_at timestamptz not null default now()
);
create index if not exists notifications_data on public.notifications (created_at desc);
create table if not exists public.notification_reads (
  notification_id uuid not null references public.notifications(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  read_at timestamptz not null default now(),
  primary key (notification_id, user_id)
);
alter table public.notifications enable row level security;
alter table public.notification_reads enable row level security;
drop policy if exists "avisos ver" on public.notifications;
create policy "avisos ver" on public.notifications for select to authenticated using (public.is_admin() and (recipient is null or recipient = auth.uid()));
drop policy if exists "lidos proprios" on public.notification_reads;
create policy "lidos proprios" on public.notification_reads for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.notify(p_kind text, p_title text, p_body text, p_area text, p_link_type text, p_link uuid, p_key text, p_recipient uuid default null)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications (kind, title, body, area, link_type, link_id, dedupe_key, recipient)
  values (p_kind, p_title, coalesce(p_body,''), p_area, p_link_type, p_link, p_key, p_recipient)
  on conflict (dedupe_key) do nothing
$$;
revoke all on function public.notify(text,text,text,text,text,uuid,text,uuid) from public, anon, authenticated;

create or replace function public.trg_lead_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.notify('novo_lead', 'Novo lead', coalesce(new.empresa,'Sem nome') || coalesce(' · ' || nullif(new.interesse,''), ''), 'leads', 'lead', new.id, 'lead:' || new.id);
  return null;
end $$;
drop trigger if exists lead_notify on public.leads;
create trigger lead_notify after insert on public.leads for each row execute function public.trg_lead_notify();

create or replace function public.trg_message_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text; antes boolean;
begin
  if new.direction <> 'in' or new.lead_id is null or new.channel = 'manual' then return null; end if;
  select empresa into who from public.leads where id = new.lead_id;
  select exists (select 1 from public.messages m where m.lead_id = new.lead_id and m.id <> new.id and m.created_at < new.created_at) into antes;
  perform public.notify(case when antes then 'cliente_retornou' else 'nova_mensagem' end,
    case when antes then 'O cliente retornou' else 'Nova mensagem' end,
    coalesce(who, new.sender_name) || ': ' || left(new.body, 120), 'inbox', 'conversa', new.lead_id, 'msg:' || new.id);
  update public.leads set updated_at = now() where id = new.lead_id;
  return null;
end $$;
drop trigger if exists message_notify on public.messages;
create trigger message_notify after insert on public.messages for each row execute function public.trg_message_notify();

-- avisos do dia (reunião amanhã, retorno hoje, conta vencendo). Rodar de novo não duplica.
create or replace function public.generate_daily_alerts() returns integer
language plpgsql security definer set search_path = public as $$
declare hoje date := public.sp_today(); n integer := 0; r record;
begin
  if not public.is_admin() then return 0; end if;
  for r in select m.id, m.title, m.starts_at, l.empresa from public.meetings m left join public.leads l on l.id = m.lead_id
           where m.status = 'agendada' and (m.starts_at at time zone 'America/Sao_Paulo')::date = hoje + 1 loop
    perform public.notify('reuniao_amanha', 'Reunião amanhã', coalesce(r.empresa || ' · ', '') || r.title || ' às ' || to_char(r.starts_at at time zone 'America/Sao_Paulo', 'HH24:MI'), 'reunioes', 'reuniao', r.id, 'reuniao_amanha:' || r.id || ':' || hoje);
    n := n + 1;
  end loop;
  for r in select e.id, e.title, e.lead_id from public.calendar_events e
           where e.kind = 'acompanhamento' and not e.done and (e.starts_at at time zone 'America/Sao_Paulo')::date = hoje loop
    perform public.notify('acompanhamento_hoje', 'Retorno para hoje', r.title, 'calendario', 'evento', r.id, 'retorno_hoje:' || r.id || ':' || hoje);
    n := n + 1;
  end loop;
  for r in select f.id, f.description, f.amount_cents - f.paid_cents as falta from public.fin_entries f
           where f.type = 'pagar' and f.status in ('aberto','parcial') and f.due_date = hoje loop
    perform public.notify('despesa_vence_hoje', 'Despesa vence hoje', r.description || ' · R$ ' || to_char(r.falta / 100.0, 'FM999G999G990D00'), 'financeiro', 'despesa', r.id, 'vence_hoje:' || r.id || ':' || hoje);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.generate_daily_alerts() from public, anon;
grant execute on function public.generate_daily_alerts() to authenticated;

-- ---------------------------------------------------------------------
-- 6. CATÁLOGO DE VEÍCULOS DOS CLIENTES (painel próprio, sem precisar do CRM)
--    client_orgs.catalog_active = site/catálogo contratado (hospedagem)
--    client_orgs.crm_active     = assinatura do CRM de vendas (independente)
-- ---------------------------------------------------------------------
create table if not exists public.client_orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 200),
  slug text not null unique check (slug ~ '^[a-z0-9]([a-z0-9-]{0,58}[a-z0-9])?$'),
  lead_id uuid references public.leads(id) on delete set null,
  whatsapp text not null default '',
  catalog_active boolean not null default true,
  hosting_until date,
  crm_plan text check (crm_plan in ('basico','profissional','completo')),
  crm_active boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.client_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  org_id uuid not null references public.client_orgs(id) on delete cascade,
  name text not null default '',
  created_at timestamptz not null default now()
);
create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.client_orgs(id) on delete cascade,
  marca text not null default '', modelo text not null check (length(modelo) between 1 and 120), versao text not null default '',
  ano_fab integer, ano_mod integer, km integer check (km is null or km >= 0),
  cambio text not null default '', combustivel text not null default '', cor text not null default '',
  preco_cents bigint check (preco_cents is null or preco_cents >= 0),
  descricao text not null default '',
  fotos text[] not null default '{}',
  status text not null default 'disponivel' check (status in ('disponivel','oculto','vendido')),
  destaque boolean not null default false,
  sold_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists vehicles_org on public.vehicles (org_id, status);
create table if not exists public.vehicle_inquiries (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.client_orgs(id) on delete cascade,
  vehicle_id uuid references public.vehicles(id) on delete set null,
  nome text not null check (length(nome) between 1 and 120),
  whatsapp text not null default '' check (length(whatsapp) <= 30),
  mensagem text not null default '' check (length(mensagem) <= 1000),
  responsavel text not null default '',
  etapa text not null default 'novo' check (etapa in ('novo','em_atendimento','retorno','vendido','perdido')),
  retorno_em timestamptz,
  created_at timestamptz not null default now()
);
alter table public.client_orgs enable row level security;
alter table public.client_members enable row level security;
alter table public.vehicles enable row level security;
alter table public.vehicle_inquiries enable row level security;

-- org do usuário logado, só se o catálogo dele estiver ativo
create or replace function public.my_org() returns uuid
language sql stable security definer set search_path = public as $$
  select m.org_id from public.client_members m join public.client_orgs o on o.id = m.org_id
  where m.user_id = auth.uid() and o.catalog_active and (o.hosting_until is null or o.hosting_until >= public.sp_today())
$$;
create or replace function public.my_org_has_crm() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select o.crm_active from public.client_members m join public.client_orgs o on o.id = m.org_id where m.user_id = auth.uid()), false)
$$;

drop policy if exists "orgs ver" on public.client_orgs;
create policy "orgs ver" on public.client_orgs for select to authenticated
  using (public.is_admin() or id = (select org_id from public.client_members where user_id = auth.uid()));
drop policy if exists "orgs admin geral" on public.client_orgs;
create policy "orgs admin geral" on public.client_orgs for insert to authenticated with check (public.is_owner());
drop policy if exists "orgs admin geral edita" on public.client_orgs;
create policy "orgs admin geral edita" on public.client_orgs for update to authenticated using (public.is_owner()) with check (public.is_owner());
drop policy if exists "orgs admin geral apaga" on public.client_orgs;
create policy "orgs admin geral apaga" on public.client_orgs for delete to authenticated using (public.is_owner());
drop policy if exists "membros ver" on public.client_members;
create policy "membros ver" on public.client_members for select to authenticated using (public.is_admin() or user_id = auth.uid());

drop policy if exists "veiculos" on public.vehicles;
create policy "veiculos" on public.vehicles for all to authenticated
  using (public.is_admin() or org_id = public.my_org()) with check (public.is_admin() or org_id = public.my_org());
drop policy if exists "contatos de veiculo" on public.vehicle_inquiries;
create policy "contatos de veiculo" on public.vehicle_inquiries for select to authenticated
  using (public.is_admin() or (org_id = public.my_org() and public.my_org_has_crm()));
drop policy if exists "contatos de veiculo editar" on public.vehicle_inquiries;
create policy "contatos de veiculo editar" on public.vehicle_inquiries for update to authenticated
  using (public.is_admin() or (org_id = public.my_org() and public.my_org_has_crm()));

create or replace function public.trg_vehicle() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if new.status = 'vendido' and (tg_op = 'INSERT' or old.status <> 'vendido') then new.sold_at := now(); end if;
  if new.status <> 'vendido' then new.sold_at := null; end if;
  return new;
end $$;
drop trigger if exists vehicle_upd on public.vehicles;
create trigger vehicle_upd before insert or update on public.vehicles for each row execute function public.trg_vehicle();

-- o site da loja lê por aqui (chave anon): só veículos disponíveis de catálogo ativo
create or replace function public.catalogo_publico(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_build_object(
    'loja', jsonb_build_object('nome', o.name, 'whatsapp', o.whatsapp),
    'veiculos', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'marca', v.marca, 'modelo', v.modelo, 'versao', v.versao,
        'ano_fab', v.ano_fab, 'ano_mod', v.ano_mod, 'km', v.km, 'cambio', v.cambio, 'combustivel', v.combustivel, 'cor', v.cor,
        'preco_cents', v.preco_cents, 'descricao', v.descricao, 'fotos', v.fotos, 'destaque', v.destaque) order by v.destaque desc, v.updated_at desc)
      from public.vehicles v where v.org_id = o.id and v.status = 'disponivel'), '[]'::jsonb)), '{}'::jsonb)
  from public.client_orgs o
  where o.slug = p_slug and o.catalog_active and (o.hosting_until is null or o.hosting_until >= public.sp_today())
$$;
grant execute on function public.catalogo_publico(text) to anon, authenticated;

-- pedido de contato pelo site da loja (sempre guardado; a loja só vê no CRM se tiver o CRM ativo)
create or replace function public.catalogo_contato(p_slug text, p_vehicle uuid, p_nome text, p_whatsapp text, p_mensagem text) returns boolean
language plpgsql security definer set search_path = public as $$
declare o public.client_orgs;
begin
  select * into o from public.client_orgs where slug = p_slug and catalog_active;
  if o.id is null then return false; end if;
  insert into public.vehicle_inquiries (org_id, vehicle_id, nome, whatsapp, mensagem)
  values (o.id, (select id from public.vehicles where id = p_vehicle and org_id = o.id), left(trim(p_nome), 120), left(coalesce(p_whatsapp,''), 30), left(coalesce(p_mensagem,''), 1000));
  return true;
end $$;
grant execute on function public.catalogo_contato(text, uuid, text, text, text) to anon, authenticated;

-- login do lojista: criado pelo admin geral; não vira perfil da equipe
create or replace function public.admin_create_client_user(p_email text, p_password text, p_name text, p_org uuid)
returns uuid language plpgsql security definer set search_path = public, auth, extensions as $$
declare new_id uuid := gen_random_uuid(); e text := lower(trim(p_email));
begin
  if not public.is_owner() then raise exception 'Apenas o admin geral pode criar acessos de clientes.'; end if;
  if length(coalesce(p_password,'')) < 8 then raise exception 'A senha precisa ter pelo menos 8 caracteres.'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'E-mail inválido.'; end if;
  if e like '%@codelabs.com' then raise exception 'E-mails @codelabs.com são da equipe. Use o e-mail da loja.'; end if;
  if not exists (select 1 from public.client_orgs where id = p_org) then raise exception 'Cliente não encontrado.'; end if;
  if exists (select 1 from auth.users where lower(email) = e) then raise exception 'Já existe um usuário com esse e-mail.'; end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', new_id, 'authenticated', 'authenticated', e, crypt(p_password, gen_salt('bf')), now(),
    jsonb_build_object('provider','email','providers',jsonb_build_array('email'),'crm_client',true),
    jsonb_build_object('name', trim(p_name)), now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), new_id, new_id::text, jsonb_build_object('sub', new_id::text, 'email', e, 'email_verified', true), 'email', now(), now(), now());
  insert into public.client_members (user_id, org_id, name) values (new_id, p_org, trim(p_name));
  return new_id;
end $$;
revoke all on function public.admin_create_client_user(text,text,text,uuid) from public, anon;
grant execute on function public.admin_create_client_user(text,text,text,uuid) to authenticated;

-- cadastro de lojista não vira perfil da equipe
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r text := coalesce(new.raw_app_meta_data->>'crm_role', '');
  h boolean := coalesce((new.raw_app_meta_data->>'crm_hidden')::boolean, false);
  a boolean := true;
begin
  if coalesce((new.raw_app_meta_data->>'crm_client')::boolean, false) then return new; end if;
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

-- fotos dos veículos: leitura pública, cada loja escreve só na própria pasta (<org_id>/...)
do $$ begin
  insert into storage.buckets (id, name, public) values ('veiculos', 'veiculos', true) on conflict (id) do update set public = true;
exception when undefined_table then null; end $$;
do $$ begin
  drop policy if exists "veiculos fotos envia" on storage.objects;
  create policy "veiculos fotos envia" on storage.objects for insert to authenticated
    with check (bucket_id = 'veiculos' and (public.is_admin() or (storage.foldername(name))[1] = public.my_org()::text));
  drop policy if exists "veiculos fotos troca" on storage.objects;
  create policy "veiculos fotos troca" on storage.objects for update to authenticated
    using (bucket_id = 'veiculos' and (public.is_admin() or (storage.foldername(name))[1] = public.my_org()::text));
  drop policy if exists "veiculos fotos apaga" on storage.objects;
  create policy "veiculos fotos apaga" on storage.objects for delete to authenticated
    using (bucket_id = 'veiculos' and (public.is_admin() or (storage.foldername(name))[1] = public.my_org()::text));
exception when undefined_table or undefined_function or invalid_schema_name then null; end $$;

-- ---------------------------------------------------------------------
-- 7. TEMPO REAL
-- ---------------------------------------------------------------------
do $$ begin alter publication supabase_realtime add table public.meetings; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.calendar_events; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.notifications; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.messages; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.fin_entries; exception when others then null; end $$;
