# Inkbrain: build plan

A personal handwriting notes app and "second brain" (an Obsidian alternative). You write by hand with a stylus. The original ink is kept, AI turns it into searchable text, and you can switch between the two. Any paragraph can be tagged, linked to other notes, or marked as a prayer request.

**Approved design:** see `design/` (design-canvas files). Open the artifact for the live, clickable version: https://claude.ai/artifact/GcLRFhtoT97e598UaEEHU2

## Targets
- **Android APK** for a Huawei MatePad Mini on HarmonyOS 4. APKs install fine, but there are **no Google services**: no Firebase, no Google sign-in, no Play Services APIs.
- **Web app / PWA** (Vercel).
- **Phone layout** (390px-wide screens in the design).

## Stack
| Part | Choice |
|---|---|
| App | Next.js (App Router, TypeScript), static export for Capacitor |
| APK | Capacitor (Android) |
| Database, files, sign-in | Supabase: Postgres, Storage, email sign-in (magic link or password), pgvector |
| Handwriting to text | Claude Haiku 5.5 (`claude-haiku-5-5`) through a server route; a "Re-read" button uses Claude Sonnet 5.5 (`claude-sonnet-5-5`) |
| Bible | bolls.life API (`https://bolls.life/`); translations KJV, NKJV, ESV, NLT (NIV is not available from bolls.life) |
| Video | YouTube IFrame Player API (streaming only, no downloads) |
| Hosting | Vercel |

The Anthropic API key stays on the server. Never ship it in the client or the APK.

## Design rules (do not drift)
- The **app chrome is always AMOLED black** (`#000`, surfaces `#0A0A0A`/`#0D0D0D`, borders `#1A1A1A`–`#262626`, text `#EDEDED`, accent `#A78BFA`).
- **Only the paper changes**: Sepia, White or Black. Each note has its own paper. There is no global theme switch.
- Paper tokens (from the design):
  - sepia `page #F3E9D2, ink #3B2A18, rule #E0D0B0, accent #8A4A1F`
  - white `page #FFFFFF, ink #1E2B47, rule #E6E2D8, accent #6D4FC2`
  - black `page #0B0B0C, ink #ECE6D6, rule #1F1F23, accent #B9A2FF`
- Paper patterns: dotted, grid, blank (default dotted; watch & write grid). "Lined" was removed; notes stored as `lined` draw as dotted (`effectivePattern`).
- Fonts: Inter (UI), Newsreader (headings and text view), Caveat (stand-in for ink in mockups only).
- Touch targets at least 44px. Visible focus rings.
- **Every text box can be written into with the pen** (use `HwInput` / `HwTextarea` from `src/components/handwriting`). A pen touch opens a writing strip that converts to text; a finger or mouse uses the normal keyboard. Password fields are keyboard only.

## Data model (first draft)
- `notebooks`: id, name, default_paper, default_pattern
- `notes`: id, notebook_id, type (`journal` | `freeform` | `video` | `webclip` | `quick`), title, paper, pattern, video_url?, created_at, updated_at
- `pages`: id, note_id, index, strokes (JSONB: points with x, y, pressure, t), width, height
- `blocks`: id, note_id, page_id, bbox, text, ink_ref, video_time_s?, is_prayer, order. This is one paragraph or line group.
- `tags`, `block_tags`, `links` (block to note or block to block)
- `prayers`: id, block_id?, text, category, status (`open` | `answered`), answered_at, answer_note, prayed_count
- `verse_refs`: block_id, book, chapter, verse_from, verse_to
- `embeddings` (pgvector) for "Ask your notes"
- Row-level security on everything: owner only.

## Phases
Each phase is a separate PR, reviewed by the orchestrator before merge.

