-- Inkbrain phase 2 (additive): AI tag suggestions on blocks and per-user settings.

alter table public.blocks
  add column suggested_tags text[] not null default '{}';

create index blocks_page_order_idx on public.blocks (page_id, "order");

-- ---------------------------------------------------------------------------
-- user_settings (one row per user)
-- ---------------------------------------------------------------------------
create table public.user_settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  ask_before_ai_journal boolean not null default true,
  auto_read boolean not null default false,
  updated_at timestamptz not null default now()
);
create trigger user_settings_set_updated_at before update on public.user_settings
  for each row execute function public.set_updated_at();

alter table public.user_settings enable row level security;

create policy user_settings_select_own on public.user_settings for select to authenticated
  using (user_id = (select auth.uid()));
create policy user_settings_insert_own on public.user_settings for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy user_settings_update_own on public.user_settings for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy user_settings_delete_own on public.user_settings for delete to authenticated
  using (user_id = (select auth.uid()));
