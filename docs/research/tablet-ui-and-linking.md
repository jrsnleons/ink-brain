# Tablet pen UI and Obsidian-style linking: research and recommendation

Target: HUAWEI MatePad Mini (8.8", 2560x1600, ~340 ppi), M-Pencil, WebView at DPR 2 (CSS ~1280x800 landscape, ~800x1280 portrait; maybe 1205x753). Chrome stays AMOLED black.
Evidence levels: **[doc]** official page seen in search results, **[user]** forum or press, **[inferred]** my reasoning, **[unverified]** could not be confirmed (several vendor sites, e.g. support.goodnotes.com and Huawei Notes pages, gave only snippets or were not reachable from this session).

## (a) Pen-tool patterns across apps

| App | Toolbar | Thickness | Presets / memory | Eraser | Pencil/pen shortcuts |
|---|---|---|---|---|---|
| GoodNotes 6 | Top bar (movable to bottom/sides), tools + undo/redo | Tap the selected pen again to open its settings with a **thickness slider** [doc][user]; users complained that 3 thickness dots on the bar were removed [user] | Several pen presets on the bar, each remembers colour + thickness [doc] | Stroke / partial, size slider [unverified] | Double-tap: switch to eraser or last tool (configurable by OS); Pencil Pro squeeze palette with thickness [doc] |
| Notability | Top bar, tool dock, customisable | Tap the selected tool to see size/colour options [unverified detail] | Favourite pen presets [unverified] | "Auto-deselect eraser" returns to the last tool after erasing [doc] | Double-tap action set in Settings > Apple Pencil [doc] |
| Samsung Notes | Floating/anchored writing toolbar, can be toggled [doc] | Tap the pen icon: type, **thickness slider**, colour [doc] | Per pen type | **Stroke eraser** vs **area eraser** + size slider on the adjustment bar [doc] | Hold S Pen button while hovering = eraser, release = back to the previous tool [doc] |
| Huawei Notes / M-Pencil | Not verified in detail | Not verified | Not verified | Not verified | Double-tap the lower half of an M-Pencil 2 opens a shortcut menu (OS feature, Settings > Accessibility) [doc] |
| Nebo | Top bar; floating palette on Pencil double-tap/squeeze | **6 thickness choices** under the pen styles; eraser and highlighter also have thickness choices [doc] | Palette is quick, not a slider | Eraser with chosen thickness; handwriting-aware scratch-out | Palette via double-tap/squeeze [doc] |
| OneNote | Draw tab ribbon | Pen drop-down: **5 thicknesses 0.25 mm to 3.5 mm**, +/- buttons [doc] | Pen gallery of 3-5 pens | Stroke / point / lasso | Pencil button eraser [unverified] |
| Apple Notes | Bottom or floating Markup palette | Tap the active tool again: line weight (preset swatches) and opacity slider [doc] | Tools remember settings | **Pixel** and **object** eraser, tap eraser again to switch [doc] | Double-tap: toggle to eraser, last tool or colour palette (OS setting) [doc] |
| Noteshelf | Top bar | [unverified] | [unverified] | [unverified] | [unverified] |

Patterns that repeat:
- **Tap the active tool again to open its settings.** This is the near-universal way to get thickness and colour. No toolbar shows everything at once.
- **Thickness is a slider, a short row of presets (3-6), or both.** OneNote and Nebo use 5-6 presets, Samsung and GoodNotes have sliders. Presets are what people want at the point of writing, sliders are for fine tuning.
- **A live stroke preview** (a short line in the current colour and width) sits next to the slider in every app that has one [inferred from screenshots, not documented].
- **Per-tool memory is standard.** Each pen/highlighter keeps its own colour and width. Switching tool does not change the other tool's settings.
- **Rotation is not part of the writing canvas.** I found no mainstream notes app that offers free canvas rotation. Pinch zoom and two-finger pan are the convention (GoodNotes, Notability, Samsung Notes behave this way [unverified in docs, widely observed]). Rotation exists only for rulers/protractors (Apple Notes ruler, two-finger rotate [doc]) and for selected objects.
- **Eraser has two modes:** whole stroke vs partial/pixel, plus a size for partial.
- **Undo/redo** sit at the toolbar edge nearest the thumb, always visible. Many apps also support two-finger tap = undo.

## (b) Findings for an 8.8" tablet

1. **Target sizes.** Material says 48dp (~9 mm) with 8dp gaps [doc: Google accessibility help]; Apple quotes 44pt [user, secondary]. WCAG 2.2 AA minimum is 24x24 CSS px for fine pointers (mouse, stylus) [doc: W3C]. The project rule is already >=44px, so keep **44 px for finger-reachable controls and never below 36 px**, with 8 px gaps. Pen-only controls (slider thumb while the pen is held) can be a little smaller, but the slider thumb should still be 28-32 px with a 44 px hit area.
2. **Reach.** The device is held with one hand while the other writes. [inferred] The thumbs reach about the outer 120-160 px of the left and right edges in landscape, and the bottom corners in portrait. Put frequently used, low-precision controls (undo, tool switch) on the **non-writing-hand edge**, and put nothing in the middle top where the writing hand crosses.
3. **iPad mini proxy.** GoodNotes and Notability both keep the toolbar in one row on mini screens and hide secondary options behind the tap-again popover [inferred from the above]. An 8.8" 16:10 screen has ~800 px of portrait width, so one row of ~9 items at 44 px fits, but not tools + colours + thickness at once.
4. **Maximise the page.** Auto-hide chrome while writing is a common request, and Apple's palette can be moved or minimised [doc]. A written line should never sit under a toolbar.
5. **Palm rejection** is mainly done by the OS plus pen-only mode. Keep the existing "Pen only" toggle and make it the default.
6. **Stylus buttons in a WebView.** Pointer Events define eraser contact as `buttons & 32` and the barrel button as `buttons & 2` [doc: MDN/W3C threads], but browsers differ and I found **nothing confirming that Android WebView reports M-Pencil buttons or double-tap** [unverified]. Huawei's double-tap is an OS-level shortcut menu [doc] and is not delivered to apps. Test on the device before designing around it.

## (c) Recommended design for the MatePad Mini

### Toolbar
Keep the current floating, pill style in AMOLED black (`#000`, border `#262626`), but make the layout adaptive.

**Landscape (1280x800).** A vertical strip, **56 px wide**, on the edge opposite the writing hand (default left for right-handers, setting to flip), floating 12 px from the edge and vertically centred. Order top to bottom: Undo, Redo (44x44 each), divider, Pen, Highlighter, Eraser, Lasso (44x44), divider, **colour dot** (shows the current colour; 44x44), **thickness dot** (shows the current width), divider, Paper, Pen-only. Total about 11 x 48 = 530 px, which fits in 800 px with 12 px gaps. Writing area loses 68 px of 1280 only while the strip is shown.

**Portrait (800x1280).** A horizontal pill, **52 px high**, bottom centre, 12 px above the edge and above the Android gesture bar. Same order left to right: Undo, Redo, Pen, Highlighter, Eraser, Lasso, Colour, Thickness, Paper, Pen-only (10 items x 48 = 480 px, max width 720 px). Bottom keeps it under the non-writing thumb.

**Popover** (opened by tapping the active tool, or the colour/thickness dot): 300 px wide in landscape beside the strip, 360 px wide above the pill in portrait, `#0A0A0A`, 16 px radius, 12 px padding.

### Thickness slider spec
- **Range in page units** (1000 units ~ 148 mm, so 1 unit ~ 0.15 mm on paper, ~0.8 CSS px on screen at fit-width zoom):
  - Pen: **0.6 to 8.0**, default 1.6 (current "Fine"). That is ~0.09 mm to ~1.2 mm.
  - Highlighter: **8 to 48**, default 18.
  - Eraser (partial/area): **6 to 60**, default 18.
- **Scale: logarithmic** (position = ln(v/min)/ln(max/min)), so the thin end, where small differences matter, gets enough travel. Snap/step: pen 0.1 below 3, 0.25 above 3 (round the value after the log mapping), highlighter and eraser 1.
- **Control:** horizontal slider, 240 px track in the popover, 32 px thumb (44 px hit area), value label "1.6" (and mm on paper shown in the popover subtitle). Tapping the track jumps; the pen works as well as a finger.
- **Live preview:** a 240x56 px swatch above the slider, paper-coloured, drawing an S-curve in the current colour at the real on-screen width (page units x current zoom), so thin pens are not exaggerated. The thickness dot in the toolbar shows a filled circle scaled to the width (max 22 px).
- **Presets:** 5 dots under the slider (pen 0.8, 1.2, 1.6, 2.4, 3.6; highlighter 12, 18, 28), long-press a dot to overwrite it with the current value (my suggestion; Nebo and OneNote use 5-6 presets). The existing 5 pen sizes map straight onto this.
- **Per-tool memory:** each of pen, highlighter and eraser keeps its own width and colour; saved per device in local storage and survives restarts. Stroke data keeps the stored `size`, so old notes are unchanged.
- **Pressure:** the slider sets the *maximum* width; pressure thins from there (as render.ts does today). Keep the 0.5-unit floor so light pressure never vanishes.

### Colour row
Per paper, show **6 swatches** of 32 px (44 px hit) in one row (ink, accent, and four fixed colours that stay readable on all papers), plus a "+" for a custom picker (hue strip + brightness, 280x40). Highlighter gets 5 swatches. The default ink keeps `color: "ink"` so paper switches stay readable, as in PLAN.md.

### Eraser options
Two modes as a segmented control in the popover: **Stroke** (default, whole stroke) and **Area** (partial). Area eraser has the size slider above. When the stylus switches to eraser temporarily, return to the previous tool after lift (Notability's auto-deselect [doc]). Show a ring cursor at the real size when hovering (M-Pencil hover where available).

### Gestures to keep
- Two-finger pan and pinch zoom (zoom 0.5x to 4x, anchored at the pinch midpoint). Double-tap with two fingers = undo (optional, later).
- **Remove rotation entirely:** delete the `freeRotate` / `allowRotate` / `onAllowRotate` code path and the `rotate` field in the saved view, and ignore the angle in old saved views. Strokes already never store rotation (display only), so no data migration is needed.
- One finger scrolls (when pen-only is on); pen always draws.

### Auto-hide / focus
After 3 s of continuous pen drawing the toolbar fades to a 28 px edge handle (opacity .0 to a 4 px sliver); it returns when a finger touches the handle, the pen lifts for >1.5 s near the edge, or on a one-finger tap in the margin. Popovers close on first stroke. The existing journal focus mode hides everything.

### Stylus buttons
- **Feasible to try:** read `e.buttons & 2` (barrel) and `e.buttons & 32` (eraser end) on `pointerdown`; if the device reports them, map barrel = temporary eraser, eraser end = eraser. Gate this behind a "Stylus button" setting and a first-run test screen.
- **Not feasible:** the M-Pencil double-tap and any hover "air" menus are OS features, not delivered to the WebView [unverified but likely]. Offer an in-app equivalent instead: a two-finger tap or a tap on the active tool cycles pen/last tool.

## (d) Obsidian-style linking for Inkbrain

### What Obsidian does (reference) [doc: Obsidian Help]
- `[[Note]]`, `[[Note|alias]]`, `[[Note#Heading]]`, `[[Note#^block-id]]`; typing `[[` opens an autocomplete of note names, `#` completes headings, `^` completes blocks. Markdown-style links are also supported.
- Links to a missing note appear as unresolved; clicking creates the note.
- Backlinks pane: **Linked mentions** (explicit links) and **Unlinked mentions** (plain text matching the note's name or aliases, with a button to convert to a link).
- **Outgoing links** pane lists links and unresolved links from the current note.
- Hover preview of a linked note with Ctrl/Cmd (not available on touch).
- **Graph view:** global graph, and a **local graph** with a depth slider for the current note [doc].
- Handwriting apps: GoodNotes links only to pages or notebooks, **not to handwritten text**, and not to a spot on a page [doc]; users keep asking for it [user]. So AI recognition gives Inkbrain a real advantage.

### Mapping to Inkbrain
Data: the existing `links` table (block to note or block to block). Resolution is by note title (case-insensitive) or alias.

**MVP**
1. **Text view `[[` picker.** Typing `[[` shows a list of up to 6 note titles filtered as you type (recent notes first), 44 px rows, above the keyboard. Enter or tap inserts `[[Title]]` and stores a link on the block. `|` starts the alias. Choosing "Create 'xyz'" at the bottom makes a new empty note.
2. **Written links.** If handwriting recognition returns `[[Title]]` in a block, AI **suggests** a link chip ("Link to 'Title'?") under the block; nothing is saved until the user accepts (CLAUDE.md rule). Unmatched titles show "Create note 'Title'?" as a suggestion.
3. **Link from selection.** In ink view, lasso a region and choose **Link** in the lasso menu: the same picker opens; the link attaches to that block (the ink is not changed). Linked blocks get a small 6 px accent dot at the block's margin, tap = open the target.
4. **Tap to follow.** In text view, links are accent-coloured. A tap opens the note; a long press shows a 320x180 px preview card (touch replacement for hover). Unresolved links are dashed and a tap offers "Create note".
5. **Backlinks section** at the bottom of every note: "Linked mentions (n)", each row shows the source note title and the block's text, tap = jump to that block. Collapsed by default when empty.

**Later**
6. **Unlinked mentions:** the same section, found with full-text search on the title and aliases, with a "Link" button per row (user accepts each).
7. **Aliases** in note settings, used by the picker and by mention matching.
8. **Heading/block links** (`[[Note#Heading]]`, `[[Note^…]]`) once notes have headings and stable block IDs.
9. **Outgoing links** list in the note's info sheet, with unresolved items marked.
10. **Local graph** (depth 1-2, tablet-friendly, tap a node to open), then a global graph. The graph is a nice-to-have on an 8.8" screen, so it is last.
11. **Obsidian export** writes `[[...]]` in the exported Markdown (already planned in Phase 5).

## Sources
- GoodNotes pen tool help (search snippets): https://support.goodnotes.com/hc/en-us/articles/7353756785679-Write-and-customize-ink-with-the-Pen-tool
- GoodNotes feedback, thickness selections: https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes/suggestions/46371394-re-add-3-pen-thickness-selections-on-the-toolbar
- GoodNotes Apple Pencil Pro: https://www.goodnotes.com/blog/apple-pencil-pro-features
- GoodNotes links: https://support.goodnotes.com/hc/en-us/articles/7353743248143-Connect-your-notes-with-Links
- Notability Apple Pencil: https://intercom.help/notability/*/articles/16300204
- Samsung Notes and S Pen: https://www.samsung.com/us/support/answer/ANS10003634
- Huawei M-Pencil features: https://consumer.huawei.com/en/support/content/en-us15819784
- Nebo erase/undo: https://help.myscript.com/nebo/edit-content/erase-and-undo-redo
- Nebo palette: https://app-support.myscript.com/support/solutions/articles/16000195837-squeeze-or-double-tap-palette-tool-using-apple-pencil
- OneNote pen thickness: https://support.microsoft.com/en-us/office/change-the-pen-color-or-thickness-in-microsoft-onenote-44f7d2df-b3ff-44a1-8a85-6f686afa2ed6
- Apple Notes drawing: https://support.apple.com/108919
- Apple Pencil HIG: https://developer.apple.com/design/human-interface-guidelines/apple-pencil-and-scribble
- Pointer events (MDN): https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events
- Pointer eraser discussion: https://lists.w3.org/Archives/Public/public-pointer-events/2016JulSep/0281.html
- Touch target size (Google): https://support.google.com/accessibility/android/answer/7101858
- WCAG target size: https://w3.org/WAI/WCAG21/Understanding/target-size
- Obsidian internal links: https://obsidian.md/help/Linking+notes+and+files/Internal+links
- Obsidian outgoing links: https://obsidian.md/help/Plugins/Outgoing+links
- Obsidian graph view: https://obsidian.md/help/Plugins/Graph+view
