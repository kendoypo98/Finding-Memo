-- FreeVer accounts: roles (admin / supervisor / student assistant), limited tries, and admin-only account creation.
-- Run once in Supabase > SQL editor, after 005_user_lab_scan.sql. Safe to run twice.
--
--   admin       everything, including creating accounts and adding tries
--   supervisor  unlimited tries, can import the schedules, cannot create accounts
--   sa          Request only, 3 tries (the admin can add more; the department charges 5 pesos per try)
--
-- Keep "Allow new users to sign up" ON in Supabase (Authentication > Sign In / Providers). Nobody can use it to get in:
-- a new account is only accepted with a short-lived invite that only the admin can create (see handle_new_user below).

-- ---------- roles and tries ----------
do $$ declare c text; begin
  for c in select conname from pg_constraint
           where conrelid = 'public.profiles'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%role%' loop
    execute format('alter table public.profiles drop constraint %I', c);
  end loop;
end $$;
alter table public.profiles add constraint profiles_role_check check (role in ('sa', 'supervisor', 'admin'));

alter table public.profiles add column if not exists tries_left int not null default 3;
do $$ begin
  alter table public.profiles add constraint profiles_tries_check check (tries_left >= 0);
exception when duplicate_object then null; end $$;

-- admin or supervisor: may import the schedules and use the AI tools
create or replace function public.is_staff() returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('admin', 'supervisor'));
$$;

