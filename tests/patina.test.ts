import { describe, expect, it } from "vitest";
import {
  accruePatinaDwell,
  derivePatinaMarks,
  emptyPatinaLedger,
  isPatinaLedgerEmpty,
  mergePatinaLedgers,
  patinaActiveMilliseconds,
  patinaBinCount,
  patinaBinIndex,
  patinaCopyHistory,
  patinaCreaseDepth,
  patinaEdgeAlpha,
  patinaSoften,
  patinaWear,
  recordPatinaStop,
  recordPatinaVisit,
  sanitizePatinaLedger,
  serializePatinaLedger,
  PATINA_MAX_BANDS,
  PATINA_MAX_BINS,
  PATINA_MAX_LEDGER_BYTES,
  PATINA_MAX_STOPS,
  type PatinaLedger,
} from "../lib/patina";
import type { ReadingUnitOutline } from "../lib/reading-types";

function outline(unitCount: number, wordCount = 1_200): ReadingUnitOutline[] {
  return Array.from({ length: unitCount }, (_, index) => ({
    index,
    title: `Chapter ${index + 1}`,
    wordCount,
  }));
}

function readingHistory(unitCount: number): PatinaLedger {
  let ledger = emptyPatinaLedger(unitCount);
  for (const [unitIndex, minutes] of [[0, 6], [1, 14], [1, 9], [3, 4]] as const) {
    const bin = patinaBinIndex(unitIndex, unitCount, ledger.bins);
    ledger = recordPatinaVisit(accruePatinaDwell(ledger, bin, minutes * 60_000), bin);
  }
  return [0.08, 0.31, 0.32, 0.74].reduce((current, stop) => recordPatinaStop(current, stop), ledger);
}

