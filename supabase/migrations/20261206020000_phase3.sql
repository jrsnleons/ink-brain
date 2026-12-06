-- Inkbrain phase 3 (additive): prayer hint on blocks, Bible translation setting,
-- and indexes for the prayer list, answered prayers and "On this day".

-- The AI only sets this hint; a prayers row is created only when the user taps.
alter table public.blocks
  add column suggested_prayer boolean not null default false;

alter table public.user_settings
  add column bible_translation text not null default 'NKJV'
  check (bible_translation in ('KJV', 'NKJV', 'NIV', 'ESV', 'NLT'));

create index prayers_user_created_idx on public.prayers (user_id, created_at desc);
create index prayers_user_answered_idx on public.prayers (user_id, answered_at desc) where status = 'answered';
create index notes_user_created_idx on public.notes (user_id, created_at);
