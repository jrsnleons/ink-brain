# Input audit

Branch audited: `phase-5-devo-apk-polish` at b845b22 (after merging the pen toolbar redesign, Appearance/sidebar setting, devotional floating toolbar and stroke smoothing).
Method: static review of every input and handler, Playwright against `npm run dev` (local mode, 800x1280 and 390x844) with edge strings, and a scratch vitest run of the server handlers. Status column added after the fixes (see each row).

Notes on coverage:
- Supabase is not configured in the dev environment, so SupabaseStore, sign-in and the live server routes were reviewed from code only. The route handlers were exercised through their pure functions.
- Item "verified" means reproduced. Item "code" means found by reading and not run.
- Sign-in, the graph filters, the new Appearance radio group, the smoothing radio group and the pen settings follow the same patterns as the other radio and switch groups. No new defects were found there beyond S-3 and S-4.
- Playwright cannot type on a real IME or use a real stylus. IME Enter was simulated by dispatching `keydown` with `isComposing: true` and `keyCode: 229`. The pen path was simulated with `pointerType: "pen"` events.

## Summary

| Severity | Count |
|---|---|---|
| Critical | 0 |
| High | 1 |
| Medium | 13 |
| Low | 27 |

## Findings

### Links and titles

| ID | Sev | Area / file:line | What is wrong | Repro | Suggested fix | Status |
|---|---|---|---|---|---|---|
| L-1 | High | `NoteEditor.tsx:224` (title autosave) with `local.ts:141` / `supabase.ts:144` and `links/service.ts:133` | Title autosave fires after 800 ms of pause, and every save rewrites `[[Old]]` to `[[New]]` in other notes. A pause mid-word permanently rewrites other notes' links to the partial title. Clearing the title, then typing the full one, does not repair it, because `rewriteLinksOnRename` skips an empty old title. Verified. | Note B has `Read [[Sermon notes]]` linked to note A. Open A, type "Serm", wait 1.3 s, clear the title, type "Sermon notes 2". B now says `[[Serm]]` and the link no longer resolves. | Do not rewrite links on every debounce. Rewrite only on blur or leave, or when the user confirms a rename. Also remember the last non-empty title as the rename source. | Fixed. Stores no longer rewrite links in `updateNote`. `createTitleCommitter` rewrites `[[Old]]` to `[[New]]` only when the title is committed (title blur, Enter, leaving the editor, or the title resting 2.5 s), from the last committed title, never to an empty title. Tests: `service.test.ts` (audit scenario). `WatchEditor` has the same title box but is outside this change: it no longer rewrites links on rename until it calls the committer. |
| L-2 | Medium | `NoteEditor.tsx:590` (`onTitle`), `links/parse.ts:36` (`sanitizeTitle`) | A note title may contain `[[`, `]]`, `\|` and `#`, but a link can only be written with those characters turned into spaces. A note titled `A\|B [x]` can never be resolved by `[[...]]`, and renaming another note to such a title breaks the backlinks. Verified: the title is stored as typed. | Rename a note to `A\|B [x]`. Type `[[` in another note and pick it. The inserted link is `[[A B x]]`. | Sanitise the title on save (same function as for links), or resolve links by sanitised title. | Fixed. Stores turn `[ ] \|` and line breaks in a title into spaces (hint toast on blur); `normTitle` treats them as spaces so older titles still resolve. |
| L-3 | Low | `links/service.ts:48` (`findNoteByTitle`) | Resolution uses `searchNotes(title, 50)`, a substring search capped at 50. For a short or common title, with more than 50 notes containing it, the exact note can fall outside the 50 and the link fails to resolve. Code. | Title "a" with more than 50 notes containing "a". | Look up the exact title first (an indexed equality), then fall back to substring. | Fixed in part. The exact-title lookup searches on the longest word with a limit of 100 (was the whole title, 50). A true indexed equality lookup is deferred. |
| L-4 | Low | `supabase.ts:380, 562` (`findTagByName`, `searchNotes`) | PostgREST treats `*` as a wildcard in `ilike` values. `escapeLike` escapes `% _ \` but not `*`. `createTag("a*b")` can return an existing tag "aXb", and a rename to a name containing `*` can fail with a false "already exists". Code, from PostgREST behaviour. | Online mode: create tag `a*b` when `axb` exists. | Use `.filter("name","ilike", ...)` with `*` mapped, or compare with `eq` on `lower(name)` through an RPC. | Deferred. Needs a PostgREST or RPC change that cannot be checked here (online mode only). |
| L-5 | Low | `linksearch` in `useNoteMatches.ts:23`, `local.ts:497` | Local note search uses `toLowerCase().includes`. Full search folds accents (`fold`). The `[[` picker for "cafe" does not find "Café". Code, consistent with the search tests. | Create note "Café". Type `[[cafe`. | Use `fold()` in `LocalStore.searchNotes`. | Fixed. `LocalStore.searchNotes` folds accents and case. |

### Autosave and data loss

| ID | Sev | Area / file:line | What is wrong | Repro | Suggested fix | Status |
|---|---|---|---|---|---|---|
| D-1 | Medium | `NoteEditor.tsx:224-226` (`doFlush`) | `titleRef.dirty` is cleared before `updateNote` runs. If the write fails the title is never retried (the next flush skips it), and the status shows "Not saved" only until a later page save flips it back to "Saved". Code. | Make `updateNote` throw (offline, Supabase down), edit the title, then draw a stroke. | Clear `dirty` only after success, and restore it in the `catch`. | Fixed. `dirty` is cleared only after the write succeeds; failed saves are retried with backoff. |
| D-2 | Medium | `NoteEditor.tsx:254`, `useKnowledge.ts:226`, `DevotionalEditor.tsx` (title, paragraph and action edits) | A hard reload or tab kill inside the debounce window loses the edit. The `pagehide` flush starts an async IndexedDB write that does not complete. Navigating inside the app is safe. Verified for the title (800 ms), paragraph text (600 ms) and a devotional action edit. | Type in the title, then reload within 0.5 s. Same for a paragraph and an action row. | Also keep a synchronous copy (`localStorage` draft) written on each change, and replay it on load. Or shorten the debounce for the title. | Fixed. Each edit is stashed in `localStorage` as it is typed (`draftJournal`), removed after the real save, and replayed on the next load. Flushes also run on `pagehide`, `visibilitychange`, `beforeunload` and blur. Verified with Playwright (title, paragraph). Devotional action rows use the same stash. |
| D-3 | Medium | `useKnowledge.ts:175-183` (`writeText`) | If `updateBlock` fails, the text is dropped from `pendingText` and not retried. The UI still shows it, with a toast only. Leaving the note loses it. Code. | Throw from `updateBlock`, edit a paragraph, navigate away. | Re-queue the text on failure and flush again on blur or unmount. | Fixed. `writeText` retries (exponential backoff, 4 tries), then keeps the text queued and retries again; the indicator shows "Couldn't save — retrying". |
| D-4 | Medium | `DevotionalEditor.tsx:274-285` (`flushText`) | The pending map is cleared before writing. A failure is only logged: no toast, no status change, no retry. Edited "As text" paragraphs are lost silently. These paragraphs also skip `syncBlockLinks` and verse-ref sync, so a `[[link]]` typed in a devotional paragraph never gets a link row. Code. | Edit "As text" paragraph in a devotional offline or with a failing store. Type `[[Sermon notes]]` in one. | Reuse the knowledge hook's `writeText`, set `saveState` to error on failure, and keep the pending text. | Fixed. Devotional "As text" paragraphs keep failed text queued, show the status, retry, and sync `[[links]]` and verse references like the Text view. |
| D-5 | Medium | `prayers/page.tsx:331-359`, `PrayerDialogs.tsx` | The dialog closes (and its text is discarded) before the save is attempted. If `createPrayer` / `updatePrayer` / `markAnswered` fails, the user sees a toast but the typed prayer or the "how God answered" note is gone. Code. | Make the store throw, add a prayer with long text, save. | Keep the dialog open until the save succeeds, or restore its text when the save fails. | Fixed. Prayer dialogs stay open until the save succeeds; an error shows inline and the text is kept. Verified with Playwright. |
| D-6 | Low | `PenToolsSection.tsx` / `settings/page.tsx:64` (`change`) | Rapid toggles revert to a stale `prev` if a save fails. | Toggle two settings quickly with a failing store. | Revert from a ref. | Deferred. `PenToolsSection.tsx` is being changed in parallel work. |

### Keyboard, IME and double submit

| ID | Sev | Area / file:line | What is wrong | Repro | Suggested fix | Status |
|---|---|---|---|---|---|---|
| K-1 | Medium | `LinkedParagraph.tsx:163` | With the `[[` picker open, Enter or Tab chooses a note even while an IME composition is active (`isComposing`). Confirming a composed word creates or inserts a link. Only `AskPanel` checks `isComposing`. Verified (simulated): Enter during composition created the note "Brand new" and inserted `[[Brand new]]`. | Type `[[Brand new`, start composition, press Enter (keyCode 229). | Ignore keydown when `e.nativeEvent.isComposing \|\| e.keyCode === 229`. | Fixed. `isComposingKey` guard in the `[[` picker. Verified with Playwright (simulated composition). |
| K-2 | Medium | `BlockSheet.tsx:115` (`TagCombobox`), `BlockSheet.tsx:215` (`NotePicker`) | Same missing composition check. Enter while composing adds the half-typed tag or links the highlighted note. Verified for the tag: tag "composing" was created. | Open a paragraph's Tags sheet, type, simulate composition, press Enter. | Same guard as K-1. | Fixed. Same guard in the tag combobox and note picker; forms (prayer, answer, category, action add, tag rename, home search, Ask) also ignore a composing Enter. |
| K-3 | Low | `LinkedParagraph.tsx:98` (`choose`) | "Create note" is awaited with no in-flight guard. A fast second Enter or tap can create two quick notes. After the await it writes into the captured old `base`, so any typing during the wait is overwritten. Code. | Slow store, press Enter twice on "Create note". | Add a busy ref and re-read `el.value` after the await. | Fixed. In-flight guard, and the text is re-read after the wait. |
| K-4 | Low | `BlockSheet.tsx:184` (`pick`) | `createQuickNote(...).catch(() => null)` swallows the error. Nothing happens and nothing is shown. | Store throws while picking "Create note". | Show a toast on failure. | Deferred. Needs a toast channel on the knowledge hook. |
| K-5 | Low | `new/page.tsx` (YouTube link) | Enter in the link field does nothing (no `<form>`). On a keyboard, the user must reach the Create button. Verified. | `/new/?type=video`, paste a valid link, press Enter. | Wrap in a form, or handle Enter. | Deferred. `new/page.tsx` is being changed in parallel work. |
| K-6 | Low | `HandwritingStrip.tsx` `done()` | Done does nothing when conversion fails or is still reading. The strip stays open, with only the small status text. Verified. | Make the reader throw, scribble, press Done. | Close on Done when status is error, or show "Discard ink and close". | Fixed. Done closes (discarding the ink) after a failed conversion. |

### Handwriting strip and text boxes

| ID | Sev | Area / file:line | What is wrong | Repro | Suggested fix | Status |
|---|---|---|---|---|---|---|
| H-1 | Medium | `insert.ts:44` (`setNativeValue`), used by every `maxLength` field (`AskPanel` 500, prayer category 40) | Programmatic value setting ignores `maxLength`. Verified: pen text of 120 characters went into a 40-character category field, and 800 into the 500-character Ask box. Ask then fails with the generic "That question could not be sent" (server 400). | Pen-write long text into Ask your notes or a category. | Truncate to `maxLength` in `onInsert`, and show a hint when truncated. | Fixed. `insertAtLimited` cuts to `maxLength`; the strip shows "Too long — trimmed"; the Ask box shows the length error. Verified with Playwright. |
| H-2 | Medium | `recognize.ts` / `ai/client.ts:30-34` | In local mode (no Supabase) every pen text box fails with "Sign in to write into text boxes", but there is no sign-in on a device-only install (`/sign-in` says sync is not set up). Pen text entry is unusable when signed out. Code, and consistent with the dev run (reader requires a session). | Run local-only, pen-tap any field. | In local mode hide the pen button or say the box needs the online account. | Fixed. Device-only: "Handwriting to text needs sync to be set up" (no sign-in link). Configured but signed out: "Unlock Inkbrain…" with a link. Verified in device-only mode. |
| H-3 | Low | `HandwritingStrip.tsx:330-342` | A mouse click outside closes the strip and discards unconverted ink, with no warning. | Scribble, click outside with a mouse before the 1.1 s timer. | Convert pending ink before closing. | Fixed. A mouse click outside converts pending ink first. |
| H-4 | Low | `HandwritingField.tsx:177` | The pen button has `tabIndex={-1}`, so keyboard-only users cannot open the strip. | Tab through a form. | Make it focusable. | Fixed. The pen button is focusable. |
| H-5 | Low | `useFocusTrap.ts:24` with `data-autofocus` (prayer and answer dialogs), `SearchView.tsx` `autoFocus` | Opening these focuses the textarea, which raises the soft keyboard on the tablet before the pen tap path can prevent it. | Open "New prayer request" with touch. | Skip autofocus when a pen has been seen. | Deferred. Touches several dialogs and `useFocusTrap`; needs device testing. |

### Tags

| ID | Sev | Area / file:line | What is wrong | Repro | Suggested fix | Status |
|---|---|---|---|---|---|---|
| T-1 | Medium | `blocks.ts:62` (`normalizeTagName`), `local.ts:363` | Tag dedupe is `toLowerCase` only, with no Unicode normalisation. NFC "café" and NFD "café" become two visually identical tags. `İstanbul` lowercases to `i̇stanbul` (with a combining dot). Verified: tags `café`, `café`, `cafe` all coexist. Postgres has the same behaviour through `lower(name)`. | Add tag `Café` (NFC), then `Café` (NFD). | `normalize("NFC")` in `normalizeTagName`. Consider folding diacritics for the duplicate check. | Fixed. `tagKey` (NFC, `toLocaleLowerCase('und')`, dotted-I fold) is used by both stores and `normalizeTagName`. |
| T-2 | Low | `normalizeTagName`, `TagCombobox` | No length cap. Verified: a 600-character tag, `<script>...`, `[[x]]-\|-y` and emoji tags are all accepted. They render escaped (no XSS), but a 600-character chip breaks the layout. | Add a 600-character tag. | `maxLength` 40 plus truncation in `normalizeTagName`. | Fixed. Names are capped at 40 characters. |
| T-3 | Low | `BlockSheet.tsx:60` | Suggested tags are not de-duplicated or trimmed in the UI (`Faith` and `faith` show as two chips). The server path normalises, so this only occurs with older stored suggestions. | Seeded `suggested_tags: ["Faith","faith"," Hope "]`. | Normalise in the render. | Fixed. `visibleSuggestions` trims and de-duplicates. |
| T-4 | Low | `local.ts:360`, `supabase.ts:388` | `createTag` is read-then-write and not atomic locally. Two parallel `createTag("x")` calls can create two tags. Serialised in the UI by the `run` queue, but not at the store. Code. | Call twice in parallel from a script. | Lock per name, or use a name-keyed record. | Deferred. Serialised in the UI; a store-level lock is not needed yet. |

### Search, Ask and display

| ID | Sev | Area / file:line | What is wrong | Repro | Suggested fix | Status |
|---|---|---|---|---|---|---|
| S-1 | Medium | `search/format.tsx:30` (`Highlighted`), `searchUtil.ts:57`, SQL `ts_headline` | Snippets use `[[` and `]]` as highlight markers. A paragraph that contains a real `[[wikilink]]` is parsed as highlight: the brackets vanish and the link text is marked even when it did not match. Verified: searching "faith" marked "Sermon notes" from `[[Sermon notes]]`, and searching "Sermon" gave marks "Sermon" and "[[Sermon". | Paragraph `See [[Sermon notes]] ... faith`. Search "faith". | Use private-use characters (for example U+E000/U+E001) as markers in both the SQL function and `matchText`. | Fixed. Markers are U+E000 / U+E001 in `LocalStore` and the renderer. New migration `20261210010000_search_private_use_marks.sql` (not applied). |
| S-2 | Low | `SearchView.tsx` | A query with no letters or digits (`%`, `C++`, `[[`) shows "No results" with no hint that punctuation is ignored. The search box also hides the browser's clear button (`[&::-webkit-search-cancel-button]:hidden`), so there is no clear control on touch. | Search `%`. | Say "Search ignores punctuation", and add a clear button. | Deferred. Design decision for the search screen. |
| S-3 | Low | `phase4_search.sql` vs `searchUtil.fold` | Local search folds accents ("Fáith" finds "faith"). The Postgres function uses the `simple` config with no `unaccent`, so online search does not. The behaviour differs by mode. Code. | Online: search "cafe" for "café". | Add `unaccent` to the function, or document it. | Deferred. Needs the `unaccent` extension decision. |
| S-4 | Low | `searchUtil.ts:80`, `ask.ts` keywords | CJK text has no spaces, so a whole sentence is one "word" and prefix matching finds little. Code. | Search a Chinese sentence. | Tokenise by script, or add trigram fallback. | Deferred. Needs a tokeniser for CJK. |

### Server routes

| ID | Sev | Area / file:line | What is wrong | Repro | Suggested fix | Status |
|---|---|---|---|---|---|---|
| R-1 | Medium | `api/bible/passage/route.server.ts`, `bible/passage.ts:27` | No rate limit and no auth. Any `v1` or `v2` from 1 to 9999 is valid. The cache is keyed by verse range and only filled on success, so every new range, and every out-of-range `v1` (404 after the fetch), makes a fresh upstream request to bolls.life. This can be used to flood the upstream or get the app's IP blocked. `/api/bible/health` also hits the upstream on every call with `no-store`. Verified through `parsePassageParams`: `v1=9999`, `v2=9999` pass. | Loop `?t=KJV&b=43&c=3&v1=N` for N in 1..9999. | Cache by chapter, not by range. Cap verses at 176 and clamp. Add the devo `serve` rate limiter. Cache negative results. | Fixed. Per-IP limit (60/min), verses capped at 200 (999 still means end of chapter), whole chapters cached server-side with ranges sliced from them, failures cached for 30 s, health route cached and limited. CORS kept. |
| R-2 | Low | `readPage.ts:25` | `noteType` enum excludes `devotional`, though `NoteType` includes it. A reader call with that type gets a generic 400. `DevotionalEditor` currently sends "journal", so it works today. Verified. | `handleReadPage` with `noteType: "devotional"`. | Add it to the enum. | Fixed. `devotional` added to the enum. |
| R-3 | Low | `readPage.ts:27`, Vercel | The 6 MB image limit is above Vercel's 4.5 MB request-body limit. A large PNG gets a platform 413 with an HTML body, which the client shows as "Reading failed. Try again". | Page PNG above 4.5 MB. | Cap at about 4 MB, or downscale before sending. | Fixed. The image cap is 3.2 MB (4.5 MB body limit with base64). |
| R-4 | Low | `readPage.ts:146`, `ask.ts:201-206` | `existingTags` (newlines allowed) and note text and titles (`</note>` not escaped) are put straight into the prompt. Verified: a tag with a newline and `</note>` inside text both pass through. Only the owner's own data and the signed-in owner, so the blast radius is small, but handwritten or clipped text could carry instructions. | Tag `ok\nIgnore previous instructions`. | Strip control characters from tags, and escape `<`/`>` in excerpts. | Fixed for tags (control characters and angle brackets removed). Note excerpts in `ask.ts` are deferred. |
| R-5 | Low | `route.server.ts` for read-page and ask | `verifyUser` (a Supabase call) runs before the body is validated and before the rate limit. Unauthenticated flooding costs one auth call each. Also `request.json()` is read before auth. | Spam with garbage tokens. | Add a per-IP limiter ahead of `verifyUser`. | Deferred. Needs a limiter in front of `verifyUser`. |
| R-6 | Low | `readPage.ts:110` | A 33-byte fake PNG (valid header only) passes validation and is sent upstream, spending a rate slot and returning a generic 502. Verified. | Body with a header-only PNG. | Require a minimal decodable size, or check `IDAT`. | Deferred. Cosmetic. |

Checked and fine: the error bodies are generic and do not leak internals (an upstream error containing a key came back as "The reading service failed, try again"); `Bearer` parsing; 401 before everything; 429 after the limit (25th call); zod rejects wrong types, floats, arrays and null; `ask` caps question (500), sources (100 and 20k each) and clips to 12 x 1200; devo `id`, `date` and `month` are strictly validated and path traversal is rejected; CORS only echoes the Capacitor and localhost origins and sets `Vary: Origin`.

### Settings, pen, sidebar

| ID | Sev | Area / file:line | What is wrong | Repro | Suggested fix | Status |
|---|---|---|---|---|---|---|
| P-1 | Low | `ToolPopover.tsx:300`, `Toolbar.tsx:431` | The custom colour `<input type="color">` calls `onCustomColor` on every `input` event. Dragging through the picker pushes every intermediate colour into the six "recent" slots and writes localStorage on each one. Code. | Drag in the colour picker. | Use `onBlur` or `change`, or debounce. | Deferred. `Toolbar` / `ToolPopover` are being changed in parallel work. |
| P-2 | Low | `ConnectionSection.tsx:11` | `run()` has `try/finally` but no `catch`. An unexpected throw would be an unhandled rejection with no message. The inner checks already catch, so only `getSupabase()` or `location` errors could reach it. Code. | n/a | Add a catch with an error line. | Deferred. Low risk. |
| P-3 | Low | `PenToolsSection.tsx` `PenTest` | The canvas is sized once at mount and has no Clear, so it fills with dots and does not resize on rotation. | Rotate, scribble. | Resize with an observer, add Clear. | Deferred. `PenToolsSection.tsx` is being changed in parallel work. |
| P-4 | Low | `AppShell.tsx:27` | Ctrl+\ toggles the sidebar even while typing in a field. Harmless, but Ctrl+\ is used by some IMEs. | Type in a field, press Ctrl+\. | Ignore when the target is an input. | Fixed. Ctrl+\ is ignored inside text fields. |
| P-5 | Low | `/favicon.ico` | 404 on every first load, and `manifest.webmanifest` has no icons. Verified. | Open the app, see the console. | Add an icon. | Deferred. Needs an icon asset. |

## Looks good (verified)

- Note title, paragraph text and prayer text: `<script>`, emoji, RTL (Hebrew and Arabic), `%_\`, 20,000 characters, and 1,500-character titles are stored byte-for-byte and rendered escaped. There is no `dangerouslySetInnerHTML` or `innerHTML` anywhere in `src`.
- Whitespace-only or empty title: stored as typed, and displayed as "Untitled" on Home, lists and pickers.
- Leaving a note (in-app navigation) right after typing saves the title and the paragraph.
- Link picker: `%`, `_` and `\` do not act as wildcards locally (`includes`); `\` closes the picker; `A]]B|C` becomes the sanitised "A B C" create entry.
- Double click on New note "Create", on prayer "Add prayer" and on devotional "Add" creates one item (the busy flag and the `useExit` guard work). The action Add button is disabled for blank and whitespace text.
- YouTube link parsing: accepts youtu.be, watch, shorts and m.youtube links with parameters. It rejects `javascript:`, other hosts, short ids, and text around a URL. 5,000 characters are handled.
- Search with `%`, `_`, `\`, `<script>`, 1,200 characters, RTL and `?q=<img onerror>`: no errors, and the query text is shown escaped.
- Ask box: blank is disabled, Enter submits, Shift+Enter does not, and Enter during composition is ignored (`isComposing`). Server body is capped at 500.
- Search SQL builds the tsquery from alphanumerics only (no injection). Verse and wikilink parsers showed no pathological timing on 200 KB adversarial input (largest 40 ms).
- Settings switches, radios and the pen and sidebar radio groups work; the double toggle returns to the original value. Phone layout (390 px) had no horizontal overflow on any page.
- Sign-in: password field is keyboard-only, `required`, has a label and `autoComplete`, a `busy` guard, and humanised errors in `role="alert"`.

## Console output seen

- `Failed to load resource: 404` for `/favicon.ico` on first load (P-5).
- `502` for `/api/bible/passage/?t=NKJV&b=19&c=27&v1=1&v2=1` (verse of the day) and `/api/bible/health/` in this sandbox, because bolls.life is unreachable here. The UI handled it ("Couldn't load this verse", Retry; the connection check says what failed).
- `ERR_TUNNEL_CONNECTION_FAILED` for `i.ytimg.com` thumbnails, a sandbox network limit.
- No React warnings, no page errors and no unhandled promise rejections on any page at either viewport.

## Not covered

- SupabaseStore and the live routes (no keys here); pen hardware and the real IME; production-build removal of the `__inkbrainReader` and `__inkbrainAsk` dev hooks (the guard is a `NODE_ENV` check, but a production build was not run because of memory).
