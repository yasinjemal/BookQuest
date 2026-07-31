/**
 * Codex — the bound-page reading form.
 *
 * Text is flowed into fixed-height columns and turned a leaf at a time, the way
 * a printed book works: no scrollbar, no infinite ribbon, a stable page you can
 * hold in your head. This module is the geometry only, so the page arithmetic is
 * testable without a browser.
 *
 * See ReadingEditionReader for the layout that consumes it.
 */

/** Below this the codex opens as a single leaf; above it, a facing-page spread. */
export const CODEX_SPREAD_MINIMUM = 960;
export const CODEX_MAX_PAGES = 5_000;

export type CodexSpread = 1 | 2;

export interface CodexLayout {
  spread: CodexSpread;
  pageWidth: number;
  gutter: number;
  pages: number;
}

function finite(value: unknown, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

export function codexSpread(viewportWidth: number, minimum = CODEX_SPREAD_MINIMUM): CodexSpread {
  return finite(viewportWidth) >= Math.max(1, finite(minimum, CODEX_SPREAD_MINIMUM)) ? 2 : 1;
}

/** The leaf width the column layout is told to use. */
export function codexPageWidth(viewportWidth: number, gutter: number, spread: CodexSpread) {
  const width = Math.max(0, finite(viewportWidth));
  const gap = Math.max(0, finite(gutter));
  const leaves = spread === 2 ? 2 : 1;
  return Math.max(1, (width - gap * (leaves - 1)) / leaves);
}

/**
 * Column boxes are laid out `pageWidth` wide separated by `gutter`, so the total
 * inline extent of n leaves is n * pageWidth + (n - 1) * gutter.
 */
export function codexPageCount(scrollWidth: number, pageWidth: number, gutter: number) {
  const width = Math.max(0, finite(scrollWidth));
  const leaf = Math.max(1, finite(pageWidth, 1));
  const gap = Math.max(0, finite(gutter));
  if (width <= 0) return 1;
  return clamp(Math.round((width + gap) / (leaf + gap)), 1, CODEX_MAX_PAGES);
}

/** Turning always lands on a spread boundary, so the gutter never splits a leaf. */
export function codexClampPage(page: number, pages: number, spread: CodexSpread) {
  const total = clamp(Math.floor(finite(pages, 1)), 1, CODEX_MAX_PAGES);
  const step = spread === 2 ? 2 : 1;
  const last = Math.max(0, Math.ceil(total / step) * step - step);
  const requested = clamp(Math.floor(finite(page)), 0, last);
  return Math.floor(requested / step) * step;
}

export function codexOffset(page: number, pageWidth: number, gutter: number) {
  return Math.max(0, finite(page)) * (Math.max(0, finite(pageWidth)) + Math.max(0, finite(gutter)));
}

/** Which leaf a laid-out element sits on, from its inline offset in the flow. */
export function codexPageOfOffset(offsetLeft: number, pageWidth: number, gutter: number) {
  const leaf = Math.max(1, finite(pageWidth, 1));
  const gap = Math.max(0, finite(gutter));
  return Math.max(0, Math.floor((Math.max(0, finite(offsetLeft)) + gap / 2) / (leaf + gap)));
}

/** Progress through the chapter once the visible spread has been read. */
export function codexUnitProgress(page: number, pages: number, spread: CodexSpread) {
  const total = clamp(Math.floor(finite(pages, 1)), 1, CODEX_MAX_PAGES);
  const step = spread === 2 ? 2 : 1;
  const shown = clamp(Math.floor(finite(page)) + step, 0, total);
  return clamp((shown / total) * 100, 0, 100);
}

export function codexPageForProgress(unitProgress: number, pages: number, spread: CodexSpread) {
  const total = clamp(Math.floor(finite(pages, 1)), 1, CODEX_MAX_PAGES);
  const step = spread === 2 ? 2 : 1;
  const leavesShown = clamp(finite(unitProgress), 0, 100) / 100 * total;
  // Nudged before rounding: a progress value that came from codexUnitProgress
  // lands a hair above the integer it should restore to. Working back from the
  // last visible leaf — rather than the first — also lands on the right spread
  // when a chapter ends on an odd leaf with no facing page.
  const lastVisibleLeaf = Math.ceil(leavesShown - 1e-6) - 1;
  return codexClampPage(Math.floor(lastVisibleLeaf / step) * step, total, spread);
}

export function codexAtStart(page: number) {
  return Math.floor(finite(page)) <= 0;
}

export function codexAtEnd(page: number, pages: number, spread: CodexSpread) {
  return codexClampPage(page, pages, spread) >= codexClampPage(CODEX_MAX_PAGES, pages, spread);
}

/** Folio text: "Page 7 of 24" or "Pages 6–7 of 24". */
export function codexFolioLabel(page: number, pages: number, spread: CodexSpread) {
  const total = clamp(Math.floor(finite(pages, 1)), 1, CODEX_MAX_PAGES);
  const first = codexClampPage(page, total, spread) + 1;
  const last = Math.min(total, first + (spread === 2 ? 1 : 0));
  return first === last ? `Page ${first} of ${total}` : `Pages ${first}–${last} of ${total}`;
}
