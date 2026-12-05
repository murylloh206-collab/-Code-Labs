-- =====================================================================
-- CRM Code Labs · v5 · Leads para o dia a dia de vendas
-- Rodar DEPOIS do supabase-v4-whatsapp.sql. Pode rodar de novo sem problema.
--   · cada conversa vira lead UMA vez (trava por contato e por número, com ou sem o 9)
--   · "Remover dos leads" guarda contato e histórico e não volta sozinho
--   · nome e foto vêm do contato do WhatsApp; o nome salvo pela equipe tem prioridade
--   · "Aguardando nossa resposta": calculado pelas mensagens, não pela leitura
--   · mensagens automáticas (saudação/ausência) não contam como resposta
-- Publique também as funções whatsapp-webhook, whatsapp-sync e whatsapp-send desta versão.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. mesmo número com ou sem o 9: DDD + últimos 8 dígitos (igual ao phoneKey do servidor)
-- ---------------------------------------------------------------------
create or replace function public.phone_key(p text) returns text
language sql immutable as $$
  select case when d ~ '^55' and length(d) >= 12 then substr(d, 3, 2) || right(d, 8) else d end
  from (select case when length(x) in (10, 11) then '55' || x else x end as d
        from (select regexp_replace(split_part(coalesce(p, ''), '@', 1), '\D', '', 'g') as x) a) b
$$;

-- telefone para mostrar: (19) 99595-2224
create or replace function public.fone_br(p text) returns text
language sql immutable as $$
  select case when length(d) = 11 then '(' || substr(d, 1, 2) || ') ' || substr(d, 3, 5) || '-' || substr(d, 8)
              when length(d) = 10 then '(' || substr(d, 1, 2) || ') ' || substr(d, 3, 4) || '-' || substr(d, 7)
              else nullif(d, '') end
  from (select regexp_replace(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '^55(?=[0-9]{10,11}$)', '') as d) x
$$;

-- ---------------------------------------------------------------------
-- 2. LEADS: remover sem apagar
-- ---------------------------------------------------------------------
alter table public.leads add column if not exists removed_at timestamptz;
alter table public.leads add column if not exists removed_by uuid references public.profiles(id) on delete set null;
create index if not exists leads_phone_key on public.leads (public.phone_key(whatsapp)) where whatsapp is not null;

-- leads criados pelo WhatsApp guardavam "WhatsApp 1999..." ou o nome do perfil como se fosse a loja.
-- A loja fica vazia até a equipe preencher; o nome do WhatsApp passa a vir do contato.
update public.leads set empresa = null
where origem = 'whatsapp' and empresa is not null and (empresa ~ '^WhatsApp [0-9]+$' or empresa = contato);

