# Patina — the copy that ages

**Status:** specification, not yet implemented
**Sibling feature:** Lumen (`components/LumenField.tsx`), Lumen Voyage (`lib/long-reading.ts`)

## 1. The promise

Every other reader hands you a file that looks identical to everyone else's, forever.
In BookQuest, a book keeps the record of having been read by *you*: the fore-edge
darkens where you lingered, the spine creases where you stopped for the night, marked
passages fold into dog-ears, the cover softens with hours held open.

No two copies of the same book look alike, because no two people read alike.

**What it is not:** a score, a streak, a badge, a level, a leaderboard, or anything a
user can farm. There is no number to raise. Patina cannot be earned any way except by
reading, and it cannot be spent.

## 2. Invariants

These are non-negotiable; a change that breaks one is not Patina.

1. **Wear never touches the text.** It renders on the fore-edge, spine, cover, and
   outer margin gutter only — never beneath a word, never over the reading column.
2. **Deterministic.** The same ledger renders the same copy on any device, forever.
   No AI, no model calls, no credits, no randomness that isn't seeded — the same
   contract Lumen and Auto vibes already make to the reader.
3. **Slow.** A first session shows almost nothing. The feature's credibility comes
   from being unfakeable, which requires being unrushable.
4. **Legible in text, not only in pixels.** Everything the wear shows must also be
   available as plain sentences (§8), or the feature excludes anyone who can't see it.
5. **Reversible by the owner, and only by the owner.** "Rebind this copy" always
   exists. Wear you cannot undo is damage; wear you choose to keep is history.
6. **No wall-clock behaviour is stored.** The ledger holds positions and counts, never
   timestamps of when you read (§5.3). We render *where* you stopped, and we
   deliberately cannot reconstruct *when*.

## 3. Signals → marks

Four marks in the finished feature. Each maps to exactly one signal.

| Mark | Signal | Reads as |
|---|---|---|
| Fore-edge shading | active reading time per unit, relative to that unit's length | "I lived in these chapters" |
| Spine creases | where reading sessions ended | "I read this over eleven evenings" |
| Dog-ears | Quest Marks | "these are the pages I came back for" |
| Cover softening | total active reading time | "I have held this book a long time" |

### 3.1 Fore-edge shading

Per bin (§5.1), wear is time spent *relative to how long that stretch should take*, so
a short chapter you re-read three times darkens more than a long one you skimmed:

```
expectedMs = max(20_000, binWordCount / 230 * 60_000)   // 230 wpm, matches lib/reading-content.ts
wear       = clamp(dwellMs / expectedMs, 0, 3) / 3      // 0..1, saturates at 3× expected
edgeAlpha  = 0.06 + 0.50 * wear                         // 0.06..0.56, never opaque
```

One attentive pass lands near `0.22` — present but quiet. Three passes approach the
`0.56` ceiling. The ceiling exists so the edge never becomes a black bar.

### 3.2 Spine creases

Each session end contributes one stop at its book position, stored as an integer
0–1000 (§5.3). At render time, stops within `PATINA_CREASE_SPAN` (12, or 1.2% of the
book) agglomerate into one deepening crease at the count-weighted centre, because a
real spine folds broadly rather than to the page. Clustering lives in the render, not
the ledger, so positional fidelity survives:

```
creaseDepth(n) = min(1, 0.35 + 0.22 * (n - 1))          // n = stops in the cluster
```

Eleven evenings that ended in eleven different places give eleven light creases. Eleven
evenings that ended at the same chapter give one deep one.

### 3.3 Dog-ears

One fold per Quest Mark, at page depth `unitIndex / unitCount`, read from the existing
local Quest Mark store (`bookquest.book.{id}.quest-marks`, `sanitizeQuestMarks` in
`lib/long-reading.ts`). No new capture. At most 14 render; the rest stay in the trail.

### 3.4 Cover softening

```
soften = min(1, log1p(activeMs / 3_600_000) / log1p(20))  // saturates near 20 hours
```

Drives corner radius and edge fray on the cover artwork only.

### 3.5 Organic irregularity

Creases and folds get a deterministic jitter from `stableReadingHash` (already exported
from `lib/reading-content.ts`), seeded `${bookId}:${title}:${markIndex}`. Irregular to
the eye, identical on every device.

## 4. Capture

Reuse what already exists — no new timers, no new requests.

