-- Inkbrain initial schema. Owner-only row-level security on every table.

create extension if not exists vector with schema extensions;

-- ---------------------------------------------------------------------------
-- updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- notebooks
-- ---------------------------------------------------------------------------
create table public.notebooks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  default_paper text not null default 'sepia' check (default_paper in ('sepia', 'white', 'black')),
  default_pattern text not null default 'lined' check (default_pattern in ('lined', 'dotted', 'grid', 'blank')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index notebooks_user_id_idx on public.notebooks (user_id);
create trigger notebooks_set_updated_at before update on public.notebooks
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- notes
-- ---------------------------------------------------------------------------
create table public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  notebook_id uuid references public.notebooks (id) on delete set null,
  type text not null check (type in ('journal', 'freeform', 'video', 'webclip', 'quick')),
  title text not null default '',
  paper text not null default 'sepia' check (paper in ('sepia', 'white', 'black')),
  pattern text not null default 'lined' check (pattern in ('lined', 'dotted', 'grid', 'blank')),
  video_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index notes_user_updated_idx on public.notes (user_id, updated_at desc);
create index notes_notebook_id_idx on public.notes (notebook_id);
create trigger notes_set_updated_at before update on public.notes
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- pages
-- ---------------------------------------------------------------------------
create table public.pages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  note_id uuid not null references public.notes (id) on delete cascade,
  "index" int not null check ("index" >= 0),
  strokes jsonb not null default '[]'::jsonb,
  width int not null default 1000,
  height int not null default 1414,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (note_id, "index")
);
create index pages_user_id_idx on public.pages (user_id);
create trigger pages_set_updated_at before update on public.pages
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- blocks (one paragraph or line group)
-- ---------------------------------------------------------------------------
create table public.blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  note_id uuid not null references public.notes (id) on delete cascade,
  page_id uuid references public.pages (id) on delete cascade,
  bbox jsonb,
  text text not null default '',
  ink_ref text,
  video_time_s numeric,
  is_prayer boolean not null default false,
  "order" int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index blocks_user_id_idx on public.blocks (user_id);
create index blocks_note_id_idx on public.blocks (note_id);
create index blocks_page_id_idx on public.blocks (page_id);
create trigger blocks_set_updated_at before update on public.blocks
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- tags
-- ---------------------------------------------------------------------------
create table public.tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  color text,
  created_at timestamptz not null default now()
);
create unique index tags_user_lower_name_key on public.tags (user_id, lower(name));

create table public.block_tags (
  block_id uuid not null references public.blocks (id) on delete cascade,
  tag_id uuid not null references public.tags (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (block_id, tag_id)
);
create index block_tags_tag_id_idx on public.block_tags (tag_id);
create index block_tags_user_id_idx on public.block_tags (user_id);

-- ---------------------------------------------------------------------------
-- links (block -> note or block -> block)
-- ---------------------------------------------------------------------------
create table public.links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  from_block_id uuid not null references public.blocks (id) on delete cascade,
  to_note_id uuid references public.notes (id) on delete cascade,
  to_block_id uuid references public.blocks (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (num_nonnulls(to_note_id, to_block_id) = 1)
);
create index links_user_id_idx on public.links (user_id);
create index links_from_block_id_idx on public.links (from_block_id);
create index links_to_note_id_idx on public.links (to_note_id);
create index links_to_block_id_idx on public.links (to_block_id);

-- ---------------------------------------------------------------------------
-- prayers
-- ---------------------------------------------------------------------------
create table public.prayers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  block_id uuid references public.blocks (id) on delete set null,
  text text not null default '',
  category text,
  status text not null default 'open' check (status in ('open', 'answered')),
  answered_at timestamptz,
  answer_note text,
  prayed_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index prayers_user_status_idx on public.prayers (user_id, status);
create index prayers_block_id_idx on public.prayers (block_id);
create trigger prayers_set_updated_at before update on public.prayers
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- verse_refs
-- ---------------------------------------------------------------------------
create table public.verse_refs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  block_id uuid not null references public.blocks (id) on delete cascade,
  book text not null,
  chapter int not null,
  verse_from int not null,
  verse_to int not null,
  created_at timestamptz not null default now()
);
create index verse_refs_user_id_idx on public.verse_refs (user_id);
create index verse_refs_block_id_idx on public.verse_refs (block_id);

