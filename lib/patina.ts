import { stableReadingHash } from "./reading-content";
import type { ReadingUnitKind, ReadingUnitOutline } from "./reading-types";

/**
 * Patina — the wear a copy accrues from being read.
 *
 * The ledger is a grow-only map (per-bin dwell and visits) plus a counter set
 * (stop positions), so merging two devices is conflict-free: element-wise max is
 * commutative, associative, idempotent, and monotone. Nothing here reads the
 * clock beyond `updatedAt`; stops record where a sitting ended, never when.
 *
 * See docs/PATINA_LIVING_COPY.md.
 */

export const PATINA_VERSION = "patina-v1";
/** Chapters map 1:1 below this; page-split PDFs are bucketed so the ledger stays small. */
export const PATINA_MAX_BINS = 600;
export const PATINA_MAX_STOPS = 400;
/** Stop positions are integers on this scale. */
export const PATINA_STOP_SCALE = 1000;
/**
 * Stops within this span of each other deepen one crease instead of drawing two
 * hairlines — a real spine folds broadly, not to the page. Clustering happens at
 * render time so the ledger keeps full positional fidelity.
 */
export const PATINA_CREASE_SPAN = 12;
export const PATINA_MAX_BIN_MS = 86_400_000;
export const PATINA_MAX_STOP_COUNT = 9_999;
/** Below this a sitting was a glance, and leaves no crease. */
export const PATINA_MIN_SESSION_MS = 90_000;
export const PATINA_MAX_LEDGER_BYTES = 32_768;
/** Rendered bands are capped independently of bins so the SVG stays light. */
export const PATINA_MAX_BANDS = 120;
const PATINA_WORDS_PER_MINUTE = 230;

export interface PatinaLedger {
  version: typeof PATINA_VERSION;
  bins: number;
  dwell: number[];
  visits: number[];
  stops: Array<[number, number]>;
  updatedAt: string;
}

export interface PatinaEdgeBand {
  start: number;
  end: number;
  alpha: number;
}

export interface PatinaCrease {
  position: number;
  depth: number;
  jitter: number;
}

