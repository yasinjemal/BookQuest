import type { Chapter } from "./extract";
import { COURSE_ACCENT_HEX, COURSE_APPEARANCE_TEMPLATES } from "./course-appearance";
import { COURSE_SURFACE_TOKENS } from "./course-themes";
import type {
  ReadingAtmosphereDefinition,
  ReadingAtmosphereGroup,
  ReadingAtmosphereMode,
  ReadingEditionProfile,
  ReadingThemeSwatch,
  ReadingTypeface,
  ReadingUnitKind,
  ReadingVibeDefinition,
  ReadingVibeId,
} from "./reading-types";
import { READING_ATMOSPHERE_IDS, READING_TYPEFACES, READING_VIBE_IDS } from "./reading-types";

function appearance(template: string) {
  return COURSE_APPEARANCE_TEMPLATES.find((item) => item.id === template)!.appearance;
}

export const READING_VIBES: Record<ReadingVibeId, ReadingVibeDefinition> = {
  "archive-glow": {
    id: "archive-glow",
    name: "Archive glow",
    description: "Warm paper, bookish type, and a quiet archival atmosphere.",
    appearance: appearance("quiet-library"),
  },
  "clear-day": {
    id: "clear-day",
    name: "Clear day",
    description: "Low-distraction surfaces tuned for dense, practical reading.",
    appearance: appearance("clear-focus"),
  },
  "garden-notes": {
    id: "garden-notes",
    name: "Garden notes",
    description: "A grounded, observant reading room with a natural rhythm.",
    appearance: appearance("field-notes"),
  },
  "modern-atlas": {
    id: "modern-atlas",
    name: "Modern atlas",
    description: "Structured typography and calm wayfinding for ideas in motion.",
    appearance: appearance("modern-atlas"),
  },
  "night-ink": {
    id: "night-ink",
    name: "Night ink",
    description: "A focused charcoal room for late-night or atmospheric reading.",
    appearance: appearance("shadow-files"),
  },
  "story-path": {
    id: "story-path",
    name: "Story path",
    description: "Expressive editorial type and a gently unfolding landscape.",
    appearance: appearance("storybook"),
  },
  "cosmic-margin": {
    id: "cosmic-margin",
    name: "Cosmic margin",
    description: "Cool, precise surfaces for science, technology, and discovery.",
    appearance: appearance("science-tech"),
  },
};

/**
 * Hand-picked reading rooms. Each one is a complete, deterministic surface +
 * accent + type pairing — no AI call, no per-book generation, no sound.
 */
export const READING_ATMOSPHERES: ReadonlyArray<ReadingAtmosphereDefinition> = [
  {
    id: "paper",
    name: "Paper",
    description: "Warm parchment and bookish serif type.",
    group: "daylight",
    appearance: appearance("quiet-library"),
  },
  {
    id: "sepia",
    name: "Sepia",
    description: "Classic e-reader warmth with rust detail.",
    group: "daylight",
    appearance: { template: "wealth-vault", worldTheme: "manuscript", typography: "literary", surface: "sepia", accent: "copper", atmosphere: "quiet", readingWidth: "focused" },
  },
  {
    id: "focus",
    name: "Clear focus",
    description: "Plain ivory, minimal decoration, maximum legibility.",
    group: "daylight",
    appearance: appearance("clear-focus"),
  },
  {
    id: "harbor",
    name: "Harbor",
    description: "Cool daylight blue for study and reference reading.",
    group: "daylight",
    appearance: { template: "science-tech", worldTheme: "ocean", typography: "modern", surface: "frost", accent: "cyan", atmosphere: "quiet", readingWidth: "balanced" },
  },
  {
    id: "meadow",
    name: "Meadow",
    description: "Soft herbarium green that stays gentle over long sessions.",
    group: "daylight",
    appearance: { template: "growth-strategy", worldTheme: "garden", typography: "literary", surface: "herbarium", accent: "moss", atmosphere: "quiet", readingWidth: "focused" },
  },
  {
    id: "blossom",
    name: "Blossom",
    description: "A blush morning room with expressive editorial titles.",
    group: "daylight",
    appearance: { template: "classic-neutral", worldTheme: "sunrise-plains", typography: "editorial", surface: "rose", accent: "rose", atmosphere: "quiet", readingWidth: "balanced" },
  },
  {
    id: "ember",
    name: "Ember",
    description: "Warm, low-blue dark for evening reading.",
    group: "evening",
    appearance: { template: "wealth-vault", worldTheme: "workshop", typography: "literary", surface: "ember", accent: "amber", atmosphere: "quiet", readingWidth: "focused" },
  },
  {
    id: "twilight",
    name: "Twilight",
    description: "Deep indigo with a violet signal for late ideas.",
    group: "evening",
    appearance: { template: "science-tech", worldTheme: "cosmic", typography: "modern", surface: "twilight", accent: "violet", atmosphere: "full", readingWidth: "balanced" },
  },
  {
    id: "night",
    name: "Night",
    description: "Charcoal case room with oxblood detail.",
    group: "night",
    appearance: appearance("shadow-files"),
  },
  {
    id: "midnight",
    name: "Midnight",
    description: "True black with iced type — kind to OLED screens.",
    group: "night",
    appearance: { template: "classic-neutral", worldTheme: "city-night", typography: "modern", surface: "obsidian", accent: "ice", atmosphere: "quiet", readingWidth: "balanced" },
  },
  {
    id: "deepwood",
    name: "Deepwood",
    description: "Evergreen dark with brushed gold, for long fiction.",
    group: "night",
    appearance: { template: "wealth-vault", worldTheme: "forest", typography: "editorial", surface: "evergreen", accent: "gold", atmosphere: "full", readingWidth: "focused" },
  },
  {
    id: "contrast",
    name: "High contrast",
    description: "Pure black on white, plain type, no texture.",
    group: "accessible",
    appearance: { template: "classic-neutral", worldTheme: "neutral", typography: "clear", surface: "contrast", accent: "dusk", atmosphere: "quiet", readingWidth: "balanced" },
  },
];

