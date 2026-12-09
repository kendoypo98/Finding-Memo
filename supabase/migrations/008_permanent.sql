-- The PERMANENT reliever schedule. Run once in Supabase > SQL editor, after 007_usernames.sql. Safe to run twice.
--
-- A permanent reliever is an S.A who is assigned to a room (with no reliever of its own) at fixed times. While committed
-- they are not free, so the app never suggests them as a temporary reliever then.
--   permanent_assignments  who is assigned to which room, day and time (real S.A names)
--   permanent_aliases      the first names / nicknames used in the department's sheet, matched to real S.A names once
--                          (an empty name means "not an S.A of this schedule, ignore it"), so the next import needs no re-checking
-- Everybody signed in can read the assignments (the matching needs them). Only the admin and supervisors import them.

create table if not exists public.permanent_assignments (
  id        bigint generated always as identity primary key,
  room      text not null,
  day       text not null check (day in ('MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT')),
  start_min int  not null check (start_min between 0 and 1560),
  end_min   int  not null check (end_min between 1 and 1560),
  sa_name   text not null,
  check (end_min > start_min)
);
create index if not exists permanent_assignments_name_idx on public.permanent_assignments (lower(sa_name));

create table if not exists public.permanent_aliases (
  alias   text primary key,
  sa_name text not null default ''
);

create table if not exists public.permanent_meta (
  id          int primary key default 1 check (id = 1),
  uploaded_by uuid references auth.users(id) on delete set null,
  uploaded_at timestamptz not null default now()
);

alter table public.permanent_assignments enable row level security;
alter table public.permanent_aliases     enable row level security;
alter table public.permanent_meta        enable row level security;

drop policy if exists "read permanent" on public.permanent_assignments;
create policy "read permanent" on public.permanent_assignments for select to authenticated using (true);
drop policy if exists "read permanent meta" on public.permanent_meta;
create policy "read permanent meta" on public.permanent_meta for select to authenticated using (true);
drop policy if exists "staff read aliases" on public.permanent_aliases;
create policy "staff read aliases" on public.permanent_aliases for select to authenticated using (public.is_staff());

-- Replace the whole permanent schedule (and the remembered nicknames) in one step. Admin or supervisor only.
create or replace function public.replace_permanent(entries jsonb, aliases jsonb default '[]'::jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then
    raise exception 'Only the admin or a supervisor can change the permanent reliever schedule';
  end if;
  delete from public.permanent_assignments where true;
  insert into public.permanent_assignments (room, day, start_min, end_min, sa_name)
  select e ->> 'room', e ->> 'day', (e ->> 'start_min')::int, (e ->> 'end_min')::int, e ->> 'sa_name'
  from jsonb_array_elements(coalesce(entries, '[]'::jsonb)) e
  where coalesce(trim(e ->> 'sa_name'), '') <> '';

  delete from public.permanent_aliases where true;
  insert into public.permanent_aliases (alias, sa_name)
  select upper(trim(a ->> 'alias')), coalesce(a ->> 'sa_name', '')
  from jsonb_array_elements(coalesce(aliases, '[]'::jsonb)) a
  where coalesce(trim(a ->> 'alias'), '') <> ''
  on conflict (alias) do update set sa_name = excluded.sa_name;

  insert into public.permanent_meta (id, uploaded_by, uploaded_at) values (1, auth.uid(), now())
  on conflict (id) do update set uploaded_by = excluded.uploaded_by, uploaded_at = excluded.uploaded_at;
end;
$$;
revoke execute on function public.replace_permanent(jsonb, jsonb) from public, anon;
grant execute on function public.replace_permanent(jsonb, jsonb) to authenticated;
