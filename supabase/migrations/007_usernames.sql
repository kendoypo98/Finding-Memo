-- Usernames instead of student numbers. Run once in Supabase > SQL editor, after 006_roles_tries_accounts.sql. Safe to run twice.
--
-- A student number is confidential, so people now log in with a USERNAME that the admin (or the person) chooses.
-- The column keeps its old name (profiles.student_id) so nothing else has to change; it simply holds the username now.
-- Existing accounts keep whatever they had until the person (Settings > Account) or the admin (Settings > Accounts) changes it.
-- Usernames: 3-20 letters, numbers, dots, underscores or dashes, unique without regard to upper/lower case.

-- The admin creates an account. A supervisor only needs a username: with no name given, the username is used as the name.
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
  if s !~ '^[A-Za-z0-9._-]{3,20}$' then raise exception 'Username: 3-20 letters, numbers, dots, underscores or dashes'; end if;
  if n = '' then n := s; end if;
  if length(n) < 3 then raise exception 'Enter the full name'; end if;
  if exists (select 1 from public.profiles p where lower(p.student_id) = lower(s)) then raise exception 'That username is already taken'; end if;

  -- keep the schedule's spelling so a student assistant's duty days are found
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

-- Change your own username.
create or replace function public.change_my_username(new_username text) returns text
language plpgsql security definer set search_path = public as $$
declare u text := trim(coalesce(new_username, ''));
begin
  if auth.uid() is null then raise exception 'Please log in'; end if;
  if u !~ '^[A-Za-z0-9._-]{3,20}$' then raise exception 'Username: 3-20 letters, numbers, dots, underscores or dashes'; end if;
  if exists (select 1 from public.profiles p where lower(p.student_id) = lower(u) and p.id <> auth.uid()) then
    raise exception 'That username is already taken';
  end if;
  update public.profiles set student_id = u where id = auth.uid();
  return u;
end;
$$;

-- The admin sets somebody's username (for example to replace a student number).
create or replace function public.admin_set_username(target uuid, new_username text) returns text
language plpgsql security definer set search_path = public as $$
declare u text := trim(coalesce(new_username, ''));
begin
  if not public.is_admin() then raise exception 'Only the admin can change a username'; end if;
  if u !~ '^[A-Za-z0-9._-]{3,20}$' then raise exception 'Username: 3-20 letters, numbers, dots, underscores or dashes'; end if;
  if not exists (select 1 from public.profiles p where p.id = target) then raise exception 'No such account'; end if;
  if exists (select 1 from public.profiles p where lower(p.student_id) = lower(u) and p.id <> target) then
    raise exception 'That username is already taken';
  end if;
  update public.profiles set student_id = u where id = target;
  return u;
end;
$$;

revoke execute on function public.change_my_username(text) from public, anon;
revoke execute on function public.admin_set_username(uuid, text) from public, anon;
grant execute on function public.change_my_username(text) to authenticated;
grant execute on function public.admin_set_username(uuid, text) to authenticated;