1. **Setup and writing canvas.** Scaffold Next.js, Tailwind tokens from the design, and the Capacitor Android project. Supabase schema and migrations, plus sign-in. AMOLED shell: side rail on tablet, bottom tabs on phone. A stylus writing canvas using Pointer Events with pressure and palm rejection (`pointerType === 'pen'`). It has pen, highlighter, eraser and undo, the three papers and four patterns, and saves strokes to Supabase.
2. **Handwriting to text.** Render a page to an image, send it to a server route that calls Haiku, and get back blocks with their position on the page. Add the Ink/Text switch. Tags and links on blocks; AI *suggests* tags, but nothing is added unless the user accepts. Settings: "ask before AI reads journal pages".
3. **Journal, prayers and Bible.** Long multi-page journal entries and focus mode. The prayer list (still praying / answered, categories, answered timeline) and the "this sounds like a prayer request" suggestion. bolls.life verse cards, verse of the day, and "On this day".
4. **Watch & write, freeform and search.** The notepad fills the screen. The YouTube video floats in a draggable picture-in-picture window with play/pause, ±10s, a seek bar, size presets, a shrink-to-mini-bar option (audio keeps playing) and close. Each written line stores the video time it was written and shows it as a label in the margin; it does not seek the video. The freeform infinite canvas (dotted) with zoom and minimap. Search across text and saved captions, plus "Ask your notes" (full-text search + Claude; pgvector postponed, see Decisions log).
5. **Phone, APK and privacy.** Phone layouts; a signed release APK built by a GitHub Action; a fingerprint/PIN app lock and a separate journal lock; export to Obsidian Markdown (with ink images) and "download everything".

**Not now:** grouping sermons into series.

## Decisions log
- **Phase 1 → 2:** One Next.js app, two builds. On Vercel it is a normal Next build, so the server routes (`src/app/api/**/route.server.ts`, e.g. `/api/read-page`) run there with `ANTHROPIC_API_KEY`. The APK uses `CAPACITOR=1 next build` (`npm run build:app`), a static export that leaves the server routes out (via `pageExtensions`) and calls the web app at `NEXT_PUBLIC_API_BASE`. There are no dynamic route segments; routes use query params (`/note/?id=…`).
- **Phase 2:** AI reading requires sign-in (the server checks the Supabase token) so nobody else can spend the API key. Pages are rendered at 1 px = 1 page unit, so block boxes come back in page units. Web app: https://inkbrain-one.vercel.app (Vercel project `inkbrain`).
- Without Supabase env vars, or when signed out with sync off, notes are stored on the device in IndexedDB (`LocalStore`). When signed in, they go to Supabase (`SupabaseStore`). Both implement `NotesStore` in `src/lib/data/types.ts`. Notes made locally are not yet copied up after sign-in; this is a later task.
- Pen strokes made with the paper's default ink store `color: "ink"` (or `"accent"`), resolved per paper at draw time, so switching paper keeps the ink readable.
- Supabase project: `inkbrain` (region ap-southeast-1). The schema is in `supabase/migrations/`. The client uses the publishable key only.
- Capacitor 9 needs Node 24 (`.nvmrc`).
- Fonts are self-hosted through `@fontsource` (no Google Fonts CDN).

- **Phase 4:** "Ask your notes" finds relevant paragraphs with Postgres full-text search plus trigram matching, then Claude Sonnet 5.5 answers from those paragraphs only and cites them. pgvector embeddings are postponed, because they would need a separate embeddings provider and key; the `embeddings` table stays for later. Pages can be moved, zoomed and rotated for a comfortable writing angle. This is display only and never changes stroke data. The app is single-user: one password, which signs in to one Supabase account (`me@inkbrain.app`), with sign-ups turned off.

## Working rules
- Small PRs, one per phase or sub-feature, each with screenshots.
- Keep this file and `CLAUDE.md` up to date when decisions change.
- **Paper pass:** a new journal entry is one tall page (page 0, width 1000) that grows by 1414 units when a stroke ends within 600 units of the bottom. Older multi-page journals keep their stacked pages. Convert reads a tall page in 1000x1414 windows (120 overlap), one reader call per window with ink, merged in page units (`src/lib/journalLong.ts`).