describe("patina ledger", () => {
  it("bins every unit inside range for realistic and absurd book sizes", () => {
    for (const unitCount of [1, 2, 599, 600, 601, 5_000]) {
      const bins = patinaBinCount(unitCount);
      expect(bins).toBeGreaterThanOrEqual(1);
      expect(bins).toBeLessThanOrEqual(PATINA_MAX_BINS);
      for (const unitIndex of [0, 1, Math.floor(unitCount / 2), unitCount - 1]) {
        const bin = patinaBinIndex(unitIndex, unitCount, bins);
        expect(Number.isInteger(bin)).toBe(true);
        expect(bin, `unit ${unitIndex} of ${unitCount}`).toBeGreaterThanOrEqual(0);
        expect(bin, `unit ${unitIndex} of ${unitCount}`).toBeLessThan(bins);
      }
    }
    expect(patinaBinIndex(-5, 10, 10)).toBe(0);
    expect(patinaBinIndex(999, 10, 10)).toBe(9);
  });

  it("merges conflict-free: commutative, associative, idempotent, and monotone", () => {
    const units = 24;
    const base = readingHistory(units);
    const laptop = recordPatinaStop(accruePatinaDwell(base, 2, 400_000), 0.52);
    const phone = recordPatinaVisit(accruePatinaDwell(base, 5, 900_000), 5);
    const other = recordPatinaStop(emptyPatinaLedger(units), 0.91);

    const left = mergePatinaLedgers(laptop, phone, units);
    const right = mergePatinaLedgers(phone, laptop, units);
    expect(right.dwell).toEqual(left.dwell);
    expect(right.visits).toEqual(left.visits);
    expect(right.stops).toEqual(left.stops);

    const grouped = mergePatinaLedgers(mergePatinaLedgers(laptop, phone, units), other, units);
    const regrouped = mergePatinaLedgers(laptop, mergePatinaLedgers(phone, other, units), units);
    expect(regrouped.dwell).toEqual(grouped.dwell);
    expect(regrouped.stops).toEqual(grouped.stops);

    const replayed = mergePatinaLedgers(left, phone, units);
    expect(replayed.dwell).toEqual(left.dwell);
    expect(replayed.stops).toEqual(left.stops);

    // Monotone: merging never reduces wear on either side.
    for (const index of left.dwell.keys()) {
      expect(left.dwell[index]).toBeGreaterThanOrEqual(laptop.dwell[index]);
      expect(left.dwell[index]).toBeGreaterThanOrEqual(phone.dwell[index]);
    }
    expect(patinaActiveMilliseconds(left)).toBeGreaterThanOrEqual(patinaActiveMilliseconds(laptop));
  });

  it("keeps two devices from inflating each other on the same stretch", () => {
    const units = 8;
    const start = accruePatinaDwell(emptyPatinaLedger(units), 0, 600_000);
    const laptop = accruePatinaDwell(start, 0, 300_000);
    const phone = accruePatinaDwell(start, 0, 120_000);

    const merged = mergePatinaLedgers(laptop, phone, units);

    expect(merged.dwell[0]).toBe(900_000);
    expect(merged.dwell[0]).toBeLessThan(laptop.dwell[0] + phone.dwell[0]);
  });

  it("survives a rebind against a stale device", () => {
    const units = 12;
    const stale = readingHistory(units);
    const rebound = emptyPatinaLedger(units);

    const merged = mergePatinaLedgers(rebound, rebound, units);

    expect(isPatinaLedgerEmpty(merged)).toBe(true);
    expect(isPatinaLedgerEmpty(stale)).toBe(false);
  });

  it("holds every derived value inside its stated bounds for hostile numbers", () => {
    for (const dwell of [-1, 0, Number.NaN, Number.POSITIVE_INFINITY, 1e12]) {
      const wear = patinaWear(dwell, 1_200);
      expect(Number.isFinite(wear), String(dwell)).toBe(true);
      expect(wear).toBeGreaterThanOrEqual(0);
      expect(wear).toBeLessThanOrEqual(1);
      expect(patinaEdgeAlpha(wear)).toBeLessThanOrEqual(0.56);
      expect(patinaEdgeAlpha(wear, "more")).toBeLessThanOrEqual(0.28);
      expect(patinaSoften(dwell)).toBeGreaterThanOrEqual(0);
      expect(patinaSoften(dwell)).toBeLessThanOrEqual(1);
    }
    for (const wordCount of [-10, 0, Number.NaN, 5e9]) {
      expect(patinaWear(600_000, wordCount)).toBeLessThanOrEqual(1);
    }
    expect(patinaCreaseDepth(1)).toBeCloseTo(0.35);
    expect(patinaCreaseDepth(9_999)).toBe(1);
    expect(patinaEdgeAlpha(0)).toBeCloseTo(0.06);
  });

  it("wears faster on a stretch that is re-read than one that is skimmed", () => {
    const short = patinaWear(30 * 60_000, 1_000);
    const long = patinaWear(30 * 60_000, 12_000);

    expect(short).toBeGreaterThan(long);
    expect(patinaEdgeAlpha(short)).toBeGreaterThan(patinaEdgeAlpha(long));
  });

  it("renders the same copy from the same ledger, run after run and across JSON", () => {
    const units = 40;
    const ledger = readingHistory(units);
    const chapters = outline(units);

    const first = derivePatinaMarks(ledger, chapters, { seed: "7:The Cartographer's Lantern" });
    const second = derivePatinaMarks(ledger, chapters, { seed: "7:The Cartographer's Lantern" });
    const roundTripped = derivePatinaMarks(
      sanitizePatinaLedger(JSON.parse(JSON.stringify(ledger)), units),
      chapters,
      { seed: "7:The Cartographer's Lantern" }
    );

    expect(second).toEqual(first);
    expect(roundTripped).toEqual(first);
    expect(first.sittings).toBe(4);
    expect(first.bands.length).toBeGreaterThan(0);
    // Two evenings that ended within a page of each other deepen one crease.
    expect(first.creases.length).toBe(3);
    const merged = first.creases.find((crease) => crease.position > 0.3 && crease.position < 0.33);
    expect(merged?.depth).toBeCloseTo(0.57);
    expect(first.creases.filter((crease) => crease !== merged).every((crease) => crease.depth < 0.4)).toBe(true);
  });

  it("gives a different copy a different face", () => {
    const units = 40;
    const chapters = outline(units);
    const mine = derivePatinaMarks(readingHistory(units), chapters, { seed: "7:A" });
    const yours = derivePatinaMarks(
      recordPatinaStop(accruePatinaDwell(emptyPatinaLedger(units), 30, 3_600_000), 0.99),
      chapters,
      { seed: "8:B" }
    );

    expect(yours.bands).not.toEqual(mine.bands);
    expect(yours.creases).not.toEqual(mine.creases);
  });

  it("caps bands, stops, and serialized size for a page-split monster", () => {
    const units = 5_000;
    let ledger = emptyPatinaLedger(units);
    for (let index = 0; index < units; index += 1) {
      ledger = accruePatinaDwell(ledger, patinaBinIndex(index, units, ledger.bins), 90_000);
    }
    for (let index = 0; index <= 1_000; index += 1) {
      ledger = recordPatinaStop(ledger, index / 1_000);
    }

    const marks = derivePatinaMarks(ledger, outline(units, 300), { seed: "monster" });
    const serialized = serializePatinaLedger(ledger);

    expect(ledger.bins).toBe(PATINA_MAX_BINS);
    expect(ledger.stops.length).toBeLessThanOrEqual(PATINA_MAX_STOPS);
    expect(marks.bands.length).toBeLessThanOrEqual(PATINA_MAX_BANDS);
    expect(serialized).not.toBeNull();
    expect((serialized ?? "").length).toBeLessThanOrEqual(PATINA_MAX_LEDGER_BYTES);
  });

  it("sanitizes hostile stored ledgers instead of trusting or discarding them", () => {
    const hostile = {
      version: "patina-v9000",
      bins: 10 ** 9,
      dwell: ["nonsense", -5, Number.POSITIVE_INFINITY, 61_000],
      visits: null,
      stops: [[-4, 3], [1_500, 2], ["x", "y"], [500, 10 ** 9], ...Array.from({ length: 4_000 }, (_, i) => [i % 1_001, 1])],
      updatedAt: "not a date",
    };

    const ledger = sanitizePatinaLedger(hostile, 30);

    expect(ledger.version).toBe("patina-v1");
    expect(ledger.bins).toBe(30);
    expect(ledger.dwell).toHaveLength(30);
    expect(ledger.visits).toHaveLength(30);
    expect(ledger.dwell.every((value) => Number.isFinite(value) && value >= 0)).toBe(true);
    expect(ledger.stops.length).toBeLessThanOrEqual(PATINA_MAX_STOPS);
    expect(ledger.stops.every(([position, count]) => position >= 0 && position <= 1_000 && count > 0)).toBe(true);
    expect(Number.isFinite(Date.parse(ledger.updatedAt))).toBe(true);
    expect(sanitizePatinaLedger("{ not json", 30)).toEqual(expect.objectContaining({ bins: 30, stops: [] }));
  });

  it("keeps wear when a book is re-binned into a different unit count", () => {
    const ledger = readingHistory(40);

    const rescaled = sanitizePatinaLedger(ledger, 12);

    expect(rescaled.bins).toBe(12);
    expect(patinaActiveMilliseconds(rescaled)).toBe(patinaActiveMilliseconds(ledger));
  });

  it("stores no clock time beyond sync bookkeeping", () => {
    const ledger = recordPatinaStop(readingHistory(20), 0.42);

    expect(Object.keys(ledger).filter((key) => /time|at$/i.test(key))).toEqual(["updatedAt"]);
    for (const [position, count] of ledger.stops) {
      expect(Number.isInteger(position)).toBe(true);
      expect(position).toBeLessThanOrEqual(1_000);
      expect(Number.isInteger(count)).toBe(true);
    }
  });

  it("describes the copy in sentences rather than scores", () => {
    const units = 20;
    const marks = derivePatinaMarks(readingHistory(units), outline(units), { seed: "copy" });

    const sentences = patinaCopyHistory(marks, { unitKind: "chapter", questMarkCount: 4 });

    expect(sentences).toContain("Read over 4 sittings.");
    expect(sentences).toContain("1 chapter revisited.");
    expect(sentences).toContain("4 passages marked.");
    expect(sentences.join(" ")).not.toMatch(/streak|score|level|points|%/i);
    expect(patinaCopyHistory(
      derivePatinaMarks(emptyPatinaLedger(units), outline(units), { seed: "fresh" }),
      { unitKind: "chapter", questMarkCount: 0 }
    )).toEqual(["This copy has not been read yet. It will start to show its reading."]);
  });
});
