-- =====================================================================
-- CRM Code Labs · v4 · WhatsApp da empresa no CRM
-- Rodar DEPOIS do supabase-v3.sql. Pode rodar de novo sem problema.
--   · todos os contatos e conversas do WhatsApp (channel_identities vira a "lista de contatos")
--   · classificação por tipo e interesse (feita pelas funções do servidor)
--   · contatos que não são lead também recebem e enviam mensagens
-- =====================================================================

alter table public.channel_identities add column if not exists picture_url text not null default '';
alter table public.channel_identities add column if not exists category text not null default '';
alter table public.channel_identities add column if not exists category_manual boolean not null default false;
alter table public.channel_identities add column if not exists interest text not null default '';
alter table public.channel_identities add column if not exists reason text not null default '';
alter table public.channel_identities add column if not exists classified_at timestamptz;
alter table public.channel_identities add column if not exists last_message_at timestamptz;
alter table public.channel_identities add column if not exists last_preview text not null default '';
alter table public.channel_identities add column if not exists last_direction text not null default '';
alter table public.channel_identities add column if not exists unread integer not null default 0;
alter table public.channel_identities add column if not exists archived boolean not null default false;
alter table public.channel_identities add column if not exists updated_at timestamptz not null default now();
do $$ begin
  alter table public.channel_identities add constraint ci_category check (category in ('','novo_cliente','orcamento','cliente','suporte','fornecedor','outros'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.channel_identities add constraint ci_interest check (interest in ('','alto','medio','baixo','recusou'));
exception when duplicate_object then null; end $$;
create index if not exists ci_lista on public.channel_identities (channel, archived, last_message_at desc nulls last);
create index if not exists messages_identity on public.messages (identity_id, created_at);

-- resumo da conversa no contato (última mensagem e não lidas). Mensagens antigas importadas não mexem nas não lidas.
create or replace function public.trg_message_identity() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.identity_id is null or new.channel = 'manual' then return null; end if;
  update public.channel_identities set
    last_message_at = greatest(coalesce(last_message_at, new.created_at), new.created_at),
    last_preview = case when last_message_at is null or new.created_at >= last_message_at then left(new.body, 140) else last_preview end,
    last_direction = case when last_message_at is null or new.created_at >= last_message_at then new.direction else last_direction end,
    unread = case when new.direction = 'in' and new.created_at > now() - interval '10 minutes' then unread + 1
                  when new.direction = 'out' and new.created_at > now() - interval '10 minutes' then 0 else unread end,
    archived = case when new.direction = 'in' and new.created_at > now() - interval '10 minutes' then false else archived end,
    updated_at = now()
  where id = new.identity_id;
  return null;
end $$;
drop trigger if exists message_identity on public.messages;
create trigger message_identity after insert on public.messages for each row execute function public.trg_message_identity();

-- avisos: só para mensagens novas (o histórico importado não gera aviso) e também para contatos que ainda não são lead
create or replace function public.trg_message_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text; antes boolean;
begin
  if new.direction <> 'in' or new.channel = 'manual' or new.created_at < now() - interval '10 minutes' then return null; end if;
  if new.lead_id is null then
    if new.identity_id is null then return null; end if;
    select coalesce(nullif(display_name, ''), external_id) into who from public.channel_identities where id = new.identity_id;
    perform public.notify('nova_mensagem', 'Nova mensagem no WhatsApp', coalesce(who, new.sender_name) || ': ' || left(new.body, 120), 'inbox', 'contato', new.identity_id, 'msg:' || new.id);
    return null;
  end if;
  select empresa into who from public.leads where id = new.lead_id;
  select exists (select 1 from public.messages m where m.lead_id = new.lead_id and m.id <> new.id and m.created_at < new.created_at) into antes;
  perform public.notify(case when antes then 'cliente_retornou' else 'nova_mensagem' end,
    case when antes then 'O cliente retornou' else 'Nova mensagem' end,
    coalesce(who, new.sender_name) || ': ' || left(new.body, 120), 'inbox', 'conversa', new.lead_id, 'msg:' || new.id);
  update public.leads set updated_at = now() where id = new.lead_id;
  return null;
end $$;
alter table public.notifications drop constraint if exists notifications_link_type_check;
alter table public.notifications add constraint notifications_link_type_check check (link_type in ('lead','conversa','evento','despesa','reuniao','contato'));

-- marcar conversa como lida
create or replace function public.wa_mark_read(p_identity uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Sem permissão.'; end if;
  update public.channel_identities set unread = 0 where id = p_identity;
end $$;
revoke all on function public.wa_mark_read(uuid) from public, anon;
grant execute on function public.wa_mark_read(uuid) to authenticated;

-- transformar um contato em lead (leva junto todas as mensagens). Se já for lead, devolve o lead.
create or replace function public.wa_to_lead(p_identity uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare ci public.channel_identities; lid uuid; resumo text;
begin
  if not public.is_admin() then raise exception 'Sem permissão.'; end if;
  select * into ci from public.channel_identities where id = p_identity for update;
  if ci.id is null then raise exception 'Contato não encontrado.'; end if;
  if ci.lead_id is not null then return ci.lead_id; end if;
  select left(string_agg(body, ' · ' order by created_at), 500) into resumo
    from (select body, created_at from public.messages where identity_id = p_identity and direction = 'in' order by created_at desc limit 5) x;
  insert into public.leads (empresa, contato, whatsapp, origem, interesse, resumo)
  values (coalesce(nullif(ci.display_name, ''), 'WhatsApp ' || substr(ci.external_id, 3)), ci.display_name,
          case when ci.channel = 'whatsapp' then substr(ci.external_id, 3) else null end, ci.channel, '', coalesce(resumo, ''))
  returning id into lid;
  update public.channel_identities set lead_id = lid, updated_at = now() where id = p_identity;
  update public.messages set lead_id = lid where identity_id = p_identity and lead_id is null;
  return lid;
end $$;
revoke all on function public.wa_to_lead(uuid) from public, anon;
grant execute on function public.wa_to_lead(uuid) to authenticated;

-- o relink também atualiza o resumo do contato
create or replace function public.relink_identity(p_identity uuid, p_lead uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Sem permissão.'; end if;
  update public.channel_identities set lead_id = p_lead, updated_at = now() where id = p_identity;
  update public.messages set lead_id = p_lead where identity_id = p_identity;
end $$;

-- mensagens: enviar para contato que ainda não é lead (precisa do contato)
drop policy if exists "mensagens escrever" on public.messages;
create policy "mensagens escrever" on public.messages for insert to authenticated with check (
  public.is_admin() and (
    (direction = 'out' and status = 'pendente' and channel <> 'manual' and (lead_id is not null or identity_id is not null))
    or (channel = 'manual' and status in ('enviada','recebida') and lead_id is not null)));

do $$ begin alter publication supabase_realtime add table public.channel_identities; exception when others then null; end $$;
