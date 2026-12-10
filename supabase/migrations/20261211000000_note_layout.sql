-- Inkbrain (additive): how a video ("Watch & write") note lays out its paper.
-- null means the normal fixed page; 'freeform' is an endless canvas. Not applied automatically.

alter table public.notes
  add column layout text check (layout in ('page', 'freeform'));
