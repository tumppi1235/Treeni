-- First create a confirmed user in Authentication > Users. Replace the placeholder
-- with that user's UID. No email address, password or service key belongs here.
begin;
create table if not exists public.treeni_diary (
  id smallint primary key default 1 check (id=1),
  owner_id uuid not null references auth.users(id) on delete restrict,
  revision bigint not null default 0,
  lease_until timestamptz not null default 'epoch',
  document jsonb
);
alter table public.treeni_diary enable row level security;
revoke all on public.treeni_diary from public, anon, authenticated;
grant select on public.treeni_diary to authenticated, service_role;
grant update (document, revision, lease_until) on public.treeni_diary to authenticated, service_role;
drop policy if exists treeni_read on public.treeni_diary;
create policy treeni_read on public.treeni_diary for select to authenticated
  using ((select auth.uid()) = owner_id);
drop policy if exists treeni_write on public.treeni_diary;
create policy treeni_write on public.treeni_diary for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
-- Running the script again cannot reassign or overwrite an existing diary.
insert into public.treeni_diary (owner_id) values ('REPLACE_WITH_OWNER_UID'::uuid)
  on conflict (id) do nothing;
commit;
notify pgrst, 'reload schema';
