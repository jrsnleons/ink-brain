-- Inkbrain (additive): note titles the writer marked as [[links]] in handwriting.
-- The AI only suggests; a link row exists only after the user accepts.

alter table public.blocks
  add column suggested_links text[] not null default '{}';