export interface PatinaMarks {
  bands: PatinaEdgeBand[];
  creases: PatinaCrease[];
  soften: number;
  activeMilliseconds: number;
  sittings: number;
  revisitedBins: number;
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

function finite(value: unknown, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function boundedCount(value: unknown, maximum: number) {
  return Math.min(maximum, Math.max(0, Math.floor(finite(value))));
}

export function patinaBinCount(unitCount: number) {
  const units = Math.floor(finite(unitCount));
  return clamp(units, 1, PATINA_MAX_BINS);
}

export function patinaBinIndex(unitIndex: number, unitCount: number, bins: number) {
  const safeBins = clamp(Math.floor(finite(bins, 1)), 1, PATINA_MAX_BINS);
  const safeUnits = Math.max(1, Math.floor(finite(unitCount, 1)));
  const safeIndex = clamp(Math.floor(finite(unitIndex)), 0, safeUnits - 1);
  return clamp(Math.floor(safeIndex * safeBins / safeUnits), 0, safeBins - 1);
}

export function emptyPatinaLedger(unitCount: number): PatinaLedger {
  const bins = patinaBinCount(unitCount);
  return {
    version: PATINA_VERSION,
    bins,
    dwell: Array.from({ length: bins }, () => 0),
    visits: Array.from({ length: bins }, () => 0),
    stops: [],
    updatedAt: new Date().toISOString(),
  };
}

function resizeSeries(values: unknown, bins: number, maximum: number) {
  const source = Array.isArray(values) ? values : [];
  const result = Array.from({ length: bins }, () => 0);
  if (source.length === 0) return result;
  // A ledger written when the book had a different bin count is rescaled rather
  // than discarded: wear is the point of the feature, so it survives resizing.
  for (let index = 0; index < source.length; index += 1) {
    const target = clamp(Math.floor(index * bins / source.length), 0, bins - 1);
    result[target] = Math.min(maximum, result[target] + boundedCount(source[index], maximum));
  }
  return result;
}

function sanitizeStops(value: unknown) {
  if (!Array.isArray(value)) return [];
  const merged = new Map<number, number>();
  for (const entry of value) {
    if (!Array.isArray(entry) || entry.length < 2) continue;
    const position = clamp(Math.round(finite(entry[0], -1)), 0, PATINA_STOP_SCALE);
    const count = boundedCount(entry[1], PATINA_MAX_STOP_COUNT);
    if (position < 0 || count <= 0) continue;
    merged.set(position, Math.min(PATINA_MAX_STOP_COUNT, (merged.get(position) ?? 0) + count));
    if (merged.size > PATINA_MAX_STOPS * 4) break;
  }
  return [...merged.entries()]
    .sort((first, second) => second[1] - first[1] || first[0] - second[0])
    .slice(0, PATINA_MAX_STOPS)
    .sort((first, second) => first[0] - second[0])
    .map(([position, count]) => [position, count] as [number, number]);
}

export function sanitizePatinaLedger(value: unknown, unitCount: number): PatinaLedger {
  let candidate = value;
  if (typeof value === "string") {
    try { candidate = JSON.parse(value); } catch { candidate = null; }
  }
  const bins = patinaBinCount(unitCount);
  if (!candidate || typeof candidate !== "object") return emptyPatinaLedger(unitCount);
  const ledger = candidate as Partial<PatinaLedger>;
  const updatedAt = typeof ledger.updatedAt === "string" && Number.isFinite(Date.parse(ledger.updatedAt))
    ? ledger.updatedAt
    : new Date().toISOString();
  return {
    version: PATINA_VERSION,
    bins,
    dwell: resizeSeries(ledger.dwell, bins, PATINA_MAX_BIN_MS),
    visits: resizeSeries(ledger.visits, bins, PATINA_MAX_STOP_COUNT),
    stops: sanitizeStops(ledger.stops),
    updatedAt,
  };
}

export function serializePatinaLedger(ledger: PatinaLedger) {
  const serialized = JSON.stringify(ledger);
  return serialized.length <= PATINA_MAX_LEDGER_BYTES ? serialized : null;
}

export function accruePatinaDwell(ledger: PatinaLedger, binIndex: number, deltaMilliseconds: number) {
  const delta = clamp(finite(deltaMilliseconds), 0, PATINA_MAX_BIN_MS);
  const index = clamp(Math.floor(finite(binIndex)), 0, ledger.bins - 1);
  if (delta <= 0) return ledger;
  const dwell = [...ledger.dwell];
  dwell[index] = Math.min(PATINA_MAX_BIN_MS, dwell[index] + delta);
  return { ...ledger, dwell, updatedAt: new Date().toISOString() };
}

export function recordPatinaVisit(ledger: PatinaLedger, binIndex: number) {
  const index = clamp(Math.floor(finite(binIndex)), 0, ledger.bins - 1);
  const visits = [...ledger.visits];
  visits[index] = Math.min(PATINA_MAX_STOP_COUNT, visits[index] + 1);
  return { ...ledger, visits, updatedAt: new Date().toISOString() };
}

/** `bookFraction` is 0–1 through the whole book; only the position is kept. */
export function recordPatinaStop(ledger: PatinaLedger, bookFraction: number) {
  const position = clamp(Math.round(finite(bookFraction) * PATINA_STOP_SCALE), 0, PATINA_STOP_SCALE);
  const stops = new Map(ledger.stops);
  stops.set(position, Math.min(PATINA_MAX_STOP_COUNT, (stops.get(position) ?? 0) + 1));
  return {
    ...ledger,
    stops: sanitizeStops([...stops.entries()]),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Element-wise max, so a replayed sync is a no-op and two devices can never
 * inflate each other. Wear only ever increases; Rebind writes an empty ledger
 * rather than deleting one, so a stale device cannot resurrect the old copy.
 */
export function mergePatinaLedgers(first: PatinaLedger, second: PatinaLedger, unitCount: number): PatinaLedger {
  const left = sanitizePatinaLedger(first, unitCount);
  const right = sanitizePatinaLedger(second, unitCount);
  const stops = new Map(left.stops);
  for (const [position, count] of right.stops) {
    stops.set(position, Math.max(stops.get(position) ?? 0, count));
  }
  const newest = Date.parse(left.updatedAt) >= Date.parse(right.updatedAt) ? left.updatedAt : right.updatedAt;
  return {
    version: PATINA_VERSION,
    bins: left.bins,
    dwell: left.dwell.map((value, index) => Math.max(value, right.dwell[index] ?? 0)),
    visits: left.visits.map((value, index) => Math.max(value, right.visits[index] ?? 0)),
    stops: sanitizeStops([...stops.entries()]),
    updatedAt: newest,
  };
}

export function patinaActiveMilliseconds(ledger: PatinaLedger) {
  return ledger.dwell.reduce((total, value) => total + Math.max(0, value), 0);
}

export function isPatinaLedgerEmpty(ledger: PatinaLedger) {
  return patinaActiveMilliseconds(ledger) <= 0 && ledger.stops.length === 0;
}

/** Time spent relative to how long that stretch should take, saturating at 3×. */
export function patinaWear(dwellMilliseconds: number, binWordCount: number) {
  const expected = Math.max(20_000, Math.max(0, finite(binWordCount)) / PATINA_WORDS_PER_MINUTE * 60_000);
  return clamp(clamp(finite(dwellMilliseconds), 0, PATINA_MAX_BIN_MS) / expected, 0, 3) / 3;
}

export function patinaEdgeAlpha(wear: number, contrast: "normal" | "more" = "normal") {
  const ceiling = contrast === "more" ? 0.28 : 0.56;
  return clamp(0.06 + 0.5 * clamp(finite(wear), 0, 1), 0, ceiling);
}

export function patinaCreaseDepth(stopCount: number) {
  const count = Math.max(1, Math.floor(finite(stopCount, 1)));
  return clamp(0.35 + 0.22 * (count - 1), 0, 1);
}

/** Saturates near twenty hours held open. */
export function patinaSoften(activeMilliseconds: number) {
  const hours = Math.max(0, finite(activeMilliseconds)) / 3_600_000;
  return clamp(Math.log1p(hours) / Math.log1p(20), 0, 1);
}

function binWordCounts(outline: readonly ReadingUnitOutline[], bins: number) {
  const totals = Array.from({ length: bins }, () => 0);
  const unitCount = Math.max(1, outline.length);
  outline.forEach((unit, fallbackIndex) => {
    const index = patinaBinIndex(
      Number.isInteger(unit.index) ? unit.index : fallbackIndex,
      unitCount,
      bins
    );
    totals[index] += Math.max(0, finite(unit.wordCount));
  });
  return totals;
}

function bandGroups(bins: number) {
  return Math.max(1, Math.ceil(bins / PATINA_MAX_BANDS));
}

/**
 * Agglomerates sorted stops into creases: each cluster spans at most
 * PATINA_CREASE_SPAN, and sits at the count-weighted centre of its stops.
 */
function clusterStops(stops: ReadonlyArray<[number, number]>) {
  const sorted = [...stops].sort((first, second) => first[0] - second[0]);
  const clusters: Array<{ position: number; count: number; start: number }> = [];
  for (const [position, count] of sorted) {
    const current = clusters[clusters.length - 1];
    if (current && position - current.start <= PATINA_CREASE_SPAN) {
      const total = current.count + count;
      current.position = (current.position * current.count + position * count) / total;
      current.count = Math.min(PATINA_MAX_STOP_COUNT, total);
      continue;
    }
    clusters.push({ position, count, start: position });
  }
  return clusters.map(({ position, count }) => ({ position, count }));
}

/**
 * Deterministic: the same ledger and seed render the same copy on any device.
 * Jitter comes from the shared reading hash, never from Math.random.
 */
export function derivePatinaMarks(
  ledger: PatinaLedger,
  outline: readonly ReadingUnitOutline[],
  options: { seed: string; contrast?: "normal" | "more" }
): PatinaMarks {
  const words = binWordCounts(outline, ledger.bins);
  const group = bandGroups(ledger.bins);
  const bands: PatinaEdgeBand[] = [];
  for (let start = 0; start < ledger.bins; start += group) {
    const end = Math.min(ledger.bins, start + group);
    let dwell = 0;
    let wordCount = 0;
    for (let index = start; index < end; index += 1) {
      dwell += Math.max(0, ledger.dwell[index] ?? 0);
      wordCount += words[index] ?? 0;
    }
    if (dwell <= 0) continue;
    bands.push({
      start: start / ledger.bins,
      end: end / ledger.bins,
      alpha: patinaEdgeAlpha(patinaWear(dwell, wordCount), options.contrast),
    });
  }

  const creases: PatinaCrease[] = clusterStops(ledger.stops).map(({ position, count }, index) => ({
    position: position / PATINA_STOP_SCALE,
    depth: patinaCreaseDepth(count),
    jitter: (stableReadingHash(`${options.seed}:crease:${index}:${Math.round(position)}`) % 1000) / 1000,
  }));

  const activeMilliseconds = patinaActiveMilliseconds(ledger);
  return {
    bands,
    creases,
    soften: patinaSoften(activeMilliseconds),
    activeMilliseconds,
    sittings: ledger.stops.reduce((total, [, count]) => total + count, 0),
    revisitedBins: ledger.visits.filter((value) => value >= 2).length,
  };
}

function unitPlural(kind: ReadingUnitKind, count: number) {
  const noun = kind === "page" ? "page" : kind === "chapter" ? "chapter" : "section";
  return count === 1 ? noun : `${noun}s`;
}

/**
 * The accessible equivalent of the visual. Plain sentences, no scores — nothing
 * here is a number a reader could set out to raise.
 */
export function patinaCopyHistory(
  marks: PatinaMarks,
  options: { unitKind: ReadingUnitKind; questMarkCount: number }
): string[] {
  const sentences: string[] = [];
  if (marks.sittings > 0) {
    sentences.push(marks.sittings === 1
      ? "Read in a single sitting so far."
      : `Read over ${marks.sittings} sittings.`);
  }
  if (marks.revisitedBins > 0) {
    sentences.push(`${marks.revisitedBins} ${unitPlural(options.unitKind, marks.revisitedBins)} revisited.`);
  }
  const questMarks = Math.max(0, Math.floor(finite(options.questMarkCount)));
  if (questMarks > 0) {
    sentences.push(questMarks === 1 ? "One passage marked." : `${questMarks} passages marked.`);
  }
  const hours = marks.activeMilliseconds / 3_600_000;
  if (marks.activeMilliseconds > 0) {
    sentences.push(hours < 1
      ? "Under an hour held open."
      : `About ${Math.round(hours)} ${hours < 1.5 ? "hour" : "hours"} held open.`);
  }
  if (sentences.length === 0) sentences.push("This copy has not been read yet. It will start to show its reading.");
  return sentences;
}
