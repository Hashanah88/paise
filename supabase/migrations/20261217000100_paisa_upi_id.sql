-- Paisa: save the user's UPI ID on their profile.
-- Existing Row Level Security policy "Users manage own profile" already limits
-- profiles rows to auth.uid() = id, so no new policy is needed.
alter table public.profiles
  add column if not exists upi_id text;

alter table public.profiles
  drop constraint if exists profiles_upi_id_format;

alter table public.profiles
  add constraint profiles_upi_id_format
  check (upi_id is null or upi_id = '' or upi_id ~ '^[A-Za-z0-9][A-Za-z0-9._-]{1,63}@[A-Za-z][A-Za-z0-9.-]{1,63}$');
