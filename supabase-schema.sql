-- LabCare Next.js — skema Supabase (Postgres via PostgREST).
-- Jalankan sekali di Supabase Dashboard > SQL Editor.
-- Semua tabel RLS aktif TANPA policy publik: hanya service_role
-- (kunci server SUPABASE_SERVICE_ROLE_KEY) yang bisa mengakses.
-- Jangan pernah memakai kunci ini di browser / NEXT_PUBLIC_*.

create table if not exists public.lc_users (
  id bigint generated always as identity primary key,
  username text unique not null,
  name text not null,
  role text not null check (role in ('mahasiswa','teknisi')),
  password text not null,
  recovery text not null
);

create table if not exists public.lc_sessions (
  digest text primary key,
  owner bigint not null references public.lc_users(id) on delete cascade,
  expires bigint not null,
  seen bigint not null
);
create index if not exists lc_sessions_owner on public.lc_sessions(owner);
create index if not exists lc_sessions_expires on public.lc_sessions(expires);
create index if not exists lc_sessions_seen on public.lc_sessions(seen);

create table if not exists public.lc_limits (
  bucket text primary key,
  hits integer not null,
  until bigint not null
);
create index if not exists lc_limits_until on public.lc_limits(until);

create table if not exists public.lc_tickets (
  id bigint generated always as identity primary key,
  owner bigint not null references public.lc_users(id),
  pc text not null,
  kind integer not null,
  description text not null,
  stage integer not null default 0,
  note text not null default '',
  handler bigint references public.lc_users(id),
  version integer not null default 0,
  created bigint not null,
  updated bigint not null
);
create index if not exists lc_tickets_mine on public.lc_tickets(owner, created desc, id desc);
create index if not exists lc_tickets_recent on public.lc_tickets(created desc, id desc);
create index if not exists lc_tickets_active on public.lc_tickets(pc, kind, stage) where stage <> 2;

create table if not exists public.lc_events (
  id bigint generated always as identity primary key,
  ticket bigint not null references public.lc_tickets(id),
  actor bigint not null references public.lc_users(id),
  stage integer not null,
  note text not null,
  time bigint not null
);
create index if not exists lc_events_history on public.lc_events(ticket, id);

alter table public.lc_users enable row level security;
alter table public.lc_sessions enable row level security;
alter table public.lc_limits enable row level security;
alter table public.lc_tickets enable row level security;
alter table public.lc_events enable row level security;
-- Sengaja tanpa policy: anon/authenticated tidak bisa membaca/menulis.
-- service_role melewati RLS dan hanya dipakai server Next.js.

-- Batas percobaan atomik. Mengembalikan jumlah hits jendela berjalan.
create or replace function public.lc_throttle(p_bucket text, p_seconds integer)
returns integer language plpgsql set search_path = public as $$
declare
  v_now bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
  v_hits integer;
begin
  insert into public.lc_limits(bucket, hits, until)
  values (p_bucket, 1, v_now + p_seconds::bigint * 1000)
  on conflict (bucket) do update set
    hits = case when lc_limits.until <= v_now then 1 else lc_limits.hits + 1 end,
    until = case when lc_limits.until <= v_now then excluded.until else lc_limits.until end
  returning hits into v_hits;
  return v_hits;
end $$;

-- Buat tiket + event awal; false bila laporan sama masih aktif.
create or replace function public.lc_report(
  p_owner bigint, p_pc text, p_kind integer, p_description text, p_now bigint)
returns boolean language plpgsql set search_path = public as $$
declare v_id bigint;
begin
  perform pg_advisory_xact_lock(hashtext(p_owner::text || ':' || p_pc || ':' || p_kind::text));
  if exists (select 1 from public.lc_tickets
             where owner = p_owner and pc = p_pc and kind = p_kind and stage <> 2) then
    return false;
  end if;
  insert into public.lc_tickets(owner, pc, kind, description, created, updated)
  values (p_owner, p_pc, p_kind, p_description, p_now, p_now)
  returning id into v_id;
  insert into public.lc_events(ticket, actor, stage, note, time)
  values (v_id, p_owner, 0, '', p_now);
  return true;
end $$;

-- Tangani tiket dengan cek versi; false bila sudah berubah/selesai.
create or replace function public.lc_service(
  p_id bigint, p_version integer, p_stage integer, p_note text,
  p_handler bigint, p_now bigint)
returns boolean language plpgsql set search_path = public as $$
begin
  update public.lc_tickets
  set stage = p_stage, note = p_note, handler = p_handler,
      updated = p_now, version = version + 1
  where id = p_id and version = p_version and stage <> 2;
  if not found then return false; end if;
  insert into public.lc_events(ticket, actor, stage, note, time)
  values (p_id, p_handler, p_stage, p_note, p_now);
  return true;
end $$;

-- Ganti kredensial + cabut semua sesi, hanya bila nilai lama masih sama.
create or replace function public.lc_change_credentials(
  p_id bigint, p_old_password text, p_old_recovery text,
  p_password text, p_recovery text)
returns boolean language plpgsql set search_path = public as $$
begin
  update public.lc_users set password = p_password, recovery = p_recovery
  where id = p_id and password = p_old_password and recovery = p_old_recovery;
  if not found then return false; end if;
  delete from public.lc_sessions where owner = p_id;
  return true;
end $$;

-- Buat sesi login; false bila kata sandi berubah di tengah proses.
create or replace function public.lc_login_session(
  p_user bigint, p_password text, p_digest text, p_expires bigint, p_now bigint,
  p_old_digest text, p_bucket text)
returns boolean language plpgsql set search_path = public as $$
begin
  if not exists (select 1 from public.lc_users where id = p_user and password = p_password) then
    return false;
  end if;
  if p_old_digest is not null then
    delete from public.lc_sessions where digest = p_old_digest;
  end if;
  delete from public.lc_limits where bucket = p_bucket;
  insert into public.lc_sessions(digest, owner, expires, seen)
  values (p_digest, p_user, p_expires, p_now);
  return true;
end $$;

-- RPC hanya untuk service_role.
revoke all on function public.lc_throttle(text, integer) from public, anon, authenticated;
revoke all on function public.lc_report(bigint, text, integer, text, bigint) from public, anon, authenticated;
revoke all on function public.lc_service(bigint, integer, integer, text, bigint, bigint) from public, anon, authenticated;
revoke all on function public.lc_change_credentials(bigint, text, text, text, text) from public, anon, authenticated;
revoke all on function public.lc_login_session(bigint, text, text, bigint, bigint, text, text) from public, anon, authenticated;
grant execute on function public.lc_throttle(text, integer) to service_role;
grant execute on function public.lc_report(bigint, text, integer, text, bigint) to service_role;
grant execute on function public.lc_service(bigint, integer, integer, text, bigint, bigint) to service_role;
grant execute on function public.lc_change_credentials(bigint, text, text, text, text) to service_role;
grant execute on function public.lc_login_session(bigint, text, text, bigint, bigint, text, text) to service_role;
