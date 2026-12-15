-- Apply once after setup.sql. Substitute the SHA-256 hex DIGEST of a random
-- production TREENI_JOB_KEY, never its raw value. Check the destination below.
begin;
create extension if not exists pg_cron;
create extension if not exists pg_net;
create schema if not exists treeni_internal;
revoke all on schema treeni_internal from public, anon, authenticated;
create table if not exists treeni_internal.config (
 id int primary key check (id=1), key_hash text not null check (key_hash ~ '^[0-9a-f]{64}$')
);
insert into treeni_internal.config values (1,'REPLACE_WITH_JOB_KEY_DIGEST')
 on conflict(id) do update set key_hash=excluded.key_hash;
create table if not exists treeni_internal.jobs (
 day date not null, phase text not null check(phase in ('prepare','notify','test')),
 ticket_hash text unique not null, issued timestamptz not null default now(), claim_revision bigint,
 finished timestamptz, request_id bigint, primary key(day,phase)
);
alter table treeni_internal.config enable row level security;
alter table treeni_internal.jobs enable row level security;
revoke all on all tables in schema treeni_internal from public, anon, authenticated;

create or replace function treeni_internal.authorized() returns boolean language sql stable
 set search_path='' as $$
 select exists (select 1 from treeni_internal.config where id=1 and key_hash =
  encode(sha256(convert_to(current_setting('request.headers',true)::jsonb->>'x-treeni-key','UTF8')),'hex'))
$$;
create or replace function treeni_internal.dispatch(test_run boolean default false) returns bigint
 language plpgsql security definer set search_path='' as $$
declare
 local_now timestamp := now() at time zone 'Europe/Helsinki';
 slot text;
 secret text := replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
 rid bigint;
begin
 slot:=case when test_run then 'test'
  when to_char(local_now,'HH24:MI') in ('07:45','07:52') then 'prepare'
  when to_char(local_now,'HH24:MI') in ('08:00','08:07') then 'notify' end;
 if slot is null then return null; end if;
 if not exists(select 1 from public.treeni_diary where id=1 and document is not null and lease_until<now()) then return null; end if;
 insert into treeni_internal.jobs(day,phase,ticket_hash)
  values(local_now::date,slot,encode(sha256(convert_to(secret,'UTF8')),'hex'))
  on conflict(day,phase) do update set ticket_hash=excluded.ticket_hash,issued=now(),claim_revision=null,finished=null
   where test_run or (jobs.finished is null and jobs.issued<now()-interval '6 minutes');
 if not found then return null; end if;
 select net.http_post(url:='https://treeni-ruby.vercel.app/api/morning',
   headers:='{"Content-Type":"application/json"}'::jsonb,
   body:=jsonb_build_object('ticket',secret),timeout_milliseconds:=295000) into rid;
 update treeni_internal.jobs set request_id=rid where day=local_now::date and phase=slot;
 delete from treeni_internal.jobs where day<local_now::date-14;
 return rid;
end $$;

-- The publishable key alone cannot read or change anything through these RPCs.
-- A scheduled call needs both a freshly issued ticket and the production key.
create or replace function public.treeni_morning_claim(ticket text) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare
 j treeni_internal.jobs%rowtype;
 r public.treeni_diary%rowtype;
begin
 if not treeni_internal.authorized() then return null; end if;
 select * into j from treeni_internal.jobs where ticket_hash=encode(sha256(convert_to(ticket,'UTF8')),'hex')
   and issued>now()-interval '2 minutes' and claim_revision is null and finished is null for update;
 if not found then return null; end if;
 update public.treeni_diary set revision=revision+1,lease_until=now()+interval '320 seconds'
  where id=1 and lease_until<now() and document is not null returning * into r;
 if not found then return null; end if;
 update treeni_internal.jobs set claim_revision=r.revision where ticket_hash=j.ticket_hash;
 return jsonb_build_object('revision',r.revision,'phase',j.phase,'document',r.document);
end $$;

create or replace function public.treeni_morning_finish(ticket text,claimed bigint,payload jsonb) returns boolean
 language plpgsql security definer set search_path='' as $$
declare j treeni_internal.jobs%rowtype;
begin
 if not treeni_internal.authorized() or payload is null or jsonb_typeof(payload->'records') is distinct from 'object'
    or (payload->'records') ?| array['keys','access'] then return false; end if;
 select * into j from treeni_internal.jobs where ticket_hash=encode(sha256(convert_to(ticket,'UTF8')),'hex')
  and claim_revision=claimed and finished is null and issued>now()-interval '6 minutes' for update;
 if not found then return false; end if;
 update public.treeni_diary set revision=revision+1,lease_until='epoch',
  document=jsonb_set(document,'{records}',payload->'records')
  where id=1 and revision=claimed and lease_until>now();
 if not found then return false; end if;
 update treeni_internal.jobs set finished=now() where ticket_hash=j.ticket_hash;
 return true;
end $$;
revoke all on all functions in schema treeni_internal from public, anon, authenticated;
revoke all on function public.treeni_morning_claim(text),public.treeni_morning_finish(text,bigint,jsonb)
 from public, anon, authenticated;
grant execute on function public.treeni_morning_claim(text),public.treeni_morning_finish(text,bigint,jsonb) to anon;

-- Cron runs in UTC. The local-time guard handles winter and summer. The second
-- invocation of each phase only handles a missed job or a busy diary.
select cron.schedule('treeni-prepare','45,52 4,5 * * *','select treeni_internal.dispatch()');
select cron.schedule('treeni-notify','0,7 5,6 * * *','select treeni_internal.dispatch()');
notify pgrst,'reload schema';
commit;
