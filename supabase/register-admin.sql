-- ============================================================================
-- Register Authorized Portfolio Administrator
-- Run this manually in Supabase SQL Editor AFTER:
--   1. Running supabase/schema.sql
--   2. Disabling public signups in Authentication -> Sign In / Providers
--   3. Creating your single admin user in Authentication -> Users
--
-- Replace 'your-admin-email@example.com' with your exact Supabase Auth email.
-- Non-destructive and idempotent: updates email if user_id already exists.
-- ============================================================================

do $$
declare
  target_email constant text := 'your-admin-email@example.com';
  matched_user_id uuid;
  matched_email text;
begin
  select id, email
  into matched_user_id, matched_email
  from auth.users
  where lower(email) = lower(target_email)
  limit 1;

  if matched_user_id is null then
    raise exception 'No auth.users account found for email "%". Create the user in Supabase Dashboard -> Authentication -> Users first.', target_email;
  end if;

  insert into public.admin_users (user_id, email)
  values (matched_user_id, matched_email)
  on conflict (user_id) do update
    set email = excluded.email;
end $$;

-- Verify registered administrator row:
select user_id, email, created_at
from public.admin_users
order by created_at asc;
