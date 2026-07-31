"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AppIcon from "@/components/AppIcon";
import ArtifactCoverImage from "@/components/ArtifactCoverImage";
import CoverImageEditor from "@/components/CoverImageEditor";
import CourseAppearanceFrame from "@/components/CourseAppearanceFrame";
import CourseWorld from "@/components/CourseWorld";
import LongReadingDock from "@/components/LongReadingDock";
import LumenField from "@/components/LumenField";
import PatinaCopy from "@/components/PatinaCopy";
import ReadingSpine from "@/components/ReadingSpine";
import { useActiveReadingTime } from "@/components/useActiveReadingTime";
import {
  accruePatinaDwell,
  derivePatinaMarks,
  emptyPatinaLedger,
  isPatinaLedgerEmpty,
  patinaBinIndex,
  patinaCopyHistory,
  recordPatinaStop,
  recordPatinaVisit,
  sanitizePatinaLedger,
  serializePatinaLedger,
  PATINA_MIN_SESSION_MS,
  type PatinaLedger,
} from "@/lib/patina";
import {
  isSightlineMode,
  sanitizeQuestMarks,
  VOYAGE_GOALS,
  type QuestMark,
  type SightlineMode,
  type VoyageGoal,
} from "@/lib/long-reading";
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
  type CodexLayout,
} from "@/lib/codex";
import {
  parseReadingDisplayBlocks,
  readingBookProgress,
  readingUnitProgress,
  reconcileReadingProgress,
  remainingReadingMinutes,
  type ReadingDisplayBlock,
} from "@/lib/reading-content";
import {
  isReadingAtmosphereMode,
  isReadingTypeface,
  readingAppearance,
  readingThemeSwatch,
  READING_ATMOSPHERES,
  READING_ATMOSPHERE_GROUP_NAMES,
  READING_VIBES,
} from "@/lib/reading-vibe";
import { READING_ATMOSPHERE_GROUPS } from "@/lib/reading-types";
import type {
  ReadingAtmosphereMode,
  ReadingEditionMetadata,
  ReadingForm,
  ReadingProgress,
  ReadingSearchResult,
  ReadingTypeface,
  ReadingUnit,
} from "@/lib/reading-types";
import styles from "./ReadingEditionReader.module.css";

type ReadingWidth = "focused" | "balanced" | "wide";
type VoyageSession = { id: number; goal: VoyageGoal };
type ReadingEditionPreview = {
  book: ReadingEditionMetadata;
  units: ReadingUnit[];
  backHref?: string;
  backLabel?: string;
};
type StoredSettings = {
  fontSize?: number;
  lineHeight?: number;
  width?: ReadingWidth;
  atmosphere?: ReadingAtmosphereMode;
  typeface?: ReadingTypeface;
  form?: ReadingForm;
  patina?: boolean;
  lumen?: boolean;
  focus?: boolean;
  sightline?: SightlineMode;
};

/** "auto" keeps the tuned longform serif each theme was designed around. */
const READER_FONT_STACKS: Record<Exclude<ReadingTypeface, "auto">, string> = {
  editorial: "var(--font-editorial), Georgia, serif",
  literary: "Georgia, \"Times New Roman\", serif",
  modern: "var(--font-manrope), ui-sans-serif, system-ui, sans-serif",
  clear: "Verdana, Arial, sans-serif",
};

function progressKey(bookId: number) {
  return `bookquest.book.${bookId}.progress`;
}

function settingsKey() {
  return "bookquest.reading-room.settings";
}

function questMarksKey(bookId: number) {
  return `bookquest.book.${bookId}.quest-marks`;
}

function patinaKey(bookId: number) {
  return `bookquest.book.${bookId}.patina`;
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

function readStoredJson<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStoredJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private browsing and storage quotas must never block reading.
  }
}

function localProgress(bookId: number): ReadingProgress | null {
  const value = readStoredJson<ReadingProgress | null>(progressKey(bookId), null);
  if (!value || !Number.isInteger(value.unitIndex)) return null;
  return {
    unitIndex: Math.max(0, value.unitIndex),
    unitProgress: clamp(Number(value.unitProgress) || 0, 0, 100),
    overallProgress: clamp(Number(value.overallProgress) || 0, 0, 100),
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : "",
    passageId: typeof value.passageId === "string" ? value.passageId : undefined,
  };
}

function unitLabel(book: ReadingEditionMetadata, index: number) {
  const noun = book.unitKind === "page" ? "Page" : book.unitKind === "chapter" ? "Chapter" : "Section";
  return `${noun} ${index + 1} of ${book.sourceChapterCount}`;
}

function timeLeftLabel(minutes: number) {
  if (minutes <= 0) return "Last passage";
  return minutes === 1 ? "About 1 min left" : `About ${minutes} min left`;
}

function voyageGoalName(goal: (typeof VOYAGE_GOALS)[number]) {
  return goal === "open" ? "Open voyage" : `${goal} minutes`;
}

function voyageGoalDescription(goal: (typeof VOYAGE_GOALS)[number]) {
  if (goal === "open") return "No clock. Keep only active reading time.";
  if (goal === 25) return "A focused chapter-sized journey.";
  if (goal === 45) return "Settle into a substantial reading arc.";
  return "A long horizon with a natural stopping point.";
}

function displayUnitTitle(title: string) {
  return title.replace(/\s+([·—])\s+/gu, " $1 ");
}

function ThemeSwatch({ vibeId, mode }: { vibeId: ReadingEditionMetadata["vibeId"]; mode: ReadingAtmosphereMode }) {
  const swatch = readingThemeSwatch(vibeId, mode);
  const style = {
    "--swatch-page": swatch.page,
    "--swatch-canvas": swatch.canvas,
    "--swatch-ink": swatch.ink,
    "--swatch-accent": swatch.accent,
  } as CSSProperties;
  return <i className={styles.themeSwatch} style={style} aria-hidden="true"><b /><em /></i>;
}

function ReadingBlock({
  block,
  index,
  active,
  nearby,
}: {
  block: ReadingDisplayBlock;
  index: number;
  active: boolean;
  nearby: boolean;
}) {
  const style = {
    "--passage-signal": block.signal,
    "--passage-phase": block.phase,
  } as CSSProperties;
  let content;
  if (block.kind === "heading") {
    const Heading = `h${block.headingLevel ?? 2}` as "h2" | "h3" | "h4";
    content = <Heading className={styles.sourceHeading}>{block.text}</Heading>;
  } else if (block.kind === "list") {
    const List = block.ordered ? "ol" : "ul";
    content = <List className={styles.sourceList}>{block.items.map((item, itemIndex) => <li key={`${block.id}-${itemIndex}`}>{item}</li>)}</List>;
  } else if (block.kind === "quote") {
    content = <blockquote className={styles.sourceQuote}>{block.text}</blockquote>;
  } else {
    content = <p className={styles.sourceParagraph}>{block.text}</p>;
  }

  return (
    <div
      id={block.id}
      data-reading-passage={index}
      data-active={active ? "true" : undefined}
      data-nearby={nearby ? "true" : undefined}
      className={styles.passage}
      style={style}
    >
      <span className={styles.passageMarker} aria-hidden="true">
        <i />
        <small>{String(index + 1).padStart(2, "0")}</small>
      </span>
      {content}
    </div>
  );
}