create or replace function public.replace_schedule(entries jsonb, first_is_right boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then
    raise exception 'Only the admin or a supervisor can change the schedule';
  end if;
  delete from public.schedule_entries where true;
  insert into public.schedule_entries (sa_name, team, day, start_min, end_min, type, office)
  select e ->> 'sa_name', coalesce(e ->> 'team', ''), e ->> 'day',
         (e ->> 'start_min')::int, (e ->> 'end_min')::int, e ->> 'type', coalesce(e ->> 'office', '')
  from jsonb_array_elements(entries) e;
  insert into public.schedule_meta (id, uploaded_by, uploaded_at, first_is_right)
  values (1, auth.uid(), now(), first_is_right)
  on conflict (id) do update
    set uploaded_by = excluded.uploaded_by, uploaded_at = excluded.uploaded_at, first_is_right = excluded.first_is_right;
end;
$$;

create or replace function public.replace_labs(entries jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then
    raise exception 'Only the admin or a supervisor can change the room schedule';
  end if;
  delete from public.lab_windows where true;
  insert into public.lab_windows (lab, day, start_min, end_min)
  select coalesce(e ->> 'lab', ''), e ->> 'day', (e ->> 'start_min')::int, (e ->> 'end_min')::int
  from jsonb_array_elements(entries) e;
end;
$$;

create or replace function public.ai_gate(per_minute int default 12) returns text
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_staff() then return 'forbidden'; end if;
  delete from public.ai_usage where at < now() - interval '1 hour';
  if (select count(*) from public.ai_usage where user_id = auth.uid() and at > now() - interval '1 minute') >= per_minute then
    return 'limited';
  end if;
  insert into public.ai_usage (user_id) values (auth.uid());
  return 'ok';
end;
$$;

-- ---------- invites: the only way a new account can be made ----------
create table if not exists public.account_invites (
  code       text primary key,
  student_id text not null,
  sa_name    text not null,
  role       text not null check (role in ('sa', 'supervisor')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at    timestamptz
);
alter table public.account_invites enable row level security;   -- no policies: only the functions below touch it

-- Admin only. Checks the details, then returns a one-time code (valid for 10 minutes) that the app uses to create the account.
create or replace function public.admin_create_invite(sid text, nm text, r text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s     text := trim(coalesce(sid, ''));
  n     text := regexp_replace(trim(coalesce(nm, '')), '\s+', ' ', 'g');
  canon text;
  new_code text;
begin
  if not public.is_admin() then raise exception 'Only the admin can create accounts'; end if;
  if r is null or r not in ('sa', 'supervisor') then raise exception 'Choose Student assistant or Supervisor'; end if;
  if s !~ '^[A-Za-z0-9-]{3,20}$' then raise exception 'Student ID: 3-20 letters, numbers or dashes'; end if;
  if length(n) < 3 then raise exception 'Enter the full name'; end if;
  if exists (select 1 from public.profiles p where lower(p.student_id) = lower(s)) then raise exception 'That Student ID already has an account'; end if;

  -- keep the schedule's spelling so the person's duty days are found
  select e.sa_name into canon from public.schedule_entries e where lower(e.sa_name) = lower(n) limit 1;
  if canon is not null then n := canon; end if;
  if exists (select 1 from public.profiles p where lower(p.sa_name) = lower(n)) then raise exception 'That name already has an account'; end if;

  delete from public.account_invites where expires_at < now() - interval '1 day';
  delete from public.account_invites where lower(student_id) = lower(s) and used_at is null;
  new_code := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.account_invites (code, student_id, sa_name, role, created_by, expires_at)
  values (new_code, s, n, r, auth.uid(), now() + interval '10 minutes');
  return jsonb_build_object('code', new_code, 'name', n);
end;
$$;

-- New accounts: the very first one becomes the admin (with the setup code, if one is set). Every other account needs a valid invite,
-- and gets the role, Student ID and name that the admin put on the invite, whatever the caller sends.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  sid   text := trim(coalesce(new.raw_user_meta_data ->> 'student_id', ''));
  nm    text := trim(coalesce(new.raw_user_meta_data ->> 'sa_name', ''));
  setup_code text := trim(coalesce(new.raw_user_meta_data ->> 'admin_code', ''));
  inv_code text := trim(coalesce(new.raw_user_meta_data ->> 'invite', ''));
  cfg   text;
  first_user boolean;
  inv   public.account_invites;
  new_role text := 'sa';
begin
  if sid = '' or nm = '' then
    raise exception 'Student ID and S.A name are required';
  end if;
  select not exists (select 1 from public.profiles) into first_user;

  if first_user then
    select c.admin_code into cfg from public.app_config c where c.id = 1;
    if cfg is not null and setup_code <> cfg then
      raise exception 'Wrong or missing admin setup code';
    end if;
    new_role := 'admin';
  else
    select * into inv from public.account_invites i
     where i.code = inv_code and i.used_at is null and i.expires_at > now() for update;
    if not found then raise exception 'Accounts can only be created by the admin'; end if;
    if lower(inv.student_id) <> lower(sid) or lower(inv.sa_name) <> lower(nm) then
      raise exception 'This invite is for a different account';
    end if;
    new_role := inv.role; sid := inv.student_id; nm := inv.sa_name;
    update public.account_invites set used_at = now() where code = inv.code;
  end if;

  insert into public.profiles (id, student_id, sa_name, login_email, role)
  values (new.id, sid, nm, new.email, new_role);
  return new;
end;
$$;

-- ---------- tries ----------
-- Spend one try when a student assistant presses Find relievers. Admins and supervisors are not limited (returns -1).
create or replace function public.use_try() returns int
language plpgsql security definer set search_path = public as $$
declare r text; remaining int;
begin
  select role into r from public.profiles where id = auth.uid();
  if r is null then raise exception 'Please log in'; end if;
  if r in ('admin', 'supervisor') then return -1; end if;
  update public.profiles set tries_left = tries_left - 1 where id = auth.uid() and tries_left > 0 returning tries_left into remaining;
  if remaining is null then raise exception 'no_tries'; end if;
  return remaining;
end;
$$;

-- a record of the tries the admin added (5 pesos each), for the admin's own bookkeeping
create table if not exists public.try_topups (
  id        bigint generated always as identity primary key,
  target_id uuid not null references public.profiles(id) on delete cascade,
  added_by  uuid references auth.users(id) on delete set null,
  tries     int not null check (tries > 0),
  pesos     int not null check (pesos >= 0),
  at        timestamptz not null default now()
);
alter table public.try_topups enable row level security;
drop policy if exists "admin reads topups" on public.try_topups;
create policy "admin reads topups" on public.try_topups for select to authenticated using (public.is_admin());

create or replace function public.add_tries(target uuid, amount int) returns int
language plpgsql security definer set search_path = public as $$
declare r text; n int;
begin
  if not public.is_admin() then raise exception 'Only the admin can add tries'; end if;
  if amount is null or amount < 1 or amount > 200 then raise exception 'Add between 1 and 200 tries'; end if;
  select role into r from public.profiles where id = target;
  if r is null then raise exception 'No such account'; end if;
  if r <> 'sa' then raise exception 'Only student assistants have a limited number of tries'; end if;
  update public.profiles set tries_left = tries_left + amount where id = target returning tries_left into n;
  insert into public.try_topups (target_id, added_by, tries, pesos) values (target, auth.uid(), amount, amount * 5);
  return n;
end;
$$;

-- ---------- change your own name ----------
create or replace function public.change_my_name(new_name text) returns text
language plpgsql security definer set search_path = public as $$
declare n text := regexp_replace(trim(coalesce(new_name, '')), '\s+', ' ', 'g'); canon text;
begin
  if auth.uid() is null then raise exception 'Please log in'; end if;
  if length(n) < 3 then raise exception 'Enter your full name'; end if;
  select e.sa_name into canon from public.schedule_entries e where lower(e.sa_name) = lower(n) limit 1;
  if canon is not null then n := canon; end if;
  if exists (select 1 from public.profiles p where lower(p.sa_name) = lower(n) and p.id <> auth.uid()) then
    raise exception 'That name already has an account';
  end if;
  update public.profiles set sa_name = n where id = auth.uid();
  return n;
end;
$$;

-- ---------- who may call what ----------
revoke execute on function public.admin_create_invite(text, text, text) from public, anon;
revoke execute on function public.use_try() from public, anon;
revoke execute on function public.add_tries(uuid, int) from public, anon;
revoke execute on function public.change_my_name(text) from public, anon;
revoke execute on function public.is_staff() from public, anon;
grant execute on function public.admin_create_invite(text, text, text) to authenticated;
grant execute on function public.use_try() to authenticated;
grant execute on function public.add_tries(uuid, int) to authenticated;
grant execute on function public.change_my_name(text) to authenticated;
grant execute on function public.is_staff() to authenticated;
