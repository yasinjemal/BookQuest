import type { CourseAppearance, CourseTypography } from "./course-appearance";

export const READING_VIBE_IDS = [
  "archive-glow",
  "clear-day",
  "garden-notes",
  "modern-atlas",
  "night-ink",
  "story-path",
  "cosmic-margin",
] as const;

/**
 * Reader-chosen rooms. "auto", "paper", "night", and "focus" are the original
 * ids and must keep working: they are already stored in reader localStorage.
 */
export const READING_ATMOSPHERE_IDS = [
  "auto",
  "paper",
  "sepia",
  "focus",
  "harbor",
  "meadow",
  "blossom",
  "ember",
  "twilight",
  "night",
  "midnight",
  "deepwood",
  "contrast",
] as const;

export const READING_ATMOSPHERE_GROUPS = ["daylight", "evening", "night", "accessible"] as const;

export const READING_TYPEFACES = ["auto", "editorial", "literary", "modern", "clear"] as const;

export type ReadingVibeId = (typeof READING_VIBE_IDS)[number];
export type ReadingUnitKind = "page" | "chapter" | "section";
export type ReadingAtmosphereMode = (typeof READING_ATMOSPHERE_IDS)[number];
export type ReadingAtmosphereGroup = (typeof READING_ATMOSPHERE_GROUPS)[number];
export type ReadingTypeface = "auto" | CourseTypography;
/** "flow" is the scrolling page; "codex" is the bound, paged form. */
export type ReadingForm = "flow" | "codex";

export interface ReadingVibeDefinition {
  id: ReadingVibeId;
  name: string;
  description: string;
  appearance: CourseAppearance;
}

export interface ReadingAtmosphereDefinition {
  id: Exclude<ReadingAtmosphereMode, "auto">;
  name: string;
  description: string;
  group: ReadingAtmosphereGroup;
  appearance: CourseAppearance;
}

export interface ReadingThemeSwatch {
  page: string;
  canvas: string;
  ink: string;
  accent: string;
}

export interface ReadingEditionProfile {
  version: "reading-vibe-v1";
  vibeId: ReadingVibeId;
  matchedBy: "source-signal" | "stable-fallback";
  wordCount: number;
  estimatedMinutes: number;
  unitCount: number;
  unitKind: ReadingUnitKind;
}

export interface ReadingUnitOutline {
  index: number;
  title: string;
  wordCount: number;
}

export interface ReadingProgress {
  unitIndex: number;
  unitProgress: number;
  overallProgress: number;
  updatedAt: string;
  /** Deterministic local anchor; older servers safely ignore this field. */
  passageId?: string;
}

export interface ReadingEditionListItem {
  id: number;
  title: string;
  sourceFilename: string;
  sourceChapterCount: number;
  wordCount: number;
  estimatedMinutes: number;
  unitKind: ReadingUnitKind;
  vibeId: ReadingVibeId;
  coverHash: string | null;
  createdAt: string;
  progress: ReadingProgress | null;
}

export interface ReadingEditionMetadata extends ReadingEditionListItem {
  outline: ReadingUnitOutline[];
  profile: ReadingEditionProfile;
}

export interface ReadingUnit {
  index: number;
  title: string;
  text: string;
  wordCount: number;
  previousTitle: string | null;
  nextTitle: string | null;
}

export interface ReadingSearchResult {
  index: number;
  title: string;
  snippet: string;
}
