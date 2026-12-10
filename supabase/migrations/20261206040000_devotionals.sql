-- Inkbrain devotionals (additive): a 'devotional' note type and one devotionals row per
-- imported devotional (note_id is unique, so a note has at most one).

alter table public.notes drop constraint if exists notes_type_check;
alter table public.notes add constraint notes_type_check
  check (type in ('journal', 'freeform', 'video', 'webclip', 'quick', 'devotional'));

create table public.devotionals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  note_id uuid not null unique references public.notes (id) on delete cascade,
  source_id text,
  source_url text,
  title text not null default '',
  devo_date date,
  passage_ref text,
  -- ESV verses as fetched: [{ ref, translation, label, verses: [{ verse, text }] }]
  passage jsonb not null default '[]'::jsonb,
  questions jsonb not null default '[]'::jsonb,
  reading jsonb not null default '[]'::jsonb,
  site_prayer text,
  -- [{ key, kind: 'question' | 'reflect' | 'prayer', label, page_index }]
  sections jsonb not null default '[]'::jsonb,
  -- [{ id, text, done }]
  application jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index devotionals_user_date_idx on public.devotionals (user_id, devo_date desc);
create index devotionals_user_source_idx on public.devotionals (user_id, source_id);
create trigger devotionals_set_updated_at before update on public.devotionals
  for each row execute function public.set_updated_at();

alter table public.devotionals enable row level security;

create policy devotionals_select_own on public.devotionals for select to authenticated
  using (user_id = (select auth.uid()));
create policy devotionals_delete_own on public.devotionals for delete to authenticated
  using (user_id = (select auth.uid()));
create policy devotionals_insert_own on public.devotionals for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.notes n where n.id = note_id and n.user_id = (select auth.uid()))
  );
create policy devotionals_update_own on public.devotionals for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.notes n where n.id = note_id and n.user_id = (select auth.uid()))
  );