export const READING_ATMOSPHERE_GROUP_NAMES: Record<ReadingAtmosphereGroup, string> = {
  daylight: "Daylight",
  evening: "Evening",
  night: "Night",
  accessible: "Accessible",
};

const ATMOSPHERE_BY_ID = new Map(READING_ATMOSPHERES.map((item) => [item.id, item] as const));

export function isReadingAtmosphereMode(value: unknown): value is ReadingAtmosphereMode {
  return READING_ATMOSPHERE_IDS.includes(value as ReadingAtmosphereMode);
}

export function isReadingTypeface(value: unknown): value is ReadingTypeface {
  return READING_TYPEFACES.includes(value as ReadingTypeface);
}

const SIGNALS: ReadonlyArray<{ vibeId: ReadingVibeId; words: readonly string[] }> = [
  { vibeId: "cosmic-margin", words: ["science", "technology", "physics", "space", "universe", "computer", "engineering", "biology", "data", "future"] },
  { vibeId: "garden-notes", words: ["nature", "garden", "forest", "earth", "wellness", "healing", "mindful", "ecology", "plant", "wild"] },
  { vibeId: "modern-atlas", words: ["business", "strategy", "leadership", "finance", "market", "growth", "management", "economics", "wealth", "startup"] },
  { vibeId: "night-ink", words: ["mystery", "crime", "shadow", "dark", "night", "detective", "thriller", "secret", "horror", "noir"] },
  { vibeId: "story-path", words: ["novel", "story", "adventure", "tale", "journey", "character", "fiction", "once upon", "memoir", "romance"] },
  { vibeId: "archive-glow", words: ["history", "biography", "archive", "ancient", "heritage", "philosophy", "letters", "century", "memoir", "chronicle"] },
  { vibeId: "clear-day", words: ["manual", "guide", "policy", "research", "report", "reference", "handbook", "method", "study", "introduction"] },
];

const FALLBACK_VIBES: readonly ReadingVibeId[] = [
  "archive-glow",
  "clear-day",
  "garden-notes",
  "modern-atlas",
  "story-path",
];

function stableHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function cleanBookTitle(filename: string) {
  const withoutExtension = filename.replace(/\.[^.]+$/, "");
  const spaced = withoutExtension.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  if (!spaced) return "Untitled book";
  if (spaced === spaced.toUpperCase() || spaced === spaced.toLowerCase()) {
    return spaced.toLowerCase().replace(/(^|\s)\p{L}/gu, (letter) => letter.toUpperCase());
  }
  return spaced;
}

export function readingWordCount(chapters: readonly Chapter[]) {
  return chapters.reduce((total, chapter) => {
    const words = chapter.text.trim().match(/\S+/gu);
    return total + (words?.length ?? 0);
  }, 0);
}