-- ---------------------------------------------------------------------
-- 3. CONTATOS: foto, aguardando resposta e temperatura nova
-- ---------------------------------------------------------------------
alter table public.channel_identities add column if not exists picture_at timestamptz;
alter table public.channel_identities add column if not exists awaiting text not null default '';
alter table public.channel_identities add column if not exists awaiting_since timestamptz;
alter table public.channel_identities add column if not exists awaiting_preview text not null default '';
alter table public.channel_identities add column if not exists last_reply_at timestamptz;
alter table public.channel_identities add column if not exists resolved_at timestamptz;
alter table public.channel_identities add column if not exists resolved_as text not null default '';
do $$ begin
  alter table public.channel_identities add constraint ci_awaiting check (awaiting in ('', 'nos', 'cliente'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.channel_identities add constraint ci_resolved_as check (resolved_as in ('', 'resolvido', 'cliente'));
exception when duplicate_object then null; end $$;
create index if not exists ci_aguardando on public.channel_identities (awaiting_since) where awaiting = 'nos';

-- temperatura: Quente / Morno / Frio / Sem dados suficientes (os valores antigos continuam aceitos)
alter table public.channel_identities drop constraint if exists ci_interest;
update public.channel_identities set interest = case interest when 'alto' then 'quente' when 'medio' then 'morno' else 'frio' end
where interest in ('alto', 'medio', 'baixo', 'recusou');
alter table public.channel_identities add constraint ci_interest
  check (interest in ('', 'quente', 'morno', 'frio', 'sem_dados', 'alto', 'medio', 'baixo', 'recusou'));

-- mensagem automática do WhatsApp Business (saudação, ausência, "recebemos sua mensagem")
alter table public.messages add column if not exists is_auto boolean not null default false;

-- ---------------------------------------------------------------------
-- 4. AGUARDANDO NOSSA RESPOSTA
--    'nos'     = o cliente escreveu algo que pede resposta depois da nossa última resposta de verdade
--    'cliente' = respondemos (ou marcamos assim); a vez é do cliente
--    ''        = nada pendente (ou marcado como resolvido)
--    Ler a conversa e mensagem automática NÃO mudam o estado. Envio que falhou também não.
-- ---------------------------------------------------------------------
create or replace function public.msg_needs_reply(p text) returns boolean
language sql immutable as $$
  select length(t) > 0 and t !~ '^((ok|okay|blz|beleza|obrigad[oa]|muito|obg|brigad[oa]|valeu|vlw|show|top|certo|ta bom|ta|tudo bem|tudo certo|perfeito|otimo|combinado|de nada|disponha|ate mais|abracos?|tchau|entao|joia|kk+|rs+|ha(ha)+|\(figurinha\))\s*)+$'
  from (select trim(regexp_replace(translate(lower(coalesce(p, '')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc'), '[^a-z0-9() ]+', ' ', 'g')) as t) x
$$;

create or replace function public.conv_recompute(p_identity uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  ci public.channel_identities;
  resp timestamptz; base timestamptz; primeira timestamptz; previa text; estado text;
begin
  select * into ci from public.channel_identities where id = p_identity;
  if ci.id is null then return; end if;
  -- última resposta de verdade da equipe: saiu (enviada/entregue/lida) e não é automática
  select max(created_at) into resp from public.messages
   where identity_id = p_identity and direction = 'out' and channel <> 'manual' and not is_auto and status in ('enviada', 'entregue', 'lida');
  base := greatest(coalesce(resp, '-infinity'::timestamptz), coalesce(ci.resolved_at, '-infinity'::timestamptz));
  -- mensagens do cliente que pedem resposta depois disso (conversas paradas há mais de 30 dias não entram)
  select min(created_at) into primeira from public.messages
   where identity_id = p_identity and direction = 'in' and channel <> 'manual' and created_at > base
     and created_at > now() - interval '30 days' and public.msg_needs_reply(body);
  if primeira is not null then
    select body into previa from public.messages
     where identity_id = p_identity and direction = 'in' and channel <> 'manual' and created_at > base and public.msg_needs_reply(body)
     order by created_at desc limit 1;
    estado := 'nos';
  elsif ci.resolved_at is not null and (resp is null or ci.resolved_at >= resp) then
    estado := case when ci.resolved_as = 'cliente' then 'cliente' else '' end;
  elsif resp is not null then
    estado := 'cliente';
  else
    estado := '';
  end if;
  update public.channel_identities set
    awaiting = estado,
    awaiting_since = case when estado = 'nos' then primeira end,
    awaiting_preview = case when estado = 'nos' then left(coalesce(previa, ''), 160) else '' end,
    last_reply_at = resp
  where id = p_identity
    and (awaiting is distinct from estado or awaiting_since is distinct from (case when estado = 'nos' then primeira end)
         or awaiting_preview is distinct from (case when estado = 'nos' then left(coalesce(previa, ''), 160) else '' end)
         or last_reply_at is distinct from resp);
end $$;
revoke all on function public.conv_recompute(uuid) from public, anon, authenticated;

create or replace function public.trg_message_awaiting() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and old.identity_id is not null and old.identity_id is distinct from new.identity_id then
    perform public.conv_recompute(old.identity_id);
  end if;
  if new.identity_id is null or new.channel = 'manual' then return null; end if;
  if tg_op = 'UPDATE' and new.status is not distinct from old.status and new.is_auto = old.is_auto
     and new.identity_id is not distinct from old.identity_id and new.created_at = old.created_at then return null; end if;
  perform public.conv_recompute(new.identity_id);
  return null;
end $$;
drop trigger if exists message_awaiting on public.messages;
create trigger message_awaiting after insert or update of status, is_auto, identity_id, created_at on public.messages
  for each row execute function public.trg_message_awaiting();

-- "Marcar como resolvido" e "Aguardando cliente" (a próxima mensagem que pede resposta reabre sozinha)
create or replace function public.conv_set_state(p_identity uuid, p_state text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Sem permissão.'; end if;
  if p_state not in ('resolvido', 'cliente') then raise exception 'Estado inválido.'; end if;
  update public.channel_identities set resolved_at = now(), resolved_as = p_state, updated_at = now() where id = p_identity;
  if not found then raise exception 'Conversa não encontrada.'; end if;
  perform public.conv_recompute(p_identity);
end $$;
revoke all on function public.conv_set_state(uuid, text) from public, anon;
grant execute on function public.conv_set_state(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 5. CONVERSA → LEAD (uma vez só)
--    p_modo 'ligar'  = só liga a um lead que já existe (mesmo número)
--           'auto'   = liga ou cria; um lead removido continua removido
--           'manual' = "Marcar como lead": liga, cria ou traz de volta um lead removido
--    O lead novo entra em "Novo". Lead que já existe mantém etapa e anotações.
-- ---------------------------------------------------------------------
create or replace function public.lead_from_identity(p_identity uuid, p_modo text default 'auto') returns uuid
language plpgsql security definer set search_path = public as $$
declare
  ci public.channel_identities; lid uuid; removido timestamptz; resumo text; quem text; canal text;
begin
  if p_modo not in ('ligar', 'auto', 'manual') then raise exception 'Modo inválido.'; end if;
  select * into ci from public.channel_identities where id = p_identity for update;
  if ci.id is null then return null; end if;
  -- o mesmo número (com ou sem o 9) não pode virar dois leads ao mesmo tempo
  if ci.channel = 'whatsapp' then perform pg_advisory_xact_lock(hashtext('lead-fone:' || public.phone_key(ci.external_id))); end if;
  lid := ci.lead_id;
  if lid is null and ci.channel = 'whatsapp' then
    select l.id into lid from public.leads l
     where l.whatsapp is not null and public.phone_key(l.whatsapp) = public.phone_key(ci.external_id)
     order by (l.removed_at is null) desc, l.created_at asc limit 1;
  end if;
  quem := (select name from public.profiles where id = auth.uid());
  canal := case ci.channel when 'whatsapp' then 'WhatsApp' when 'instagram' then 'Instagram' else ci.channel end;
  if lid is null then
    if p_modo = 'ligar' then return null; end if;
    select left(string_agg(body, ' · ' order by created_at), 500) into resumo
      from (select body, created_at from public.messages where identity_id = p_identity and direction = 'in' and not is_auto order by created_at desc limit 5) x;
    insert into public.leads (empresa, contato, whatsapp, origem, interesse, resumo, dados, crm)
    values (null, null, case when ci.channel = 'whatsapp' then substr(ci.external_id, 3) end, ci.channel, '', coalesce(resumo, ''),
      jsonb_build_object('nome_whatsapp', ci.display_name),
      jsonb_build_object('estagio', 'novo', 'lido', false, 'notas', jsonb_build_array(jsonb_build_object(
        'id', gen_random_uuid()::text, 'at', now(), 'kind', 'sistema',
        'text', case when p_modo = 'manual' then 'Marcado como lead na conversa do ' || canal || coalesce(' (' || quem || ')', '')
                     else 'Lead chegou pelo ' || canal || '.' end))))
    returning id into lid;
  else
    select removed_at into removido from public.leads where id = lid;
    if removido is not null and p_modo = 'manual' then
      update public.leads set removed_at = null, removed_by = null, updated_at = now(),
        crm = jsonb_set(coalesce(crm, '{}'::jsonb), '{notas}', coalesce(crm->'notas', '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
          'id', gen_random_uuid()::text, 'at', now(), 'kind', 'sistema', 'text', 'Voltou para os leads' || coalesce(' (' || quem || ')', ''))))
      where id = lid;
    end if;
  end if;
  if ci.lead_id is distinct from lid then update public.channel_identities set lead_id = lid, updated_at = now() where id = p_identity; end if;
  -- o histórico inteiro vai junto (mensagens que chegaram antes de existir o lead)
  update public.messages set lead_id = lid where identity_id = p_identity and lead_id is null;
  return lid;
end $$;
revoke all on function public.lead_from_identity(uuid, text) from public, anon, authenticated;
grant execute on function public.lead_from_identity(uuid, text) to service_role;

-- botão "Marcar como lead" (conversa do WhatsApp/Instagram)
create or replace function public.wa_to_lead(p_identity uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare lid uuid;
begin
  if not public.is_admin() then raise exception 'Sem permissão.'; end if;
  lid := public.lead_from_identity(p_identity, 'manual');
  if lid is null then raise exception 'Contato não encontrado.'; end if;
  return lid;
end $$;
revoke all on function public.wa_to_lead(uuid) from public, anon;
grant execute on function public.wa_to_lead(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 6. AVISOS com o nome certo (e lead removido avisa como contato)
-- ---------------------------------------------------------------------
create or replace function public.trg_lead_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.removed_at is not null then return null; end if;
  perform public.notify('novo_lead', 'Novo lead',
    coalesce(nullif(new.empresa, ''), nullif(new.contato, ''), nullif(new.dados->>'nome_whatsapp', ''), public.fone_br(new.whatsapp), 'Sem nome')
      || coalesce(' · ' || nullif(new.interesse, ''), ''), 'leads', 'lead', new.id, 'lead:' || new.id);
  return null;
end $$;

create or replace function public.trg_message_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text; antes boolean; removido timestamptz; contato_nome text;
begin
  if new.direction <> 'in' or new.channel = 'manual' or new.created_at < now() - interval '10 minutes' then return null; end if;
  if new.identity_id is not null then
    select coalesce(nullif(display_name, ''), public.fone_br(external_id)) into contato_nome from public.channel_identities where id = new.identity_id;
  end if;
  if new.lead_id is not null then
    select coalesce(nullif(empresa, ''), nullif(contato, '')), removed_at into who, removido from public.leads where id = new.lead_id;
  end if;
  if new.lead_id is null or removido is not null then
    if new.identity_id is null then return null; end if;
    perform public.notify('nova_mensagem', 'Nova mensagem no WhatsApp', coalesce(contato_nome, nullif(new.sender_name, ''), 'Contato') || ': ' || left(new.body, 120), 'inbox', 'contato', new.identity_id, 'msg:' || new.id);
    return null;
  end if;
  select exists (select 1 from public.messages m where m.lead_id = new.lead_id and m.id <> new.id and m.created_at < new.created_at) into antes;
  perform public.notify(case when antes then 'cliente_retornou' else 'nova_mensagem' end,
    case when antes then coalesce(who, contato_nome, 'O cliente') || ' respondeu' else 'Nova mensagem' end,
    case when antes then left(new.body, 140) else coalesce(who, contato_nome, nullif(new.sender_name, ''), 'Cliente') || ': ' || left(new.body, 120) end,
    'inbox', 'conversa', new.lead_id, 'msg:' || new.id);
  update public.leads set updated_at = now() where id = new.lead_id;
  return null;
end $$;

-- ---------------------------------------------------------------------
-- 7. estado inicial das conversas que já existem
-- ---------------------------------------------------------------------
do $$ declare r record; begin
  for r in select id from public.channel_identities where channel in ('whatsapp', 'instagram') and last_message_at > now() - interval '30 days' loop
    perform public.conv_recompute(r.id);
  end loop;
end $$;
