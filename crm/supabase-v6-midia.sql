-- =====================================================================
-- CRM Code Labs · v6 · fotos, áudios, vídeos e documentos (PDF etc.) no WhatsApp
-- Rodar DEPOIS do supabase-v4-whatsapp.sql e do supabase-v5-leads.sql. Pode rodar de novo sem problema.
--   · colunas de mídia em messages
--   · bucket privado "wa-media" (só quem é admin do CRM vê e envia arquivos)
-- =====================================================================

alter table public.messages add column if not exists media_type text not null default '';
alter table public.messages add column if not exists media_path text not null default '';
alter table public.messages add column if not exists media_mime text not null default '';
alter table public.messages add column if not exists media_name text not null default '';
alter table public.messages add column if not exists media_size bigint not null default 0;
alter table public.messages add column if not exists media_id text not null default '';      -- id do arquivo na Meta (vale 30 dias)
alter table public.messages add column if not exists media_error text not null default '';
do $$ begin
  alter table public.messages add constraint messages_media_type check (media_type in ('','image','audio','video','document','sticker'));
exception when duplicate_object then null; end $$;

-- bucket privado: os arquivos só abrem por link assinado e temporário
do $$ begin
  insert into storage.buckets (id, name, public, file_size_limit)
  values ('wa-media', 'wa-media', false, 52428800)
  on conflict (id) do update set public = false, file_size_limit = 52428800;
exception when undefined_table then null; end $$;

do $$ begin
  drop policy if exists "wa-media ver" on storage.objects;
  create policy "wa-media ver" on storage.objects for select to authenticated
    using (bucket_id = 'wa-media' and public.is_admin());
  drop policy if exists "wa-media envia" on storage.objects;
  create policy "wa-media envia" on storage.objects for insert to authenticated
    with check (bucket_id = 'wa-media' and public.is_admin() and (storage.foldername(name))[1] = 'out');
  drop policy if exists "wa-media apaga" on storage.objects;
  create policy "wa-media apaga" on storage.objects for delete to authenticated
    using (bucket_id = 'wa-media' and public.is_admin() and (storage.foldername(name))[1] = 'out');
exception when undefined_table or undefined_function or invalid_schema_name then null; end $$;

-- a equipe só cria mensagens de saída com mídia que ela mesma enviou (pasta out/)
drop policy if exists "mensagens escrever" on public.messages;
create policy "mensagens escrever" on public.messages for insert to authenticated with check (
  public.is_admin() and (
    (direction = 'out' and status = 'pendente' and channel <> 'manual' and (lead_id is not null or identity_id is not null))
    or (channel = 'manual' and status in ('enviada','recebida') and lead_id is not null))
  and (media_path = '' or media_path like 'out/%')
);