function unitKind(chapters: readonly Chapter[]): ReadingUnitKind {
  if (chapters.length > 0 && chapters.every((chapter) => /^Page\s+\d+$/i.test(chapter.title.trim()))) {
    return "page";
  }
  return chapters.length > 1 ? "chapter" : "section";
}

function boundedSourceSample(filename: string, chapters: readonly Chapter[]) {
  const headings = chapters.slice(0, 80).map((chapter) => chapter.title).join(" ");
  const joined = chapters.map((chapter) => chapter.text).join("\n");
  const middle = Math.max(0, Math.floor(joined.length / 2) - 1_500);
  return `${filename} ${headings} ${joined.slice(0, 4_000)} ${joined.slice(middle, middle + 3_000)} ${joined.slice(-4_000)}`.toLowerCase();
}

function matchedVibe(filename: string, chapters: readonly Chapter[]) {
  const sample = boundedSourceSample(filename, chapters);
  let best: { vibeId: ReadingVibeId; score: number } | null = null;
  for (const signal of SIGNALS) {
    const score = signal.words.reduce((sum, word) => sum + (sample.includes(word) ? 1 : 0), 0);
    if (score > 0 && (!best || score > best.score)) best = { vibeId: signal.vibeId, score };
  }
  if (best) return { vibeId: best.vibeId, matchedBy: "source-signal" as const };
  const seed = `${filename}:${chapters.length}:${chapters.map((chapter) => chapter.title).join("|")}`;
  return {
    vibeId: FALLBACK_VIBES[stableHash(seed) % FALLBACK_VIBES.length],
    matchedBy: "stable-fallback" as const,
  };
}

export function deriveReadingEditionProfile(
  filename: string,
  chapters: readonly Chapter[]
): ReadingEditionProfile {
  const words = readingWordCount(chapters);
  const match = matchedVibe(filename, chapters);
  return {
    version: "reading-vibe-v1",
    vibeId: match.vibeId,
    matchedBy: match.matchedBy,
    wordCount: words,
    estimatedMinutes: words > 0 ? Math.max(1, Math.ceil(words / 230)) : 0,
    unitCount: chapters.length,
    unitKind: unitKind(chapters),
  };
}

export function parseReadingEditionProfile(value: unknown): ReadingEditionProfile {
  let candidate = value;
  if (typeof value === "string") {
    try { candidate = JSON.parse(value); } catch { candidate = null; }
  }
  const profile = candidate && typeof candidate === "object" ? candidate as Partial<ReadingEditionProfile> : {};
  const vibeId = READING_VIBE_IDS.includes(profile.vibeId as ReadingVibeId)
    ? profile.vibeId as ReadingVibeId
    : "archive-glow";
  const kind = profile.unitKind === "page" || profile.unitKind === "chapter" || profile.unitKind === "section"
    ? profile.unitKind
    : "section";
  return {
    version: "reading-vibe-v1",
    vibeId,
    matchedBy: profile.matchedBy === "source-signal" ? "source-signal" : "stable-fallback",
    wordCount: Math.max(0, Number(profile.wordCount) || 0),
    estimatedMinutes: Math.max(0, Number(profile.estimatedMinutes) || 0),
    unitCount: Math.max(0, Number(profile.unitCount) || 0),
    unitKind: kind,
  };
}

export function readingAppearance(
  vibeId: ReadingVibeId,
  mode: ReadingAtmosphereMode,
  typeface: ReadingTypeface = "auto"
) {
  const base = ATMOSPHERE_BY_ID.get(mode as Exclude<ReadingAtmosphereMode, "auto">)?.appearance
    ?? READING_VIBES[vibeId].appearance;
  return typeface === "auto" || !isReadingTypeface(typeface) ? base : { ...base, typography: typeface };
}

/** Small palette preview for the theme picker; no rendering side effects. */
export function readingThemeSwatch(
  vibeId: ReadingVibeId,
  mode: ReadingAtmosphereMode
): ReadingThemeSwatch {
  const resolved = readingAppearance(vibeId, mode);
  const tokens = COURSE_SURFACE_TOKENS[resolved.surface];
  return {
    page: tokens.page,
    canvas: tokens.canvas,
    ink: tokens.ink,
    accent: COURSE_ACCENT_HEX[resolved.accent],
  };
}