export default function ReadingEditionReader({
  bookId,
  preview,
}: {
  bookId: number;
  preview?: ReadingEditionPreview;
}) {
  const [book, setBook] = useState<ReadingEditionMetadata | null>(null);
  const [unit, setUnit] = useState<ReadingUnit | null>(null);
  const [unitIndex, setUnitIndex] = useState(0);
  const [progress, setProgress] = useState<ReadingProgress | null>(null);
  const [loading, setLoading] = useState(true);
  const [unitLoading, setUnitLoading] = useState(false);
  const [error, setError] = useState("");
  const [showCover, setShowCover] = useState(false);
  const [lumenMode, setLumenMode] = useState(true);
  const [focusMode, setFocusMode] = useState(false);
  const [sightline, setSightline] = useState<SightlineMode>("off");
  const [voyageSession, setVoyageSession] = useState<VoyageSession | null>(null);
  const [restHarborMilliseconds, setRestHarborMilliseconds] = useState<number | null>(null);
  const [questMarks, setQuestMarks] = useState<QuestMark[]>([]);
  const [questMarksReady, setQuestMarksReady] = useState(false);
  const [atmosphere, setAtmosphere] = useState<ReadingAtmosphereMode>("auto");
  const [typeface, setTypeface] = useState<ReadingTypeface>("auto");
  const [form, setForm] = useState<ReadingForm>("flow");
  const [codexPage, setCodexPage] = useState(0);
  const [codexLayout, setCodexLayout] = useState<CodexLayout>({ spread: 1, pageWidth: 0, gutter: 0, pages: 1 });
  const [patinaEnabled, setPatinaEnabled] = useState(true);
  const [patina, setPatina] = useState<PatinaLedger | null>(null);
  const [fontSize, setFontSize] = useState(19);
  const [lineHeight, setLineHeight] = useState(1.82);
  const [width, setWidth] = useState<ReadingWidth>("balanced");
  const [settingsReady, setSettingsReady] = useState(false);
  const [positionReady, setPositionReady] = useState(false);
  const [navigationToken, setNavigationToken] = useState(0);
  const [activeBlockIndex, setActiveBlockIndex] = useState(0);
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<ReadingSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [atlasOpen, setAtlasOpen] = useState(false);
  const [readerAnnouncement, setReaderAnnouncement] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const codexViewportRef = useRef<HTMLDivElement>(null);
  const codexLeavesRef = useRef<HTMLDivElement>(null);
  const codexPageRef = useRef(0);
  const codexLayoutRef = useRef<CodexLayout>({ spread: 1, pageWidth: 0, gutter: 0, pages: 1 });
  const codexSwipeStart = useRef<{ x: number; y: number } | null>(null);
  const previousForm = useRef<ReadingForm | null>(null);
  const patinaRef = useRef<PatinaLedger | null>(null);
  const patinaDirty = useRef(false);
  const patinaSittingMilliseconds = useRef(0);
  const patinaVisitedBins = useRef(new Set<number>());
  const unitCache = useRef(new Map<number, ReadingUnit>());
  const unitRequest = useRef(0);
  const searchRequest = useRef(0);
  const pendingRestore = useRef(0);
  const pendingPassageRestore = useRef<string | null>(null);
  const pendingHeadingFocus = useRef(false);
  const activeBlockRef = useRef(0);
  const shellRef = useRef<HTMLDivElement>(null);
  const articleRef = useRef<HTMLElement>(null);
  const unitHeadingRef = useRef<HTMLHeadingElement>(null);
  const topbarRef = useRef<HTMLElement>(null);
  const tocDialog = useRef<HTMLDialogElement>(null);
  const appearanceDialog = useRef<HTMLDialogElement>(null);
  const voyageDialog = useRef<HTMLDialogElement>(null);
  const progressRef = useRef<ReadingProgress | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const scrollFrame = useRef<number | null>(null);

  const blocks = useMemo(() => parseReadingDisplayBlocks(unit?.text ?? ""), [unit]);
  const activeBlock = blocks[activeBlockIndex] ?? blocks[0] ?? null;
  const activeMarkId = activeBlock ? `${unitIndex}:${activeBlock.id}` : null;
  const activePassageMarked = Boolean(activeMarkId && questMarks.some((mark) => mark.id === activeMarkId));

  useEffect(() => {
    const settings = readStoredJson<StoredSettings>(settingsKey(), {});
    if (Number.isFinite(settings.fontSize)) setFontSize(clamp(Number(settings.fontSize), 16, 25));
    if (Number.isFinite(settings.lineHeight)) setLineHeight(clamp(Number(settings.lineHeight), 1.55, 2.05));
    if (settings.width === "focused" || settings.width === "balanced" || settings.width === "wide") setWidth(settings.width);
    if (isReadingAtmosphereMode(settings.atmosphere)) setAtmosphere(settings.atmosphere);
    if (isReadingTypeface(settings.typeface)) setTypeface(settings.typeface);
    if (settings.form === "flow" || settings.form === "codex") setForm(settings.form);
    if (typeof settings.patina === "boolean") setPatinaEnabled(settings.patina);
    if (typeof settings.lumen === "boolean") setLumenMode(settings.lumen);
    if (typeof settings.focus === "boolean") setFocusMode(settings.focus);
    if (isSightlineMode(settings.sightline)) setSightline(settings.sightline);
    setSettingsReady(true);
  }, []);

  useEffect(() => {
    if (!settingsReady) return;
    writeStoredJson(settingsKey(), { fontSize, lineHeight, width, atmosphere, typeface, form, patina: patinaEnabled, lumen: lumenMode, focus: focusMode, sightline } satisfies StoredSettings);
  }, [atmosphere, focusMode, form, fontSize, lineHeight, lumenMode, patinaEnabled, settingsReady, sightline, typeface, width]);

  useEffect(() => {
    setQuestMarks(sanitizeQuestMarks(readStoredJson<unknown>(questMarksKey(bookId), [])));
    setQuestMarksReady(true);
  }, [bookId]);

  useEffect(() => {
    if (!questMarksReady) return;
    writeStoredJson(questMarksKey(bookId), questMarks);
  }, [bookId, questMarks, questMarksReady]);

  const unitCount = book?.sourceChapterCount ?? 0;

  useEffect(() => {
    if (unitCount <= 0) return;
    const ledger = sanitizePatinaLedger(readStoredJson<unknown>(patinaKey(bookId), null), unitCount);
    patinaRef.current = ledger;
    patinaVisitedBins.current = new Set();
    patinaSittingMilliseconds.current = 0;
    patinaDirty.current = false;
    setPatina(ledger);
  }, [bookId, unitCount]);

  const flushPatina = useCallback(() => {
    const ledger = patinaRef.current;
    if (!ledger || !patinaDirty.current) return;
    patinaDirty.current = false;
    const serialized = serializePatinaLedger(ledger);
    try {
      if (serialized) localStorage.setItem(patinaKey(bookId), serialized);
    } catch {
      // Private browsing and storage quotas must never block reading.
    }
    setPatina(ledger);
  }, [bookId]);

  // Only visible, active reading accrues wear; the hook excludes hidden tabs,
  // open dialogs, and idle time, exactly as Lumen Voyage counts a voyage.
  useActiveReadingTime((delta) => {
    const ledger = patinaRef.current;
    if (!ledger || unitCount <= 0) return;
    const bin = patinaBinIndex(unitIndex, unitCount, ledger.bins);
    let next = accruePatinaDwell(ledger, bin, delta);
    if (!patinaVisitedBins.current.has(bin)) {
      patinaVisitedBins.current.add(bin);
      next = recordPatinaVisit(next, bin);
    }
    patinaRef.current = next;
    patinaSittingMilliseconds.current += delta;
    patinaDirty.current = true;
  }, patinaEnabled && !showCover && unitCount > 0);

  useEffect(() => {
    if (!patinaEnabled) return;
    const timer = window.setInterval(flushPatina, 15_000);
    return () => {
      window.clearInterval(timer);
      flushPatina();
    };
  }, [flushPatina, patinaEnabled]);

  /** A sitting shorter than the minimum was a glance, and leaves no crease. */
  const endPatinaSitting = useCallback(() => {
    const ledger = patinaRef.current;
    if (!ledger || patinaSittingMilliseconds.current < PATINA_MIN_SESSION_MS) return;
    patinaRef.current = recordPatinaStop(ledger, (progressRef.current?.overallProgress ?? 0) / 100);
    patinaSittingMilliseconds.current = 0;
    patinaDirty.current = true;
    flushPatina();
  }, [flushPatina]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") endPatinaSitting();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      endPatinaSitting();
    };
  }, [endPatinaSitting]);

  const rememberUnit = useCallback((next: ReadingUnit) => {
    unitCache.current.set(next.index, next);
    if (unitCache.current.size <= 7) return;
    const oldest = unitCache.current.keys().next().value as number | undefined;
    if (oldest !== undefined && oldest !== next.index) unitCache.current.delete(oldest);
  }, []);

  const fetchUnit = useCallback(async (index: number) => {
    const cached = unitCache.current.get(index);
    if (cached) return cached;
    if (preview) {
      const fixture = preview.units.find((item) => item.index === index);
      if (!fixture) throw new Error("This part of the demo could not be opened.");
      rememberUnit(fixture);
      return fixture;
    }
    const response = await fetch(`/api/books/${bookId}/units/${index}`, { cache: "no-store" });
    const body = await response.json().catch(() => ({})) as { unit?: ReadingUnit; error?: string };
    if (!response.ok || !body.unit) throw new Error(body.error ?? "This part of the book could not be opened.");
    rememberUnit(body.unit);
    return body.unit;
  }, [bookId, preview, rememberUnit]);

  const syncProgress = useCallback((value: ReadingProgress, keepalive = false) => {
    progressRef.current = value;
    setProgress(value);
    writeStoredJson(progressKey(bookId), value);
    if (preview) return;
    const send = async () => {
      await fetch(`/api/books/${bookId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(value),
        keepalive,
      }).catch(() => undefined);
    };
    saveQueue.current = saveQueue.current.then(send, send);
  }, [bookId, preview]);

  const openUnit = useCallback(async (index: number, restoreAt = 0, passageId?: string) => {
    if (!book || index < 0 || index >= book.sourceChapterCount) return;
    const request = ++unitRequest.current;
    setUnitLoading(true);
    setError("");
    try {
      const next = await fetchUnit(index);
      if (request !== unitRequest.current) return;
      pendingRestore.current = clamp(restoreAt, 0, 100);
      pendingPassageRestore.current = passageId ?? null;
      pendingHeadingFocus.current = true;
      setReaderAnnouncement("");
      setPositionReady(false);
      setNavigationToken((current) => current + 1);
      activeBlockRef.current = 0;
      setActiveBlockIndex(0);
      setUnit(next);
      setUnitIndex(index);
      setShowCover(false);
      tocDialog.current?.close();
      for (const neighbor of [index - 1, index + 1]) {
        if (neighbor >= 0 && neighbor < book.sourceChapterCount) void fetchUnit(neighbor).catch(() => undefined);
      }
    } catch (cause) {
      if (request === unitRequest.current) setError(cause instanceof Error ? cause.message : "This part of the book could not be opened.");
    } finally {
      if (request === unitRequest.current) setUnitLoading(false);
    }
  }, [book, fetchUnit]);

  const load = useCallback(async () => {
    setLoading(true);
    setPositionReady(false);
    setError("");
    try {
      if (preview) {
        const restored = reconcileReadingProgress(preview.book.progress, localProgress(bookId));
        const safeIndex = clamp(restored?.unitIndex ?? 0, 0, Math.max(0, preview.book.sourceChapterCount - 1));
        const first = await fetchUnit(safeIndex);
        setBook(preview.book);
        setProgress(restored);
        progressRef.current = restored;
        setShowCover(!restored || restored.overallProgress < 0.5);
        pendingRestore.current = restored?.unitProgress ?? 0;
        pendingPassageRestore.current = restored?.passageId ?? null;
        setUnit(first);
        setUnitIndex(safeIndex);
        return;
      }
      const response = await fetch(`/api/books/${bookId}`, { cache: "no-store" });
      if (response.status === 401) {
        location.href = `/login?next=/book/${bookId}`;
        return;
      }
      const body = await response.json().catch(() => ({})) as { book?: ReadingEditionMetadata; error?: string };
      if (!response.ok || !body.book) throw new Error(body.error ?? "This book could not be opened.");
      setBook(body.book);
      const restored = reconcileReadingProgress(body.book.progress, localProgress(bookId));
      const safeIndex = clamp(restored?.unitIndex ?? 0, 0, Math.max(0, body.book.sourceChapterCount - 1));
      setProgress(restored);
      progressRef.current = restored;
      setShowCover(!restored || restored.overallProgress < 0.5);
      const first = await fetchUnit(safeIndex);
      rememberUnit(first);
      pendingRestore.current = restored?.unitProgress ?? 0;
      pendingPassageRestore.current = restored?.passageId ?? null;
      setUnit(first);
      setUnitIndex(safeIndex);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "This book could not be opened.");
    } finally {
      setLoading(false);
    }
  }, [bookId, fetchUnit, preview, rememberUnit]);

  useEffect(() => { void load(); }, [load]);

  const codex = form === "codex";

  /** Changing form re-anchors to the passage in hand, in either direction. */
  useEffect(() => {
    if (previousForm.current === null || previousForm.current === form) {
      previousForm.current = form;
      return;
    }
    previousForm.current = form;
    pendingPassageRestore.current = progressRef.current?.passageId ?? null;
    pendingRestore.current = progressRef.current?.unitProgress ?? 0;
    setPositionReady(false);
    setNavigationToken((current) => current + 1);
  }, [form]);

  useEffect(() => {
    if (!book || !unit || showCover || codex) return;
    let secondFrame: number | null = null;
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        const article = articleRef.current;
        if (!article) return;
        const passageId = pendingPassageRestore.current;
        const passage = passageId ? document.getElementById(passageId) : null;
        if (passage && article.contains(passage)) {
          const index = blocks.findIndex((block) => block.id === passageId);
          if (index >= 0) {
            activeBlockRef.current = index;
            setActiveBlockIndex(index);
          }
          const top = window.scrollY + passage.getBoundingClientRect().top - window.innerHeight * .32;
          window.scrollTo({ top: Math.max(0, top), behavior: "auto" });
        } else if (blocks.length > 0) {
          const totalWords = Math.max(1, blocks.reduce((total, block) => total + block.wordCount, 0));
          const targetWords = totalWords * (pendingRestore.current / 100);
          let accumulatedWords = 0;
          let targetIndex = 0;
          for (let index = 0; index < blocks.length; index += 1) {
            accumulatedWords += blocks[index].wordCount;
            targetIndex = index;
            if (accumulatedWords >= targetWords) break;
          }
          const target = article.querySelector<HTMLElement>(`[data-reading-passage="${targetIndex}"]`);
          activeBlockRef.current = targetIndex;
          setActiveBlockIndex(targetIndex);
          if (target) {
            const top = window.scrollY + target.getBoundingClientRect().top - window.innerHeight * .32;
            window.scrollTo({ top: Math.max(0, top), behavior: "auto" });
          }
        } else {
          const headerHeight = topbarRef.current?.offsetHeight ?? 72;
          const articleTop = window.scrollY + article.getBoundingClientRect().top - headerHeight;
          const available = Math.max(0, article.offsetHeight - window.innerHeight + headerHeight + 72);
          window.scrollTo({ top: articleTop + available * (pendingRestore.current / 100), behavior: "auto" });
        }
        pendingRestore.current = 0;
        pendingPassageRestore.current = null;
        if (pendingHeadingFocus.current) {
          unitHeadingRef.current?.focus({ preventScroll: true });
          setReaderAnnouncement(`Opened ${unitLabel(book, unit.index)}: ${unit.title}`);
          pendingHeadingFocus.current = false;
        }
        setPositionReady(true);
      });
    });
    return () => {
      cancelAnimationFrame(firstFrame);
      if (secondFrame !== null) cancelAnimationFrame(secondFrame);
    };
  }, [blocks, book, codex, navigationToken, showCover, unit]);

  useEffect(() => {
    const article = articleRef.current;
    if (!article || showCover || codex || blocks.length === 0) return;
    if (typeof IntersectionObserver === "undefined") return;
    const targets = Array.from(article.querySelectorAll<HTMLElement>("[data-reading-passage]"));
    const visible = new Map<Element, IntersectionObserverEntry>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.set(entry.target, entry);
        else visible.delete(entry.target);
      }
      const viewportAnchor = window.innerHeight * .42;
      const next = [...visible.values()].sort((first, second) => {
        const firstDistance = Math.abs(first.boundingClientRect.top + first.boundingClientRect.height / 2 - viewportAnchor);
        const secondDistance = Math.abs(second.boundingClientRect.top + second.boundingClientRect.height / 2 - viewportAnchor);
        return firstDistance - secondDistance;
      })[0];
      const index = Number(next?.target.getAttribute("data-reading-passage"));
      if (!Number.isInteger(index) || index === activeBlockRef.current) return;
      activeBlockRef.current = index;
      setActiveBlockIndex(index);
    }, { rootMargin: "-24% 0px -50%", threshold: [0, .01, .25, .6] });
    targets.forEach((target) => observer.observe(target));
    return () => observer.disconnect();
  }, [blocks, codex, showCover]);

  useEffect(() => {
    if (!book || !unit || showCover || codex || !positionReady) return;
    const measure = () => {
      const article = articleRef.current;
      if (!article) return;
      const headerHeight = topbarRef.current?.offsetHeight ?? 72;
      const readingAnchor = headerHeight + Math.max(0, window.innerHeight - headerHeight) * .42;
      let passageIndex = clamp(activeBlockRef.current, 0, Math.max(0, blocks.length - 1));
      if (typeof IntersectionObserver === "undefined") {
        const passages = Array.from(article.querySelectorAll<HTMLElement>("[data-reading-passage]"));
        let nearestDistance = Number.POSITIVE_INFINITY;
        for (const candidate of passages) {
          const rect = candidate.getBoundingClientRect();
          const distance = rect.top <= readingAnchor && rect.bottom >= readingAnchor
            ? 0
            : Math.min(Math.abs(rect.top - readingAnchor), Math.abs(rect.bottom - readingAnchor));
          if (distance < nearestDistance) {
            nearestDistance = distance;
            passageIndex = Number(candidate.dataset.readingPassage) || 0;
          }
        }
        if (passageIndex !== activeBlockRef.current) {
          activeBlockRef.current = passageIndex;
          setActiveBlockIndex(passageIndex);
        }
      }
      const passage = article.querySelector<HTMLElement>(`[data-reading-passage="${passageIndex}"]`);
      const passageRect = passage?.getBoundingClientRect();
      const passageFraction = passageRect
        ? clamp((readingAnchor - passageRect.top) / Math.max(1, passageRect.height), 0, 1)
        : 0;
      const unitProgress = readingUnitProgress(blocks, passageIndex, passageFraction);
      const overallProgress = readingBookProgress(book.outline, unitIndex, unitProgress);
      const next: ReadingProgress = {
        unitIndex,
        unitProgress,
        overallProgress,
        updatedAt: new Date().toISOString(),
        passageId: blocks[passageIndex]?.id,
      };
      progressRef.current = next;
      setProgress((current) => !current || current.unitIndex !== next.unitIndex || Math.abs(current.unitProgress - next.unitProgress) >= .5 ? next : current);
      shellRef.current?.style.setProperty("--reader-progress", String(overallProgress));
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => syncProgress(next), 2500);
    };
    const onScroll = () => {
      if (scrollFrame.current !== null) return;
      scrollFrame.current = requestAnimationFrame(() => {
        scrollFrame.current = null;
        measure();
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    measure();
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (scrollFrame.current !== null) cancelAnimationFrame(scrollFrame.current);
      scrollFrame.current = null;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = null;
    };
  }, [blocks, book, codex, focusMode, fontSize, lineHeight, positionReady, showCover, syncProgress, unit, unitIndex, width]);

  /**
   * Codex pagination. The flow is measured after layout, turned into a page
   * count, and the reader's place is re-anchored to the passage they were on,
   * so changing type size re-sets the book without losing the line.
   */
  const paginateCodex = useCallback((restore?: { passageId?: string | null; unitProgress?: number }) => {
    const viewport = codexViewportRef.current;
    const leaves = codexLeavesRef.current;
    if (!viewport || !leaves) return;
    const viewportStyle = getComputedStyle(viewport);
    const available = Math.max(
      1,
      viewport.clientWidth
        - (Number.parseFloat(viewportStyle.paddingLeft) || 0)
        - (Number.parseFloat(viewportStyle.paddingRight) || 0)
    );
    const spread = codexSpread(available);
    const gutter = spread === 2 ? clamp(Math.round(available * .055), 32, 72) : 0;
    const pageWidth = codexPageWidth(available, gutter, spread);
    viewport.style.setProperty("--codex-page-width", `${pageWidth}px`);
    viewport.style.setProperty("--codex-gutter", `${gutter}px`);
    // Snap the text block to whole lines, so a leaf never ends on a sliced one.
    const openHeight = Math.max(
      1,
      viewport.clientHeight
        - (Number.parseFloat(viewportStyle.paddingTop) || 0)
        - (Number.parseFloat(viewportStyle.paddingBottom) || 0)
    );
    const lineHeightPixels = Math.max(1, fontSize * lineHeight);
    leaves.style.height = `${Math.max(lineHeightPixels, Math.floor(openHeight / lineHeightPixels) * lineHeightPixels)}px`;
    const pages = codexPageCount(leaves.scrollWidth, pageWidth, gutter);
    const leavesLeft = leaves.getBoundingClientRect().left;
    const anchorId = restore ? restore.passageId : blocks[activeBlockRef.current]?.id ?? null;
    const anchor = anchorId ? document.getElementById(anchorId) : null;
    const target = anchor && leaves.contains(anchor)
      ? codexPageOfOffset(anchor.getBoundingClientRect().left - leavesLeft, pageWidth, gutter)
      : restore
        ? codexPageForProgress(restore.unitProgress ?? 0, pages, spread)
        : codexPageRef.current;
    const page = codexClampPage(target, pages, spread);
    const layout: CodexLayout = { spread, pageWidth, gutter, pages };
    codexPageRef.current = page;
    codexLayoutRef.current = layout;
    setCodexPage(page);
    setCodexLayout(layout);
  }, [blocks, fontSize, lineHeight]);

  /** Maps the visible spread back onto the passage model the rest of the reader speaks. */
  const syncCodexPosition = useCallback((page: number, layout: CodexLayout) => {
    const leaves = codexLeavesRef.current;
    if (!leaves || !book) return;
    const leavesLeft = leaves.getBoundingClientRect().left;
    const passages = Array.from(leaves.querySelectorAll<HTMLElement>("[data-reading-passage]"));
    let index = activeBlockRef.current;
    for (const passage of passages) {
      const leaf = codexPageOfOffset(passage.getBoundingClientRect().left - leavesLeft, layout.pageWidth, layout.gutter);
      if (leaf >= page && leaf < page + layout.spread) {
        index = Number(passage.dataset.readingPassage) || 0;
        break;
      }
    }
    if (index !== activeBlockRef.current) {
      activeBlockRef.current = index;
      setActiveBlockIndex(index);
    }
    const nextUnitProgress = codexUnitProgress(page, layout.pages, layout.spread);
    const next: ReadingProgress = {
      unitIndex,
      unitProgress: nextUnitProgress,
      overallProgress: readingBookProgress(book.outline, unitIndex, nextUnitProgress),
      updatedAt: new Date().toISOString(),
      passageId: blocks[index]?.id,
    };
    progressRef.current = next;
    setProgress(next);
    shellRef.current?.style.setProperty("--reader-progress", String(next.overallProgress));
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => syncProgress(next), 2500);
  }, [blocks, book, syncProgress, unitIndex]);

  useEffect(() => {
    if (!codex || showCover || !unit) return;
    const viewport = codexViewportRef.current;
    if (!viewport) return;
    const restore = { passageId: pendingPassageRestore.current, unitProgress: pendingRestore.current };
    const frame = requestAnimationFrame(() => {
      paginateCodex(restore);
      pendingRestore.current = 0;
      pendingPassageRestore.current = null;
      if (pendingHeadingFocus.current && book) {
        unitHeadingRef.current?.focus({ preventScroll: true });
        setReaderAnnouncement(`Opened ${unitLabel(book, unit.index)}: ${unit.title}`);
        pendingHeadingFocus.current = false;
      }
      setPositionReady(true);
      syncCodexPosition(codexPageRef.current, codexLayoutRef.current);
    });
    // Focus landing in a clipped leaf would scroll the box and desync the turn.
    const holdPosition = () => {
      if (viewport.scrollLeft !== 0) viewport.scrollLeft = 0;
      if (viewport.scrollTop !== 0) viewport.scrollTop = 0;
    };
    viewport.addEventListener("scroll", holdPosition, { passive: true });
    if (typeof ResizeObserver === "undefined") return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("scroll", holdPosition);
    };
    let settle: number | null = null;
    const observer = new ResizeObserver(() => {
      if (settle !== null) window.clearTimeout(settle);
      settle = window.setTimeout(() => paginateCodex(), 120);
    });
    observer.observe(viewport);
    return () => {
      cancelAnimationFrame(frame);
      if (settle !== null) window.clearTimeout(settle);
      viewport.removeEventListener("scroll", holdPosition);
      observer.disconnect();
    };
  }, [blocks, book, codex, fontSize, lineHeight, navigationToken, paginateCodex, showCover, syncCodexPosition, typeface, unit, width]);

  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === "hidden" && progressRef.current) syncProgress(progressRef.current, true);
    };
    document.addEventListener("visibilitychange", flush);
    return () => document.removeEventListener("visibilitychange", flush);
  }, [syncProgress]);

  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    if (progressRef.current) writeStoredJson(progressKey(bookId), progressRef.current);
  }, [bookId]);

  useEffect(() => {
    const signal = activeBlock?.signal ?? .5;
    const phase = activeBlock?.phase ?? .5;
    shellRef.current?.style.setProperty("--lumen-x", `${52 + phase * 9}%`);
    shellRef.current?.style.setProperty("--lumen-y", `${24 + phase * 18}%`);
    shellRef.current?.style.setProperty("--lumen-scale", String(.82 + signal * .25));
    shellRef.current?.style.setProperty("--lumen-strength", `${4 + signal * 5}%`);
  }, [activeBlock]);

  useEffect(() => {
    const request = ++searchRequest.current;
    if (!book || query.trim().length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    if (preview) {
      const needle = query.trim().toLowerCase();
      const results = preview.units
        .filter((item) => `${item.title}\n${item.text}`.toLowerCase().includes(needle))
        .slice(0, 24)
        .map((item) => ({ index: item.index, title: item.title, snippet: item.text.replace(/\s+/g, " ").slice(0, 180) }));
      if (request === searchRequest.current) {
        setSearchResults(results);
        setSearching(false);
      }
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void fetch(`/api/books/${bookId}?q=${encodeURIComponent(query.trim())}`, { signal: controller.signal, cache: "no-store" })
        .then((response) => response.json())
        .then((body: { results?: ReadingSearchResult[] }) => {
          if (request === searchRequest.current) setSearchResults(body.results ?? []);
        })
        .catch(() => undefined)
        .finally(() => {
          if (request === searchRequest.current) setSearching(false);
        });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [book, bookId, preview, query]);

  const moveTo = useCallback((nextIndex: number, completingCurrent = false, restoreAt = 0, passageId?: string) => {
    if (!book) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    if (progressRef.current) {
      const current = completingCurrent
        ? { ...progressRef.current, unitProgress: 100, overallProgress: readingBookProgress(book.outline, unitIndex, 100), updatedAt: new Date().toISOString() }
        : progressRef.current;
      syncProgress(current);
    }
    void openUnit(nextIndex, restoreAt, passageId);
  }, [book, openUnit, syncProgress, unitIndex]);

  /** A turn past either edge of a chapter carries on into the next one. */
  const turnCodex = useCallback((direction: 1 | -1) => {
    if (!book) return;
    const layout = codexLayoutRef.current;
    const current = codexPageRef.current;
    const requested = current + direction * layout.spread;
    if (requested < 0) {
      if (unitIndex > 0) moveTo(unitIndex - 1, false, 100);
      return;
    }
    const page = codexClampPage(requested, layout.pages, layout.spread);
    if (page === current) {
      if (direction === 1 && unitIndex < book.sourceChapterCount - 1) moveTo(unitIndex + 1, true);
      return;
    }
    codexPageRef.current = page;
    setCodexPage(page);
    syncCodexPosition(page, layout);
    setReaderAnnouncement(codexFolioLabel(page, layout.pages, layout.spread));
  }, [book, moveTo, syncCodexPosition, unitIndex]);

  const finishReading = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    if (progressRef.current) syncProgress({ ...progressRef.current, unitProgress: 100, overallProgress: 100, updatedAt: new Date().toISOString() });
    setVoyageSession(null);
  }, [syncProgress]);

  const toggleQuestMark = useCallback(() => {
    if (!activeBlock || !unit) return;
    const id = `${unitIndex}:${activeBlock.id}`;
    const alreadyMarked = questMarks.some((mark) => mark.id === id);
    setQuestMarks((current) => alreadyMarked
      ? current.filter((mark) => mark.id !== id)
      : [{
          id,
          unitIndex,
          unitTitle: unit.title,
          passageId: activeBlock.id,
          excerpt: activeBlock.text.replace(/\s+/gu, " ").trim().slice(0, 180),
          createdAt: new Date().toISOString(),
        }, ...current].slice(0, 200));
    setReaderAnnouncement(alreadyMarked ? "Quest Mark removed from this passage." : "Passage saved as a private Quest Mark in this browser.");
  }, [activeBlock, questMarks, unit, unitIndex]);

  const startVoyage = useCallback((goal: VoyageGoal) => {
    setRestHarborMilliseconds(null);
    setVoyageSession({ id: Date.now(), goal });
    setReaderAnnouncement(goal === "open" ? "Open Lumen Voyage started." : `${goal}-minute Lumen Voyage started.`);
  }, []);

  const endVoyage = useCallback(() => {
    setVoyageSession(null);
    setRestHarborMilliseconds(null);
    setReaderAnnouncement("Lumen Voyage ended. Your reading position is saved.");
  }, []);

  const reachRestHarbor = useCallback((activeMilliseconds: number) => {
    setVoyageSession(null);
    setRestHarborMilliseconds(activeMilliseconds);
    setReaderAnnouncement("You reached a natural stopping point. Continue when you are ready.");
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']") || document.querySelector("dialog[open]")) return;
      if (event.altKey && event.key.toLowerCase() === "l") {
        event.preventDefault();
        setLumenMode((current) => !current);
        return;
      }
      if (event.altKey && event.key.toLowerCase() === "p") {
        event.preventDefault();
        setForm((current) => current === "codex" ? "flow" : "codex");
        return;
      }
      if (!codex || showCover) return;
      const forward = event.key === "ArrowRight" || event.key === "PageDown" || (event.key === " " && !event.shiftKey);
      const back = event.key === "ArrowLeft" || event.key === "PageUp" || (event.key === " " && event.shiftKey);
      if (!forward && !back) return;
      event.preventDefault();
      turnCodex(forward ? 1 : -1);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [codex, showCover, turnCodex]);

  function rebindCopy() {
    if (!book || !confirm(`Rebind “${book.title}”? Its wear and the record behind it are cleared. This cannot be undone.`)) return;
    const fresh = emptyPatinaLedger(book.sourceChapterCount);
    patinaRef.current = fresh;
    patinaVisitedBins.current = new Set();
    patinaSittingMilliseconds.current = 0;
    patinaDirty.current = true;
    flushPatina();
    setReaderAnnouncement("This copy was rebound. Its wear is cleared.");
  }

  async function removeBook() {
    if (preview) return;
    if (!book || !confirm(`Remove “${book.title}” and its saved reading progress? This cannot be undone.`)) return;
    setDeleteError("");
    const response = await fetch(`/api/books/${book.id}`, { method: "DELETE" });
    if (!response.ok) {
      const body = await response.json().catch(() => ({})) as { error?: string };
      setDeleteError(body.error ?? "The book could not be removed.");
      return;
    }
    location.href = "/books";
  }

  if (loading) return <main className={styles.loadingPage} aria-label="Opening Reading Edition"><p role="status" className="screen-reader-text">Opening Reading Edition…</p><div className="skeleton" /><div className="skeleton" /></main>;
  if (!book || !unit) return <main className={styles.messagePage}><AppIcon name="library" /><h1 className="display">We could not open this book.</h1><p role="alert">{error || "The Reading Edition returned no content."}</p><div><button type="button" onClick={() => void load()} className="btn-primary">Try again</button><Link href={preview?.backHref ?? "/books"} className="quiet-button">Return to {preview?.backLabel ?? "Reading Room"}</Link></div></main>;

  const appearance = readingAppearance(book.vibeId, atmosphere, typeface);
  const activeTheme = READING_ATMOSPHERES.find((theme) => theme.id === atmosphere);
  const roomName = activeTheme?.name ?? READING_VIBES[book.vibeId].name;
  const visibleProgress = progress?.overallProgress ?? 0;
  const unitProgress = progress?.unitIndex === unitIndex ? progress.unitProgress : 0;
  const chapterMinutesLeft = remainingReadingMinutes(blocks, activeBlockIndex);
  const remainingBookWords = Math.max(0, Math.round(book.wordCount * (1 - visibleProgress / 100)));
  const bookMinutesLeft = remainingBookWords > 0 ? Math.max(1, Math.ceil(remainingBookWords / 230)) : 0;
  const articleStyle = {
    "--reader-font-size": `${fontSize}px`,
    "--reader-line-height": lineHeight,
    "--reader-measure": width === "focused" ? "36rem" : width === "wide" ? "50rem" : "43rem",
    ...(typeface === "auto" ? {} : { "--reader-longform": READER_FONT_STACKS[typeface] }),
  } as CSSProperties;
  const dialStyle = { "--dial-progress": `${unitProgress * 3.6}deg` } as CSSProperties;
  const sightlineStyle = { "--sightline-height": `${Math.round(fontSize * lineHeight * 3 + 18)}px` } as CSSProperties;
  const voyageModeActive = Boolean(voyageSession || sightline !== "off" || focusMode);
  // High contrast keeps its promise: no decorative layer over the copy.
  const patinaVisible = patinaEnabled && patina !== null && appearance.surface !== "contrast";
  const patinaSeed = `${book.id}:${book.title}`;
  const patinaMarks = patina ? derivePatinaMarks(patina, book.outline, { seed: patinaSeed }) : null;
  const copyHistory = patinaMarks
    ? patinaCopyHistory(patinaMarks, { unitKind: book.unitKind, questMarkCount: questMarks.length })
    : [];

  const codexActive = codex && !showCover;
  const codexStyle = { "--codex-offset": codexOffset(codexPage, codexLayout.pageWidth, codexLayout.gutter) } as CSSProperties;
  const codexOpenStyle = {
    "--codex-page-width": `${codexLayout.pageWidth}px`,
    "--codex-gutter": `${codexLayout.gutter}px`,
  } as CSSProperties;
  const codexOnFirstPage = codexAtStart(codexPage) && unitIndex === 0;
  const codexOnLastPage = codexAtEnd(codexPage, codexLayout.pages, codexLayout.spread)
    && unitIndex >= book.sourceChapterCount - 1;
  const unitOpening = <header className={`${styles.unitHeader} ${book.unitKind === "page" ? styles.pageHeader : ""}`}>
    <div className={styles.chapterScene}><CourseWorld seed={`${book.id}:${unitIndex}:${unit.title}`} theme={appearance.worldTheme} title={unit.title} progress={unitProgress} mood="dusk" className={styles.world} /></div>
    <span className={styles.chapterNumber} aria-hidden="true">{String(unitIndex + 1).padStart(2, "0")}</span>
    <div className={styles.unitHeaderCopy}>
      <p>{unitLabel(book, unitIndex)}</p>
      <h1 ref={unitHeadingRef} id={`reading-unit-${book.id}-${unitIndex}`} className="display" tabIndex={-1}>{displayUnitTitle(unit.title)}</h1>
      <div className={styles.chapterMeta}><span>{unit.wordCount.toLocaleString()} words</span><span>{timeLeftLabel(chapterMinutesLeft)}</span><span>{bookMinutesLeft > 0 ? `${bookMinutesLeft} min in book` : "Book complete"}</span></div>
    </div>
  </header>;
  const unitProse = <div className={styles.prose}>{blocks.map((block, index) => <ReadingBlock key={block.id} block={block} index={index} active={index === activeBlockIndex} nearby={Math.abs(index - activeBlockIndex) === 1} />)}</div>;

  return <CourseAppearanceFrame appearance={appearance} className={`${styles.themeFrame} ${lumenMode ? styles.lumenMode : ""} ${focusMode ? styles.focusMode : ""} ${voyageSession ? styles.voyageMode : ""} ${sightline === "passage" ? styles.passageSightlineMode : ""} ${codexActive ? styles.codexMode : ""}`}>
    <div ref={shellRef} className={styles.shell}>
      {lumenMode && <LumenField seed={`${book.id}:${book.title}:${unitIndex}`} progress={visibleProgress} signal={activeBlock?.signal ?? .5} enabled intensity={appearance.surface === "contrast" ? "quiet" : "normal"} />}
      {sightline === "horizon" && !showCover && <div className={styles.sightlineHorizon} style={sightlineStyle} aria-hidden="true"><span /></div>}
      <header ref={topbarRef} className={styles.topbar}>
        <div className={styles.topbarInner}>
          <Link href={preview?.backHref ?? "/books"} className={styles.backLink} aria-label={`Return to ${preview?.backLabel ?? "Reading Room"}`}><span aria-hidden="true">←</span><span>{preview?.backLabel ?? "Reading Room"}</span></Link>
          <div className={styles.titleLockup}><strong>{book.title}</strong><span>{showCover ? "Lumen Reading Edition" : `${Math.round(visibleProgress)}% · ${unitLabel(book, unitIndex)}`}</span></div>
          <div className={styles.topActions}>
            <button type="button" onClick={() => { setAtlasOpen(true); tocDialog.current?.showModal(); }} aria-label="Open book path and search"><AppIcon name="library" /><span>Book path</span></button>
            <button type="button" onClick={() => appearanceDialog.current?.showModal()} aria-label="Open reading appearance"><span aria-hidden="true">Aa</span><span>Vibe</span></button>
            <button type="button" onClick={() => setLumenMode((current) => !current)} aria-pressed={lumenMode} aria-label={lumenMode ? "Turn off Lumen reading light" : "Turn on Lumen reading light"}><AppIcon name="spark" /><span>Lumen</span></button>
            <button type="button" onClick={() => voyageDialog.current?.showModal()} aria-pressed={voyageModeActive} aria-label="Open Lumen Voyage long-reading modes"><AppIcon name="compass" /><span>Voyage</span></button>
          </div>
        </div>
        <div className={styles.headerProgress} role="progressbar" aria-label={`Reading progress through ${book.title}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(visibleProgress)}><span style={{ width: `${visibleProgress}%` }} /></div>
      </header>

      {showCover ? <main className={styles.coverLayout}>
        <section className={styles.cover}>
          <div className={styles.coverCopy}>
            <p>BookQuest · Lumen Edition</p>
            <h1 className="display">{book.title}</h1>
            <p className={styles.vibeNote}>{roomName} · Lumen keeps a gentle light on the passage you are reading. It uses no model calls or AI credits.</p>
            <dl className={styles.coverStats}>
              <div><dt>Full text</dt><dd>{book.wordCount.toLocaleString()} words</dd></div>
              <div><dt>Reading time</dt><dd>About {book.estimatedMinutes} min</dd></div>
              <div><dt>{book.unitKind === "page" ? "Pages" : book.unitKind === "chapter" ? "Chapters" : "Sections"}</dt><dd>{book.sourceChapterCount}</dd></div>
            </dl>
            <button type="button" onClick={() => void openUnit(unitIndex, progress?.unitProgress ?? 0, progress?.passageId)} className={styles.beginButton}>{visibleProgress > 0 ? "Continue where you left off" : "Enter the living page"}<AppIcon name="arrow" /></button>
            <small>{preview ? "Original words preserved · demo progress stays in this browser · no AI credits while reading" : "Original words preserved · private to your account · no AI credits while reading"}</small>
          </div>
          <div className={styles.coverWorld}><CourseWorld seed={`${book.id}:${book.title}`} theme={appearance.worldTheme} title={book.title} progress={visibleProgress} className={styles.world} /><ArtifactCoverImage kind="book" artifactId={book.id} contentHash={book.coverHash} variant="book" priority /></div>
          {patinaVisible && patina && <PatinaCopy ledger={patina} outline={book.outline} seed={patinaSeed} />}
        </section>
      </main> : <div className={styles.readerLayout}>
        <aside className={styles.contentsRail}>
          <ReadingSpine outline={book.outline} currentIndex={unitIndex} unitProgress={unitProgress} onSelect={(index) => moveTo(index)} />
        </aside>

        <main className={styles.readingColumn}>
          {error && <p role="alert" className={styles.inlineError}>{error} <button type="button" onClick={() => void openUnit(unitIndex, progress?.unitProgress ?? 0, progress?.passageId)}>Try again</button></p>}
          <article ref={articleRef} className={`${styles.readingPaper} ${unitLoading ? styles.unitLoading : ""}`} style={articleStyle} aria-busy={unitLoading} aria-labelledby={`reading-unit-${book.id}-${unitIndex}`}>
            {codexActive ? <div className={styles.codexBook}>
              <div className={styles.codexHead} aria-hidden="true"><span>{book.title}</span><span>{displayUnitTitle(unit.title)}</span></div>
              <div
                ref={codexViewportRef}
                className={styles.codexViewport}
                style={codexOpenStyle}
                onPointerDown={(event) => { codexSwipeStart.current = { x: event.clientX, y: event.clientY }; }}
                onPointerUp={(event) => {
                  const start = codexSwipeStart.current;
                  codexSwipeStart.current = null;
                  if (!start) return;
                  const deltaX = event.clientX - start.x;
                  if (Math.abs(deltaX) < 48 || Math.abs(event.clientY - start.y) > Math.abs(deltaX)) return;
                  turnCodex(deltaX < 0 ? 1 : -1);
                }}
              >
                <button type="button" className={styles.codexTurnZone} onClick={() => turnCodex(-1)} disabled={codexOnFirstPage} aria-label="Previous page" />
                <div ref={codexLeavesRef} className={styles.codexLeaves} style={codexStyle}>
                  {unitOpening}
                  {unitProse}
                </div>
                <button type="button" className={styles.codexTurnZone} onClick={() => turnCodex(1)} disabled={codexOnLastPage} aria-label="Next page" />
                {codexLayout.spread === 2 && <span className={styles.codexGutter} aria-hidden="true" />}
              </div>
              <div className={styles.codexFolios}>
                <button type="button" onClick={() => turnCodex(-1)} disabled={codexOnFirstPage} aria-label="Previous page"><span aria-hidden="true">‹</span></button>
                <p>
                  {codexFolioLabel(codexPage, codexLayout.pages, codexLayout.spread)}
                  {codexAtEnd(codexPage, codexLayout.pages, codexLayout.spread) && unit.nextTitle
                    ? <span className={styles.codexCatchword}>Turn for {unit.nextTitle}</span>
                    : null}
                </p>
                <button type="button" onClick={() => turnCodex(1)} disabled={codexOnLastPage} aria-label="Next page"><span aria-hidden="true">›</span></button>
              </div>
            </div> : null}
            {codexActive ? null : unitOpening}
            {codexActive ? null : unitProse}
            <footer className={styles.unitFooter}>
              {unitIndex > 0 ? <button type="button" onClick={() => moveTo(unitIndex - 1)}><span>Previous</span><strong>{unit.previousTitle}</strong></button> : <span />}
              {unitIndex < book.sourceChapterCount - 1 ? <button type="button" onClick={() => moveTo(unitIndex + 1, true)}><span>Next</span><strong>{unit.nextTitle}</strong></button> : <Link href={preview?.backHref ?? "/books"} onClick={finishReading}><span>Finished</span><strong>{preview ? "Return to demo gallery" : "Return to your shelf"}</strong></Link>}
            </footer>
          </article>
        </main>

        <aside className={styles.lumenCompass} aria-label="Live reading position">
          {voyageSession ? <LongReadingDock
            key={voyageSession.id}
            goal={voyageSession.goal}
            activePassageId={activeBlock?.id ?? null}
            passageLabel={`Passage ${Math.min(blocks.length, activeBlockIndex + 1)} of ${blocks.length}`}
            marked={activePassageMarked}
            onToggleMark={toggleQuestMark}
            onEnd={endVoyage}
            onHarbor={reachRestHarbor}
          /> : <div className={styles.compassCard}>
            <div className={styles.lumenDial} style={dialStyle}><span><strong>{Math.round(unitProgress)}%</strong><small>{book.unitKind}</small></span></div>
            <p className={styles.compassEyebrow}><AppIcon name="spark" /> Lumen</p>
            <strong>Passage {Math.min(blocks.length, activeBlockIndex + 1)} of {blocks.length}</strong>
            <span>{timeLeftLabel(chapterMinutesLeft)}</span>
            <div className={styles.compassActions}>
              <button type="button" onClick={toggleQuestMark} aria-pressed={activePassageMarked}><AppIcon name="bookmark" />{activePassageMarked ? "Marked" : "Mark"}</button>
              <button type="button" onClick={() => setLumenMode((current) => !current)} aria-pressed={lumenMode}>{lumenMode ? "Quiet light" : "Wake light"}</button>
            </div>
            <small>Alt + L toggles Lumen</small>
          </div>}
        </aside>
      </div>}

      {restHarborMilliseconds !== null && <section className={styles.restHarbor} aria-labelledby={`rest-harbor-${book.id}`}>
        <div className={styles.harborGlow} aria-hidden="true"><AppIcon name="spark" /></div>
        <div><p>Natural stopping point · {Math.max(1, Math.round(restHarborMilliseconds / 60_000))} active min</p><h2 id={`rest-harbor-${book.id}`} className="display">You reached a quiet harbor.</h2><span>Look away, move a little, or continue when the next page is calling.</span></div>
        <div className={styles.harborActions}><button type="button" onClick={() => startVoyage(10)}>Continue 10 min</button><button type="button" onClick={() => setRestHarborMilliseconds(null)}>End for now</button></div>
        <span className="screen-reader-text" role="status" aria-live="polite">You reached a natural stopping point.</span>
      </section>}

      <p className="screen-reader-text" role="status" aria-live="polite">{unitLoading ? "Opening the next part." : readerAnnouncement}</p>

      <dialog ref={tocDialog} className={`${styles.dialog} ${styles.atlasDialog}`} aria-labelledby={`book-atlas-${book.id}`} onClose={() => { setQuery(""); setAtlasOpen(false); }}>
        <header><div><p>See the whole book at a glance</p><h2 id={`book-atlas-${book.id}`} className="display">Book atlas</h2></div><button type="button" onClick={() => tocDialog.current?.close()} aria-label="Close book atlas">×</button></header>
        <label className={styles.searchLabel}>Find in this book<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search the full text" /></label>
        <div className={styles.dialogBody}>
          {atlasOpen ? query.trim().length >= 2 ? <div className={styles.searchResults} aria-live="polite"><p>{searching ? "Searching…" : `${searchResults.length} matching ${searchResults.length === 1 ? "section" : "sections"}`}</p>{searchResults.map((result) => <button key={result.index} type="button" onClick={() => moveTo(result.index)}><strong>{result.title}</strong><span>{result.snippet}</span></button>)}</div> : <>
            <div className={styles.atlasSummary}>
              <button type="button" onClick={() => { setShowCover(true); tocDialog.current?.close(); }}><span className={styles.atlasCover}><CourseWorld seed={`${book.id}:${book.title}:atlas`} theme={appearance.worldTheme} title={book.title} progress={visibleProgress} className={styles.world} /><ArtifactCoverImage kind="book" artifactId={book.id} contentHash={book.coverHash} variant="book" /></span><span><small>Lumen Edition</small><strong>{book.title}</strong><em>{Math.round(visibleProgress)}% explored · {bookMinutesLeft > 0 ? `${bookMinutesLeft} min left` : "complete"}</em></span></button>
            </div>
            {questMarks.length > 0 && <section className={styles.questMarks} aria-labelledby={`quest-marks-${book.id}`}>
              <header><div><p>Private return trail</p><h3 id={`quest-marks-${book.id}`}>Quest Marks</h3></div><span>{questMarks.length}</span></header>
              <div>{questMarks.map((mark) => <button key={mark.id} type="button" onClick={() => moveTo(mark.unitIndex, false, 0, mark.passageId)}><small>{mark.unitTitle}</small><strong>{mark.excerpt}</strong></button>)}</div>
              <p>Saved in this browser. Open a marked passage and use Mark again to remove it.</p>
            </section>}
            <ReadingSpine outline={book.outline} currentIndex={unitIndex} unitProgress={unitProgress} onSelect={(index) => moveTo(index)} variant="atlas" />
          </> : null}
        </div>
      </dialog>

      <dialog ref={voyageDialog} className={`${styles.dialog} ${styles.voyageDialog}`} aria-labelledby={`lumen-voyage-${book.id}`}>
        <header><div><p>Long-read studio</p><h2 id={`lumen-voyage-${book.id}`} className="display">Lumen Voyage</h2></div><button type="button" onClick={() => voyageDialog.current?.close()} aria-label="Close Lumen Voyage controls">×</button></header>
        <div className={styles.voyageBody}>
          <section className={styles.voyageIntro}>
            <div><p>{voyageSession ? "Voyage in progress" : "Choose a reading horizon"}</p><h3>{voyageSession ? (voyageSession.goal === "open" ? "Open destination" : `${voyageSession.goal}-minute destination`) : "Read longer without turning it into a race."}</h3><span>Only visible, recently active reading time counts. Stops wait for a passage boundary.</span></div>
            <AppIcon name="compass" />
          </section>

          <fieldset><legend>Destination</legend><div className={styles.voyageGoalGrid}>{VOYAGE_GOALS.map((goal) => <button key={goal} type="button" onClick={() => startVoyage(goal)} aria-pressed={voyageSession?.goal === goal}><span>{voyageGoalName(goal)}</span><small>{voyageGoalDescription(goal)}</small></button>)}</div>{voyageSession && <button type="button" className={styles.endVoyageButton} onClick={endVoyage}>End current voyage</button>}</fieldset>

          <fieldset><legend>Sightline</legend><p className={styles.fieldIntro}>A visual tracking layer that never rewrites, hides, or fades the source text.</p><div className={styles.sightlineGrid}>{([
            ["off", "Natural", "The original Lumen page"],
            ["horizon", "Horizon", "A three-line reading ribbon"],
            ["passage", "Passage", "Frame the live passage"],
          ] as const).map(([mode, name, description]) => <label key={mode}><input type="radio" name="reading-sightline" value={mode} checked={sightline === mode} onChange={() => setSightline(mode)} /><span><strong>{name}</strong><small>{description}</small></span></label>)}</div></fieldset>

          <fieldset><legend>Sanctuary</legend><label className={styles.lumenToggle}><input type="checkbox" checked={focusMode} onChange={(event) => setFocusMode(event.target.checked)} /><span aria-hidden="true"><i /></span><strong>Quiet the room</strong><small>Hide the Book Spine and ordinary compass. Active Voyage controls remain within reach.</small></label></fieldset>

          <section className={styles.trailSummary}><div><p>Return trail</p><strong>{questMarks.length === 0 ? "No Quest Marks yet" : `${questMarks.length} saved ${questMarks.length === 1 ? "passage" : "passages"}`}</strong><span>Marks stay private in this browser and appear inside Book Atlas.</span></div><button type="button" onClick={toggleQuestMark} aria-pressed={activePassageMarked} disabled={showCover || !activeBlock}><AppIcon name="bookmark" />{activePassageMarked ? "Remove current mark" : "Mark current passage"}</button></section>

          <p className={styles.voyagePrivacy}><AppIcon name="lock" /> Voyage runs locally. No AI calls, credits, sound, streak pressure, or source rewriting.</p>
        </div>
      </dialog>

      <dialog ref={appearanceDialog} className={styles.dialog} aria-labelledby={`reading-vibe-${book.id}`}>
        <header><div><p>Make the room yours</p><h2 id={`reading-vibe-${book.id}`} className="display">Reading vibe</h2></div><button type="button" onClick={() => appearanceDialog.current?.close()} aria-label="Close reading appearance">×</button></header>
        <div className={styles.settingsBody}>
          <fieldset><legend>Reading form</legend><div className={styles.modeGrid}>{([
            ["flow", "Flowing page", "One continuous column you scroll."],
            ["codex", "Bound pages", "Real pages you turn. No scrollbar."],
          ] as const).map(([option, name, description]) => <label key={option} className={styles.formOption}><input type="radio" name="reading-form" value={option} checked={form === option} onChange={() => setForm(option)} /><span><strong>{name}</strong><small>{description}</small></span></label>)}</div><small>Alt + P switches form. Bound pages keeps your place, your type size, and your theme.</small></fieldset>
          <fieldset><legend>Living page</legend>
            <label className={styles.lumenToggle}><input type="checkbox" checked={lumenMode} onChange={(event) => setLumenMode(event.target.checked)} /><span aria-hidden="true"><i /></span><strong>Lumen reading light</strong><small>Follows your active passage and evolves with progress. No AI, sound, or rewritten text.</small></label>
            <label className={`${styles.lumenToggle} ${styles.stackedToggle}`}><input type="checkbox" checked={patinaEnabled} onChange={(event) => setPatinaEnabled(event.target.checked)} /><span aria-hidden="true"><i /></span><strong>Patina</strong><small>This copy shows its reading: the fore-edge darkens where you linger, the spine creases where you stop. Turning this off hides the wear without clearing it.</small></label>
            <small>Keyboard shortcut: Alt + L. Reduced-motion preferences are respected automatically.</small>
          </fieldset>
          <fieldset><legend>This copy</legend>
            <div className={styles.copyHistory}>
              {copyHistory.map((sentence) => <p key={sentence}>{sentence}</p>)}
            </div>
            <button type="button" className={styles.rebindButton} onClick={rebindCopy} disabled={!patina || isPatinaLedgerEmpty(patina)}>Rebind this copy</button>
            <small>Rebinding clears the wear and the record behind it. This cannot be undone. Nothing here leaves your browser, and no times of day are ever stored.</small>
          </fieldset>
          {!preview && <fieldset><legend>Book cover</legend><div className={styles.coverSettingPreview} aria-label="Current book cover preview"><CourseWorld seed={`${book.id}:${book.title}:settings`} theme={appearance.worldTheme} title={book.title} progress={visibleProgress} className={styles.world} /><ArtifactCoverImage kind="book" artifactId={book.id} contentHash={book.coverHash} variant="book" /></div><CoverImageEditor kind="book" artifactId={book.id} title={book.title} coverHash={book.coverHash} compact onChanged={(coverHash) => setBook((current) => current ? { ...current, coverHash } : current)} /></fieldset>}
          <fieldset><legend>Reading theme</legend>
            <div className={styles.themeGrid}>
              <label className={styles.themeCard}>
                <input type="radio" name="reading-atmosphere" value="auto" checked={atmosphere === "auto"} onChange={() => setAtmosphere("auto")} />
                <span><ThemeSwatch vibeId={book.vibeId} mode="auto" /><strong>Auto · {READING_VIBES[book.vibeId].name}</strong><small>{READING_VIBES[book.vibeId].description}</small></span>
              </label>
            </div>
            {READING_ATMOSPHERE_GROUPS.map((group) => <div key={group} className={styles.themeGroup}>
              <p>{READING_ATMOSPHERE_GROUP_NAMES[group]}</p>
              <div className={styles.themeGrid}>{READING_ATMOSPHERES.filter((theme) => theme.group === group).map((theme) => <label key={theme.id} className={styles.themeCard}>
                <input type="radio" name="reading-atmosphere" value={theme.id} checked={atmosphere === theme.id} onChange={() => setAtmosphere(theme.id)} />
                <span><ThemeSwatch vibeId={book.vibeId} mode={theme.id} /><strong>{theme.name}</strong><small>{theme.description}</small></span>
              </label>)}</div>
            </div>)}
            <small>Every theme is a fixed local palette. Auto uses deterministic source signals and never calls an AI model.</small>
          </fieldset>
          <fieldset><legend>Type style</legend><div className={styles.modeGrid}>{([
            ["auto", "Theme default"],
            ["editorial", "Editorial"],
            ["literary", "Literary"],
            ["modern", "Modern"],
            ["clear", "Clear"],
          ] as const).map(([option, name]) => <label key={option}><input type="radio" name="reading-typeface" value={option} checked={typeface === option} onChange={() => setTypeface(option)} /><span data-reading-typeface={option}>{name}</span></label>)}</div><small>Sets the typeface of the book text itself. Clear uses a wide sans-serif that many readers with dyslexia prefer.</small></fieldset>
          <fieldset><legend>Text size</legend><div className={styles.stepper}><button type="button" onClick={() => setFontSize((value) => clamp(value - 1, 16, 25))} disabled={fontSize <= 16} aria-label="Decrease text size">A−</button><span>{fontSize}px</span><button type="button" onClick={() => setFontSize((value) => clamp(value + 1, 16, 25))} disabled={fontSize >= 25} aria-label="Increase text size">A+</button></div></fieldset>
          <fieldset><legend>Line spacing</legend><div className={styles.stepper}><button type="button" onClick={() => setLineHeight((value) => clamp(Number((value - 0.08).toFixed(2)), 1.55, 2.05))} disabled={lineHeight <= 1.55} aria-label="Decrease line spacing">−</button><span>{lineHeight.toFixed(2)}</span><button type="button" onClick={() => setLineHeight((value) => clamp(Number((value + 0.08).toFixed(2)), 1.55, 2.05))} disabled={lineHeight >= 2.05} aria-label="Increase line spacing">+</button></div></fieldset>
          <fieldset><legend>Reading width</legend><div className={styles.modeGrid}>{(["focused", "balanced", "wide"] as const).map((option) => <label key={option}><input type="radio" name="reading-width" value={option} checked={width === option} onChange={() => setWidth(option)} /><span>{option[0].toUpperCase() + option.slice(1)}</span></label>)}</div></fieldset>
          {!preview && <div className={styles.dangerZone}><strong>Remove from Reading Room</strong><p>This deletes the private full text and synced reading position.</p><button type="button" onClick={() => void removeBook()}>Remove this book</button>{deleteError && <p role="alert">{deleteError}</p>}</div>}
        </div>
      </dialog>
    </div>
  </CourseAppearanceFrame>;
}
