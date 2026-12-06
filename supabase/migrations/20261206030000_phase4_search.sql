-- Inkbrain phase 4 (additive): full-text + fuzzy search over blocks and note titles.
-- "Ask your notes" uses this for retrieval (Postgres full-text search, not pgvector,
-- in this phase). The existing `embeddings` table is left alone.

create extension if not exists pg_trgm with schema extensions;

-- Block text: tsvector (simple config: no stemming, works for any language and for names).
alter table public.blocks
  add column search tsvector generated always as (to_tsvector('simple', coalesce(text, ''))) stored;
create index blocks_search_idx on public.blocks using gin (search);
-- Trigram index for partial / typo-tolerant matches (handwriting reading mistakes).
create index blocks_text_trgm_idx on public.blocks using gin (text extensions.gin_trgm_ops);

-- Note title (+ video URL so watch & write notes can be found by link).
alter table public.notes
  add column search tsvector generated always as (
    to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(video_url, ''))
  ) stored;
create index notes_search_idx on public.notes using gin (search);

-- ---------------------------------------------------------------------------
-- search_notes: block hits and title hits, ranked. RLS applies (security invoker).
-- Snippets wrap matched terms in [[ and ]].
-- ---------------------------------------------------------------------------
create or replace function public.search_notes(
  q text,
  max_results int default 30,
  note_type text default null
)
returns table (
  kind text,
  note_id uuid,
  note_title text,
  note_type text,
  block_id uuid,
  snippet text,
  video_time_s numeric,
  updated_at timestamptz,
  rank real
)
language sql
stable
security invoker
set search_path = ''
as $$
  with words as (
    -- letters and digits only, at most 8 words, so the tsquery text below is safe to build
    select t.w
    from pg_catalog.unnest(
      pg_catalog.regexp_split_to_array(
        pg_catalog.btrim(pg_catalog.regexp_replace(pg_catalog.lower(coalesce(q, '')), '[^[:alnum:]]+', ' ', 'g')),
        '\s+'
      )
    ) with ordinality as t(w, i)
    where t.w <> ''
    order by t.i
    limit 8
  ),
  p as (
    select
      (select pg_catalog.string_agg(w.w, ' ') from words w) as cleaned,
      (select pg_catalog.string_agg(w.w || ':*', ' & ') from words w) as tsq_text
  ),
  tsq as (
    select
      p.cleaned,
      case when p.tsq_text is null then null
           else pg_catalog.to_tsquery('simple', p.tsq_text) end as query
    from p
  ),
  block_hits as (
    select
      'block'::text as kind,
      n.id as note_id,
      n.title as note_title,
      n.type as note_type,
      b.id as block_id,
      pg_catalog.ts_headline(
        'simple', b.text, tsq.query,
        'StartSel="[[", StopSel="]]", MaxWords=30, MinWords=8, MaxFragments=1'
      ) as snippet,
      b.video_time_s,
      n.updated_at,
      (
        case when b.search @@ tsq.query then pg_catalog.ts_rank(b.search, tsq.query) else 0 end
        + 0.5 * extensions.word_similarity(tsq.cleaned, b.text)
      )::real as rank
    from tsq
    join public.blocks b
      on b.search @@ tsq.query
      or tsq.cleaned operator(extensions.<%) b.text
    join public.notes n on n.id = b.note_id
    where tsq.query is not null
      and b.text <> ''
      and (search_notes.note_type is null or n.type = search_notes.note_type)
  ),
  note_hits as (
    select
      'note'::text as kind,
      n.id as note_id,
      n.title as note_title,
      n.type as note_type,
      null::uuid as block_id,
      pg_catalog.ts_headline(
        'simple',
        case when n.title <> '' then n.title else coalesce(n.video_url, '') end,
        tsq.query,
        'StartSel="[[", StopSel="]]", MaxWords=30, MinWords=1, MaxFragments=1'
      ) as snippet,
      null::numeric as video_time_s,
      n.updated_at,
      -- a title hit outranks a block hit of similar strength
      (1 + pg_catalog.ts_rank(n.search, tsq.query))::real as rank
    from tsq
    join public.notes n on n.search @@ tsq.query
    where tsq.query is not null
      and (search_notes.note_type is null or n.type = search_notes.note_type)
  )
  select h.kind, h.note_id, h.note_title, h.note_type, h.block_id, h.snippet, h.video_time_s, h.updated_at, h.rank
  from (
    select * from note_hits
    union all
    select * from block_hits
  ) h
  order by h.rank desc, h.updated_at desc
  limit greatest(1, least(coalesce(max_results, 30), 100))
$$;

revoke all on function public.search_notes(text, int, text) from public, anon;
grant execute on function public.search_notes(text, int, text) to authenticated;
