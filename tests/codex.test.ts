import { describe, expect, it } from "vitest";
import {
  codexAtEnd,
  codexAtStart,
  codexClampPage,
  codexFolioLabel,
  codexOffset,
  codexPageCount,
  codexPageForProgress,
  codexPageOfOffset,
  codexPageWidth,
  codexSpread,
  codexUnitProgress,
  CODEX_SPREAD_MINIMUM,
} from "../lib/codex";

describe("codex page geometry", () => {
  it("opens as a single leaf on a phone and a spread on a desk", () => {
    expect(codexSpread(390)).toBe(1);
    expect(codexSpread(820)).toBe(1);
    expect(codexSpread(CODEX_SPREAD_MINIMUM)).toBe(2);
    expect(codexSpread(1440)).toBe(2);
    expect(codexSpread(Number.NaN)).toBe(1);
  });

  it("divides the viewport into leaves that add back up to it", () => {
    for (const [width, gutter, spread] of [[1440, 56, 2], [960, 48, 2], [420, 0, 1]] as const) {
      const pageWidth = codexPageWidth(width, gutter, spread);
      expect(pageWidth * spread + gutter * (spread - 1)).toBeCloseTo(width);
      expect(pageWidth).toBeGreaterThan(0);
    }
    expect(codexPageWidth(0, 0, 1)).toBeGreaterThan(0);
    expect(codexPageWidth(Number.NaN, Number.NaN, 2)).toBeGreaterThan(0);
  });

  it("counts pages from the laid-out flow", () => {
    // Six leaves of 400 with a 50 gutter measure 6*400 + 5*50 = 2650.
    expect(codexPageCount(2_650, 400, 50)).toBe(6);
    expect(codexPageCount(400, 400, 50)).toBe(1);
    expect(codexPageCount(0, 400, 50)).toBe(1);
    expect(codexPageCount(Number.NaN, 400, 50)).toBe(1);
    expect(codexPageCount(2_650, 0, 0)).toBeGreaterThanOrEqual(1);
  });

  it("never leaves a turn straddling the gutter", () => {
    for (const page of [0, 1, 2, 3, 4, 5, 6, 99]) {
      expect(codexClampPage(page, 6, 2) % 2).toBe(0);
    }
    expect(codexClampPage(5, 6, 2)).toBe(4);
    expect(codexClampPage(99, 6, 2)).toBe(4);
    expect(codexClampPage(99, 7, 2)).toBe(6);
    expect(codexClampPage(-4, 6, 2)).toBe(0);
    expect(codexClampPage(3, 6, 1)).toBe(3);
    expect(codexClampPage(Number.NaN, Number.NaN, 1)).toBe(0);
  });

  it("turns by translating whole leaves", () => {
    expect(codexOffset(0, 400, 50)).toBe(0);
    expect(codexOffset(2, 400, 50)).toBe(900);
    expect(codexOffset(-3, 400, 50)).toBe(0);
  });

  it("finds which leaf a laid-out passage sits on", () => {
    expect(codexPageOfOffset(0, 400, 50)).toBe(0);
    expect(codexPageOfOffset(399, 400, 50)).toBe(0);
    expect(codexPageOfOffset(450, 400, 50)).toBe(1);
    expect(codexPageOfOffset(900, 400, 50)).toBe(2);
    expect(codexPageOfOffset(-20, 400, 50)).toBe(0);
  });

  it("reports progress that only completes on the last leaf", () => {
    expect(codexUnitProgress(0, 6, 2)).toBeCloseTo(33.33, 1);
    expect(codexUnitProgress(4, 6, 2)).toBe(100);
    expect(codexUnitProgress(0, 1, 1)).toBe(100);
    expect(codexUnitProgress(0, 10, 1)).toBe(10);
    expect(codexUnitProgress(99, 6, 2)).toBe(100);
  });

  it("round-trips a restored position back to the same spread", () => {
    for (const pages of [1, 2, 6, 7, 25]) {
      for (const spread of [1, 2] as const) {
        for (let page = 0; page <= pages; page += spread) {
          const clamped = codexClampPage(page, pages, spread);
          const restored = codexPageForProgress(codexUnitProgress(clamped, pages, spread), pages, spread);
          expect(restored, `page ${clamped} of ${pages} at spread ${spread}`).toBe(clamped);
        }
      }
    }
  });

  it("knows the edges of a chapter", () => {
    expect(codexAtStart(0)).toBe(true);
    expect(codexAtStart(2)).toBe(false);
    expect(codexAtEnd(4, 6, 2)).toBe(true);
    expect(codexAtEnd(2, 6, 2)).toBe(false);
    expect(codexAtEnd(0, 1, 1)).toBe(true);
    expect(codexAtEnd(6, 7, 2)).toBe(true);
  });

  it("sets folios the way a printed book does", () => {
    expect(codexFolioLabel(0, 24, 2)).toBe("Pages 1–2 of 24");
    expect(codexFolioLabel(6, 24, 2)).toBe("Pages 7–8 of 24");
    expect(codexFolioLabel(3, 24, 1)).toBe("Page 4 of 24");
    // An odd final leaf has no facing page.
    expect(codexFolioLabel(6, 7, 2)).toBe("Page 7 of 7");
    expect(codexFolioLabel(0, 1, 2)).toBe("Page 1 of 1");
  });
});
