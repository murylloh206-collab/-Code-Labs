-- =====================================================================
--  <Code> Labs CRM · versões do aplicativo (atualização pelo próprio CRM)
--  Rode DEPOIS do supabase.sql (usa is_owner() e is_staff()).
--  Cole tudo no SQL Editor do Supabase e clique em RUN.
--  Pode rodar de novo sem medo: só cria o que falta e refaz as regras.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. BUCKET "releases" (arquivos .apk, .exe, latest.yml e .blockmap)
--
--    Leitura PÚBLICA, de propósito:
--    * os instaladores não têm segredo (a conexão do app usa só a chave anon,
--      e quem decide o que cada pessoa vê são as regras do banco);
--    * o atualizador do Windows (electron-updater, provider "generic") baixa
--      latest.yml, o .exe e o .blockmap por endereço fixo. URLs assinadas
--      expiram e mudam a cada pedido, o que quebra esse fluxo;
--    * o download do APK no tablet também fica mais simples e retomável.
--    Enviar, trocar e apagar arquivos: só o admin geral (políticas abaixo).
--
--    Tamanho máximo por arquivo: o bucket usa o limite global do projeto
--    (Storage -> Settings -> "Upload file size limit").
--    Plano Free: no máximo 50 MB. O APK (~10 MB) passa, mas o instalador
--    do Windows (~80 MB) NÃO. Veja "Limite de tamanho" no README.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('releases', 'releases', true, null)
on conflict (id) do update set public = true;

drop policy if exists "releases: equipe lista" on storage.objects;
create policy "releases: equipe lista" on storage.objects for select to authenticated
  using (bucket_id = 'releases' and public.is_staff());

drop policy if exists "releases: admin geral envia" on storage.objects;
create policy "releases: admin geral envia" on storage.objects for insert to authenticated
  with check (bucket_id = 'releases' and public.is_owner());

drop policy if exists "releases: admin geral troca" on storage.objects;
create policy "releases: admin geral troca" on storage.objects for update to authenticated
  using (bucket_id = 'releases' and public.is_owner())
  with check (bucket_id = 'releases' and public.is_owner());

drop policy if exists "releases: admin geral apaga" on storage.objects;
create policy "releases: admin geral apaga" on storage.objects for delete to authenticated
  using (bucket_id = 'releases' and public.is_owner());

-- ---------------------------------------------------------------------
-- 2. TABELA app_releases (uma linha por versão publicada, por plataforma)
-- ---------------------------------------------------------------------
create table if not exists public.app_releases (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (platform in ('android','windows')),
  version text not null check (version ~ '^[0-9]+\.[0-9]{1,2}\.[0-9]{1,2}$'),
  version_code integer not null check (version_code > 0),
  file_path text not null check (length(file_path) between 3 and 300),
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  notes text not null default '' check (length(notes) <= 4000),
  mandatory boolean not null default false,
  published_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (platform, version)
);
create index if not exists app_releases_platform_code on public.app_releases (platform, version_code desc);
alter table public.app_releases enable row level security;

drop policy if exists "versoes: equipe ve" on public.app_releases;
create policy "versoes: equipe ve" on public.app_releases for select to authenticated using (public.is_staff());
drop policy if exists "versoes: admin geral publica" on public.app_releases;
create policy "versoes: admin geral publica" on public.app_releases for insert to authenticated with check (public.is_owner());
drop policy if exists "versoes: admin geral edita" on public.app_releases;
create policy "versoes: admin geral edita" on public.app_releases for update to authenticated using (public.is_owner()) with check (public.is_owner());
drop policy if exists "versoes: admin geral apaga" on public.app_releases;
create policy "versoes: admin geral apaga" on public.app_releases for delete to authenticated using (public.is_owner());

-- Regras que o banco garante sozinho (mesmo que alguém mexa no app):
--   * version_code é sempre calculado da versão (major*10000 + minor*100 + patch);
--   * uma versão nova precisa ser maior que a última da mesma plataforma;
--   * o arquivo precisa estar na pasta da própria versão (android/1.2.3/...);
--   * published_by é sempre quem publicou.
create or replace function public.guard_release() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  parts text[] := string_to_array(new.version, '.');
  maior integer;
begin
  new.version_code := parts[1]::int * 10000 + parts[2]::int * 100 + parts[3]::int;
  if new.file_path not like new.platform || '/' || new.version || '/%' then
    raise exception 'O arquivo precisa ficar na pasta %/%/.', new.platform, new.version;
  end if;
  if tg_op = 'INSERT' then
    new.published_by := auth.uid();
    new.created_at := now();
    select max(version_code) into maior from public.app_releases where platform = new.platform;
    if maior is not null and new.version_code <= maior then
      raise exception 'A versão % precisa ser maior que a última publicada para %.', new.version, new.platform;
    end if;
  else
    -- na edição só dá para mudar as notas e o "obrigatória"
    if new.platform <> old.platform or new.version <> old.version or new.file_path <> old.file_path then
      raise exception 'Para trocar a versão ou o arquivo, apague e publique de novo.';
    end if;
    new.published_by := old.published_by;
    new.created_at := old.created_at;
  end if;
  return new;
end $$;
drop trigger if exists guard_release on public.app_releases;
create trigger guard_release before insert or update on public.app_releases for each row execute function public.guard_release();

-- ---------------------------------------------------------------------
-- 3. TEMPO REAL (o aviso de "nova versão" chega na hora)
-- ---------------------------------------------------------------------
do $$ begin alter publication supabase_realtime add table public.app_releases; exception when others then null; end $$;
