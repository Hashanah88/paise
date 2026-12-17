-- Prevent duplicate transaction writes when an offline request is retried.
create unique index if not exists transactions_user_client_id_uidx
  on public.transactions (user_id, client_id)
  where client_id is not null;