**Active time.** `activeReadingDelta()` in `lib/long-reading.ts` already excludes hidden
tabs, open dialogs, and idle time beyond `ACTIVE_READING_WINDOW_MS`. Today only
`LongReadingDock` calls it, so time only counts during a Voyage. Patina needs it always:
lift the tick loop out of `LongReadingDock` into a `useActiveReadingTime` hook that both
features consume. The dock's behaviour must not change.

**Attribution.** Each tick's delta is credited to the bin of the current
`activeBlockIndex` / `unitIndex`, which `ReadingEditionReader` already tracks.

**Writes.** Ledger writes piggyback on the existing 2.5s progress save timer
(`saveTimer` in `ReadingEditionReader.tsx`) and the `visibilitychange` flush. No new
write path, no new cadence.

**Session ends.** A stop is recorded on `visibilitychange → hidden` and on unmount, if
the session accrued ≥ 90s of active time. Below that it was a glance, not a sitting.

## 5. Data model

### 5.1 Bins

Units are the natural granularity, but a page-split PDF can have thousands. Bins cap the
ledger: `bins = min(unitCount, 600)`, unit *i* maps to `floor(i * bins / unitCount)`.
For nearly every book, one bin is one chapter.

### 5.2 Ledger

```ts
export interface PatinaLedger {
  version: "patina-v1";
  bins: number;          // ≤ 600
  dwell: number[];       // active ms per bin, grow-only
  visits: number[];      // distinct sessions per bin, grow-only
  stops: [number, number][]; // [position 0–1000, count], ≤ 400 entries
  updatedAt: string;     // sync bookkeeping only, never rendered
}
```

`activeMs` is derived (`sum(dwell)`), never stored separately, so it cannot drift.

### 5.3 Why there are no timestamps

Session-end times are bedtime data. Creases only need *position*, so the ledger stores
position and count and nothing else. The feature is structurally incapable of
reconstructing when someone reads. This is a deliberate cost: we lose "you read this on
a Tuesday in March" forever, and we should not add it later.

### 5.4 Merge (multi-device)

The ledger is a grow-only map plus a counter set, so merge is conflict-free:

```
merge(a, b).dwell[i]  = max(a.dwell[i],  b.dwell[i])
merge(a, b).visits[i] = max(a.visits[i], b.visits[i])
merge(a, b).stops[p]  = max(a.stops[p],  b.stops[p])
```

Commutative, associative, idempotent, monotone. Two devices never inflate each other,
a replayed sync is a no-op, and wear can only ever increase — except through Rebind,
which writes an explicit empty ledger rather than deleting the row, so a stale device
cannot resurrect the old copy.

`max` (not `sum`) means concurrent reading of the *same* bin on two devices keeps the
larger, losing a little time. That is the correct trade: undercounting is invisible,
double-counting is a lie about how long you read.

### 5.5 Storage

Local (source of truth for the current session), mirroring Quest Marks:
`bookquest.book.{id}.patina`.

Server (durability and device transfer), migration 29:

```sql
CREATE TABLE reading_patina (
  edition_id INTEGER NOT NULL REFERENCES reading_editions(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ledger_json TEXT NOT NULL CHECK (length(ledger_json) <= 32768),
  updated_at TEXT NOT NULL DEFAULT ${ISO_NOW},
  PRIMARY KEY (edition_id, user_id)
);
```

Sync rides the existing `PATCH /api/books/[id]` as an optional `patina` field; the
handler merges server-side per §5.4 and returns the merged ledger. An older client that
omits the field is unaffected — the same forward-compatible shape `passageId` already
uses in `ReadingProgress`.

## 6. Render

A single decorative layer, `aria-hidden`, inline SVG seeded from the ledger, following
the `CourseWorld` pattern: pure component, no effects, module CSS, colours from
`--course-*` variables so Patina inherits whichever reading theme is active.

- **v1 surface:** the cover view in `ReadingEditionReader` (`styles.cover` /
  `styles.coverWorld`) — the book object the reader already sees before entering.
- **v2 surface:** `ReadingEditionCard`, so the Reading Room shelf shows worn spines.
  This is where the feature becomes emotional: a shelf of copies only you could have made.
- **Never:** inside `styles.prose`, `styles.readingPaper`, or the reading column.

## 7. Accessibility

