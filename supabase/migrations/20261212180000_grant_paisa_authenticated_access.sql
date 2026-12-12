-- Allow signed-in users to use Paisa tables through the Supabase Data API.
-- RLS policies restrict every operation to rows owned by auth.uid().
grant select, insert, update, delete on table
  public.profiles,
  public.settings,
  public.accounts,
  public.categories,
  public.transactions,
  public.bills,
  public.goals,
  public.changes
to authenticated;

drop policy if exists "Users manage own profile" on public.profiles;
create policy "Users manage own profile"
on public.profiles for all to authenticated
using ((select auth.uid()) = id)
with check ((select auth.uid()) = id);

drop policy if exists "Users manage own settings" on public.settings;
create policy "Users manage own settings"
on public.settings for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage own accounts" on public.accounts;
create policy "Users manage own accounts"
on public.accounts for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage own categories" on public.categories;
create policy "Users manage own categories"
on public.categories for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage own transactions" on public.transactions;
create policy "Users manage own transactions"
on public.transactions for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage own bills" on public.bills;
create policy "Users manage own bills"
on public.bills for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage own goals" on public.goals;
create policy "Users manage own goals"
on public.goals for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage own sync changes" on public.changes;
create policy "Users manage own sync changes"
on public.changes for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);
