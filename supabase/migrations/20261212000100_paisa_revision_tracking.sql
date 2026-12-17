-- Paisa: per-user revision sequence and sync change log.
-- Apply after the initial Paisa schema and auth signup trigger.

create or replace function public.paisa_stamp_revision()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid;
  v_rev integer;
begin
  v_user := coalesce(new.user_id, auth.uid());
  if v_user is null then
    raise exception 'Paisa: user id is required';
  end if;
  -- During the trusted auth.users signup trigger auth.uid() can be null.
  -- For normal Data API writes, enforce the authenticated user's ownership.
  if auth.uid() is not null and v_user <> auth.uid() then
    raise exception 'Paisa: authenticated user mismatch' using errcode = '42501';
  end if;

  update public.profiles
     set rev = rev + 1
   where id = v_user
   returning rev into v_rev;

  if v_rev is null then
    raise exception 'Paisa: user profile is missing';
  end if;

  new.rev := v_rev;
  if tg_table_name = 'settings' or (tg_op = 'UPDATE' and to_jsonb(new) ? 'updated_at') then
    new.updated_at := now();
  end if;
  return new;
end;
$$;

create or replace function public.paisa_log_revision()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_row jsonb;
  v_user uuid;
  v_rev integer;
  v_id text;
  v_kind text;
  v_entity text;
begin
  v_row := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_user := (v_row ->> 'user_id')::uuid;

  -- Deletes have no BEFORE trigger row to stamp, so allocate a revision here.
  if tg_op = 'DELETE' then
    update public.profiles set rev = rev + 1
     where id = v_user returning rev into v_rev;
  else
    v_rev := (v_row ->> 'rev')::integer;
  end if;

  v_id := coalesce(v_row ->> 'id', v_user::text);
  v_kind := lower(tg_op);
  v_entity := case
    when tg_table_name = 'settings' then 'profile'
    when tg_table_name = 'categories' then 'category:' || v_id
    when tg_table_name = 'transactions' then 'transaction:' || v_id
    when tg_table_name = 'accounts' then 'account:' || v_id
    when tg_table_name = 'bills' then 'bill:' || v_id
    when tg_table_name = 'goals' then 'goal:' || v_id
    else tg_table_name || ':' || v_id
  end;

  insert into public.changes(user_id, rev, kind, entity)
  values (v_user, v_rev, v_kind, v_entity)
  on conflict (user_id, rev, entity) do nothing;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function public.paisa_stamp_revision() from public, anon, authenticated;
revoke all on function public.paisa_log_revision() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['accounts','categories','transactions','bills','goals','settings']
  loop
    execute format('drop trigger if exists paisa_revision_before on public.%I', t);
    execute format('create trigger paisa_revision_before before insert or update on public.%I for each row execute function public.paisa_stamp_revision()', t);
    execute format('drop trigger if exists paisa_revision_after on public.%I', t);
    execute format('create trigger paisa_revision_after after insert or update or delete on public.%I for each row execute function public.paisa_log_revision()', t);
  end loop;
end $$;

-- Avoid re-evaluating auth.uid() for every row under RLS.
do $$
declare p record;
begin
  for p in
    select schemaname, tablename, policyname, cmd, permissive, roles, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and tablename in ('profiles','settings','accounts','categories','transactions','bills','goals','changes')
  loop
    execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
    execute format(
      'create policy %I on %I.%I as %s for %s to %s using (%s)%s',
      p.policyname, p.schemaname, p.tablename, p.permissive, p.cmd,
      array_to_string(p.roles, ','),
      case when p.qual is null then 'true' else replace(p.qual, 'auth.uid()', '(select auth.uid())') end,
      case when p.with_check is null then '' else ' with check (' || replace(p.with_check, 'auth.uid()', '(select auth.uid())') || ')' end
    );
  end loop;
end $$;

-- Signup trigger remains callable only by the database trigger owner.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