| Condition | Behaviour |
|---|---|
| `forced-colors: active` | layer hidden entirely |
| High contrast theme (`data-course-surface="contrast"`) | layer hidden — same rule Lumen follows |
| `prefers-reduced-motion` | wear renders, never animates or transitions |
| `prefers-contrast: more` | `edgeAlpha` ceiling drops to `0.28` |
| Screen readers | layer is `aria-hidden`; the Copy history panel (§8) carries the meaning |

## 8. Copy history (the text version)

A panel in the Reading vibe dialog, under Living page. Plain sentences, no numbers that
look like scores:

> **This copy**
> Read over eleven sittings. Three chapters revisited. Four passages marked.
> About nine hours held open.
>
> Rebind this copy — clears the wear and the record behind it. This cannot be undone.

This panel is the accessible equivalent of the visual, and it is also where Rebind lives.

## 9. First-contact and consent

Unexplained wear reads as a rendering bug. On the first session where any mark becomes
visible, show a one-time dismissible note on the cover: *"This copy has started to show
its reading."* — with a link to Copy history.

Patina is **on by default** but switchable in Reading vibe → Living page, beside Lumen.
Turning it off stops rendering; it does not erase the ledger (that is Rebind).

## 10. Privacy, export, deletion

- **Export.** `lib/privacy.ts` (reading section, ~line 157) gains the ledger per edition.
  It is user data and must leave with the user.
- **Account deletion.** Covered by `ON DELETE CASCADE`, plus an explicit
  `DELETE FROM reading_patina WHERE user_id = $1` alongside the existing reading deletes
  for symmetry with the rest of `privacy.ts`.
- **Book deletion.** Cascades with the edition; no orphan rows.
- **Rebind.** Writes an empty ledger locally and on the server (§5.4).

## 11. Slices

**Slice 1 — the vertical slice.** `lib/patina.ts` (pure: bin, accrue, merge, sanitize,
derive marks), the shared active-time hook, local ledger only, fore-edge and spine on the
cover view, Copy history panel, Rebind, the off switch. Ships alone and is worth shipping
alone.

**Slice 2 — durability.** Migration 29, `PATCH` sync with server-side merge, privacy
export and deletion, worn spines on the shelf card.

**Slice 3 — the artefact.** Dog-ears, cover softening, and "Portrait of your copy":
render the layer to WebP client-side and offer download or set-as-cover through the
existing cover pipeline (`CoverImageEditor`, `/api/books/[id]/cover`).

## 12. Tests

`tests/patina.test.ts`, node environment, pure functions — matching existing style:

- Merge is commutative, associative, idempotent, and monotone (no merge ever reduces wear).
- Binning is stable for `unitCount` 1, 600, 601, 5000; every unit maps inside range.
- `wear` and `edgeAlpha` stay inside their stated bounds for absurd inputs (negative,
  `Infinity`, `NaN`, 10^12 ms).
- A synthetic reading history produces identical marks across two runs, and identical
  marks after a round-trip through JSON and `sanitize`.
- A sanitized ledger from hostile input (wrong types, 10^6 stops, oversized arrays) stays
  within the 32KB and 400-stop caps.
- Rebind produces a ledger that merge cannot regress.
- `tests/privacy-lifecycle.test.ts` gains: export includes patina, deletion removes it.

## 13. Risks

| Risk | Mitigation |
|---|---|
| Reads as dirt or a bug | §9 first-contact note; wear confined to edges; ceilings on every alpha |
| Feels like a gamified score | no numbers on the visual; text panel uses sentences; nothing to farm |
| Ledger bloat on huge books | 600-bin cap, 400-stop cap, 32KB `CHECK` |
| Behavioural inference | §5.3 — no timestamps exist to infer from |
| Time-tracking overhead in the reader | one shared 1s interval, already the dock's cadence |
| Users fear "damaging" their book | Rebind is always one click away and named as a restoration |

## 14. Decisions needed

1. **Sync in v1, or local-only?** Local-only ships faster; a copy that vanishes when you
   open a different device weakens "your copy" considerably. Recommendation: local-only
   in slice 1, sync in slice 2 before any public mention of the feature.
2. **Default on, or opt-in?** Recommendation: on. Opt-in wear that nobody discovers has
   no effect, and it is reversible and invisible for the first hours anyway.
3. **Shelf spines in v1?** Recommendation: no — one convincing surface beats two thin ones.
