import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function source(path: string) {
  const url = new URL(`../${path}`, import.meta.url);
  expect(existsSync(url), `Expected ${path} to exist`).toBe(true);
  return readFileSync(url, "utf8");
}

describe("Reading Room product contract", () => {
  it("keeps the book collection, metadata, search, progress, and unit APIs authenticated", () => {
    const collection = source("app/api/books/route.ts");
    const detail = source("app/api/books/[id]/route.ts");
    const unit = source("app/api/books/[id]/units/[index]/route.ts");

    for (const route of [collection, detail, unit]) {
      expect(route).toContain("requireUser");
      expect(route).toContain("private, no-store");
    }
    expect(collection).toContain("listOwnedReadingEditions");
    expect(detail).toContain("getOwnedReadingEditionMetadata");
    expect(detail).toContain("searchOwnedReadingEdition");
    expect(detail).toContain("saveReadingProgress");
    expect(unit).toContain("getOwnedReadingUnit");
  });

  it("does not introduce paid generation into Reading Room endpoints", () => {
    const routes = [
      source("app/api/books/route.ts"),
      source("app/api/books/[id]/route.ts"),
      source("app/api/books/[id]/units/[index]/route.ts"),
    ].join("\n");

    for (const paidPath of [
      "ai-provider",
      "ai-budget",
      "createBudgetedMessage",
      "runAndChain",
      "runSummaryAndChain",
    ]) {
      expect(routes).not.toContain(paidPath);
    }
  });

  it("ships a separate Books library and immersive book reader", () => {
    const library = source("app/books/page.tsx");
    const bookPage = source("app/book/[id]/page.tsx");
    const reader = source("components/ReadingEditionReader.tsx");
    const shell = source("components/AppShell.tsx");

    expect(library).toContain("/api/books");
    expect(library).toContain("/book/");
    expect(bookPage).toContain("ReadingEditionReader");
    expect(reader).toContain("/api/books/");
    expect(reader).toContain("/units/");
    expect(reader).toContain('method: "PATCH"');
    expect(reader).toContain("CourseAppearanceFrame");
    expect(reader).toContain('role="progressbar"');
    expect(reader).toMatch(/Contents|Table of contents/i);
    expect(shell).toContain('href: "/books"');
    expect(shell).toContain('"/book/"');
  });

  it("ships the passage-aware Lumen experience as progressive enhancement", () => {
    const reader = source("components/ReadingEditionReader.tsx");
    const readerStyles = source("components/ReadingEditionReader.module.css");
    const contentModel = source("lib/reading-content.ts");
    const publicDemo = source("app/demo/reading-room/page.tsx");

    expect(reader).toContain("parseReadingDisplayBlocks");
    expect(reader).toContain("IntersectionObserver");
    expect(reader).toContain("LumenField");
    expect(reader).toContain("ReadingSpine");
    expect(reader).toContain("passageId");
    expect(reader).toContain("focusMode");
    expect(reader).toContain("positionReady");
    expect(reader).toContain("saveQueue");
    expect(reader).toContain("pendingHeadingFocus");
    expect(reader).toContain("LongReadingDock");
    expect(reader).toContain("Lumen Voyage");
    expect(reader).toContain("Quest Marks");
    expect(reader).toContain("sightline");
    expect(reader).toMatch(/lumenMode\s*&&\s*<LumenField/);
    expect(reader).not.toContain('id="main-content"');
    // The flowing page leaves arrow keys to the browser; only the bound form
    // turns on them, behind the codex guard.
    const keyHandler = reader.slice(reader.indexOf("const onKeyDown"), reader.indexOf('window.addEventListener("keydown"'));
    expect(keyHandler).toContain("if (!codex || showCover) return;");
    expect(keyHandler.indexOf("if (!codex || showCover) return;"))
      .toBeLessThan(keyHandler.indexOf('event.key === "ArrowRight"'));
    expect(contentModel).toContain("stableReadingHash");
    expect(contentModel).toContain("boundedProseBlocks");
    expect(contentModel).toContain("readingUnitProgress");
    expect(contentModel).toContain("readingBookProgress");
    expect(readerStyles).toContain(".pageHeader");
    expect(readerStyles).toContain(".focusMode");
    expect(readerStyles).toContain(".sightlineHorizon");
    expect(readerStyles).toContain(".restHarbor");
    expect(readerStyles).toContain("overflow-wrap: anywhere");
    expect(readerStyles).toContain("prefers-reduced-motion");
    expect(readerStyles).toContain("forced-colors");
    expect(publicDemo).toContain("Lumen Living Reader Demo");
  });

  it("ships the bound-page form as a real codex, not a styled scroll", () => {
    const reader = source("components/ReadingEditionReader.tsx");
    const readerStyles = source("components/ReadingEditionReader.module.css");
    const geometry = source("lib/codex.ts");

    // Pagination is column-flow measured after layout, not an estimate.
    expect(readerStyles).toContain("column-fill: auto");
    expect(readerStyles).toContain("column-width: var(--codex-page-width");
    expect(reader).toContain("leaves.scrollWidth");
    expect(reader).toContain("codexPageCount");
    expect(geometry).toContain("codexClampPage");

    // A book has running heads, folios, and facing pages.
    expect(readerStyles).toContain(".codexHead");
    expect(readerStyles).toContain(".codexFolios");
    expect(readerStyles).toContain(".codexGutter");
    expect(reader).toContain("codexFolioLabel");

    // Turning must stay reachable without a pointer, and announced.
    expect(reader).toContain('aria-label="Next page"');
    expect(reader).toContain('aria-label="Previous page"');
    expect(reader).toMatch(/setReaderAnnouncement\(codexFolioLabel/);

    // The window itself never scrolls in this form.
    expect(readerStyles).toMatch(/\.codexMode[^{]*\{[^}]*overflow: hidden/);
    // Wear, theme, and type size still apply: the form is not a separate reader.
    expect(reader).toContain("--reader-longform");
    expect(reader).toMatch(/codexOffset\(codexPage/);
  });

  it("offers full-book creation with explicit zero-AI copy and a book destination", () => {
    const create = source("app/create/page.tsx");
    const upload = source("app/api/upload/route.ts");

    expect(create).toContain('id: "book"');
    expect(create).toMatch(/title:\s*"(?:Full book[^"]*|Reading [Ee]dition)"/);
    expect(create).toMatch(/no ai/i);
    expect(create).toMatch(/no credit|0 credits?/i);
    expect(upload).toContain("resolveCreationOutput");
    expect(upload).toContain("createReadingEdition");
    expect(upload).toContain("`/book/${createdReadingEdition.id}`");
  });
});