-- ---------------------------------------------------------------------------
-- embeddings (pgvector, for "Ask your notes")
-- ---------------------------------------------------------------------------
create table public.embeddings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  block_id uuid not null references public.blocks (id) on delete cascade,
  embedding extensions.vector(1024) not null,
  created_at timestamptz not null default now()
);
create index embeddings_user_id_idx on public.embeddings (user_id);
create index embeddings_block_id_idx on public.embeddings (block_id);

-- ---------------------------------------------------------------------------
-- Row-level security: owner only
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'notebooks', 'notes', 'pages', 'blocks', 'tags', 'block_tags',
    'links', 'prayers', 'verse_refs', 'embeddings'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))',
      t || '_select_own', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))',
      t || '_delete_own', t);
  end loop;
end
$$;

-- Insert/update policies. Child tables also require that the referenced
-- parent rows belong to the caller, so rows cannot be attached to someone
-- else's data.

-- notebooks
create policy notebooks_insert_own on public.notebooks for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy notebooks_update_own on public.notebooks for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- notes (notebook, if any, must be the caller's)
create policy notes_insert_own on public.notes for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (notebook_id is null or exists (
      select 1 from public.notebooks nb where nb.id = notebook_id and nb.user_id = (select auth.uid())))
  );
create policy notes_update_own on public.notes for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (notebook_id is null or exists (
      select 1 from public.notebooks nb where nb.id = notebook_id and nb.user_id = (select auth.uid())))
  );

-- pages
create policy pages_insert_own on public.pages for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.notes n where n.id = note_id and n.user_id = (select auth.uid()))
  );
create policy pages_update_own on public.pages for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.notes n where n.id = note_id and n.user_id = (select auth.uid()))
  );

-- blocks
create policy blocks_insert_own on public.blocks for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.notes n where n.id = note_id and n.user_id = (select auth.uid()))
    and (page_id is null or exists (
      select 1 from public.pages p where p.id = page_id and p.user_id = (select auth.uid())))
  );
create policy blocks_update_own on public.blocks for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.notes n where n.id = note_id and n.user_id = (select auth.uid()))
    and (page_id is null or exists (
      select 1 from public.pages p where p.id = page_id and p.user_id = (select auth.uid())))
  );

-- tags
create policy tags_insert_own on public.tags for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy tags_update_own on public.tags for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- block_tags (both block and tag must be the caller's)
create policy block_tags_insert_own on public.block_tags for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.blocks b where b.id = block_id and b.user_id = (select auth.uid()))
    and exists (select 1 from public.tags t where t.id = tag_id and t.user_id = (select auth.uid()))
  );
create policy block_tags_update_own on public.block_tags for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.blocks b where b.id = block_id and b.user_id = (select auth.uid()))
    and exists (select 1 from public.tags t where t.id = tag_id and t.user_id = (select auth.uid()))
  );

-- links
create policy links_insert_own on public.links for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.blocks b where b.id = from_block_id and b.user_id = (select auth.uid()))
    and (to_note_id is null or exists (
      select 1 from public.notes n where n.id = to_note_id and n.user_id = (select auth.uid())))
    and (to_block_id is null or exists (
      select 1 from public.blocks b where b.id = to_block_id and b.user_id = (select auth.uid())))
  );
create policy links_update_own on public.links for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.blocks b where b.id = from_block_id and b.user_id = (select auth.uid()))
    and (to_note_id is null or exists (
      select 1 from public.notes n where n.id = to_note_id and n.user_id = (select auth.uid())))
    and (to_block_id is null or exists (
      select 1 from public.blocks b where b.id = to_block_id and b.user_id = (select auth.uid())))
  );

-- prayers (block, if any, must be the caller's)
create policy prayers_insert_own on public.prayers for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (block_id is null or exists (
      select 1 from public.blocks b where b.id = block_id and b.user_id = (select auth.uid())))
  );
create policy prayers_update_own on public.prayers for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (block_id is null or exists (
      select 1 from public.blocks b where b.id = block_id and b.user_id = (select auth.uid())))
  );

-- verse_refs
create policy verse_refs_insert_own on public.verse_refs for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.blocks b where b.id = block_id and b.user_id = (select auth.uid()))
  );
create policy verse_refs_update_own on public.verse_refs for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.blocks b where b.id = block_id and b.user_id = (select auth.uid()))
  );

-- embeddings
create policy embeddings_insert_own on public.embeddings for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.blocks b where b.id = block_id and b.user_id = (select auth.uid()))
  );
create policy embeddings_update_own on public.embeddings for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.blocks b where b.id = block_id and b.user_id = (select auth.uid()))
  );
