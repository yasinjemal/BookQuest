import { describe, expect, it } from "vitest";
import { CourseAppearanceSchema } from "../lib/course-appearance";
import { COURSE_SURFACE_TOKENS } from "../lib/course-themes";
import type { Chapter } from "../lib/extract";
import { READING_ATMOSPHERE_IDS } from "../lib/reading-types";
import {
  cleanBookTitle,
  deriveReadingEditionProfile,
  isReadingAtmosphereMode,
  readingAppearance,
  readingThemeSwatch,
  READING_ATMOSPHERES,
  READING_VIBES,
} from "../lib/reading-vibe";

function luminance(hex: string) {
  const channels = [1, 3, 5]
    .map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255)
    .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(first: string, second: string) {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

function words(count: number, word = "word") {
  return Array.from({ length: count }, () => word).join(" ");
}

describe("deterministic Reading Edition profiles", () => {
  it("derives the same bounded profile for the same source", () => {
    const chapters: Chapter[] = [
      { title: "A small beginning", text: "An ordinary journey starts at the edge of town." },
      { title: "The road home", text: "The characters return with a different story." },
    ];

    const first = deriveReadingEditionProfile("the-long-road.txt", chapters);
    const second = deriveReadingEditionProfile("the-long-road.txt", chapters);

    expect(second).toEqual(first);
    expect(Object.keys(READING_VIBES)).toContain(first.vibeId);
    expect(first).toMatchObject({
      version: "reading-vibe-v1",
      unitCount: 2,
      unitKind: "chapter",
    });
    expect(["source-signal", "stable-fallback"]).toContain(first.matchedBy);
  });

  it("uses bounded source signals without allowing an arbitrary theme", () => {
    const profile = deriveReadingEditionProfile("orbital-physics.pdf", [
      { title: "Page 1", text: "Science and engineering describe the universe." },
      { title: "Page 2", text: "The spacecraft sends new data." },
    ]);

    expect(profile).toMatchObject({
      vibeId: "cosmic-margin",
      matchedBy: "source-signal",
      unitKind: "page",
      unitCount: 2,
    });
    expect(READING_VIBES[profile.vibeId].appearance).toBeDefined();
  });

  it("cleans common upload filenames into reader-facing titles", () => {
    expect(cleanBookTitle("THE_LEFT_HAND_OF_DARKNESS.PDF")).toBe("The Left Hand Of Darkness");
    expect(cleanBookTitle("the-long-road-home.docx")).toBe("The Long Road Home");
    expect(cleanBookTitle("Already Titled.markdown")).toBe("Already Titled");
    expect(cleanBookTitle("___ .pdf")).toBe("Untitled book");
  });

  it("reports sane word counts, reading time, and unit kinds", () => {
    const pageProfile = deriveReadingEditionProfile("sample.pdf", [
      { title: "Page 1", text: words(230) },
      { title: "Page 2", text: words(231) },
    ]);
    const sectionProfile = deriveReadingEditionProfile("single.txt", [
      { title: "Full document", text: "one two three" },
    ]);
    const emptyProfile = deriveReadingEditionProfile("empty.txt", []);

    expect(pageProfile).toMatchObject({
      wordCount: 461,
      estimatedMinutes: 3,
      unitCount: 2,
      unitKind: "page",
    });
    expect(sectionProfile).toMatchObject({
      wordCount: 3,
      estimatedMinutes: 1,
      unitCount: 1,
      unitKind: "section",
    });
    expect(emptyProfile).toMatchObject({
      wordCount: 0,
      estimatedMinutes: 0,
      unitCount: 0,
      unitKind: "section",
    });
    for (const metric of [
      pageProfile.wordCount,
      pageProfile.estimatedMinutes,
      pageProfile.unitCount,
    ]) {
      expect(Number.isFinite(metric)).toBe(true);
      expect(metric).toBeGreaterThanOrEqual(0);
    }
  });

  it("keeps the public vibe catalogue internally consistent", () => {
    const entries = Object.entries(READING_VIBES);
    expect(entries.length).toBeGreaterThanOrEqual(4);
    expect(entries.length).toBeLessThanOrEqual(12);

    for (const [id, vibe] of entries) {
      expect(vibe.id).toBe(id);
      expect(vibe.name.trim().length).toBeGreaterThan(0);
      expect(vibe.description.trim().length).toBeGreaterThan(0);
      expect(vibe.appearance).toMatchObject({
        template: expect.any(String),
        typography: expect.any(String),
        surface: expect.any(String),
        atmosphere: expect.any(String),
        readingWidth: expect.any(String),
      });
    }
  });
});

describe("reader-chosen reading themes", () => {
  it("keeps every theme a valid, unique, grouped appearance", () => {
    const ids = READING_ATMOSPHERES.map((theme) => theme.id);

    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThanOrEqual(8);
    for (const theme of READING_ATMOSPHERES) {
      expect(READING_ATMOSPHERE_IDS).toContain(theme.id);
      expect(theme.name.trim().length, theme.id).toBeGreaterThan(0);
      expect(theme.description.trim().length, theme.id).toBeGreaterThan(0);
      expect(CourseAppearanceSchema.safeParse(theme.appearance).success, theme.id).toBe(true);
    }
    expect(new Set(READING_ATMOSPHERES.map((theme) => theme.group)).size).toBeGreaterThan(1);
  });

  it("keeps body text readable in every theme", () => {
    for (const theme of READING_ATMOSPHERES) {
      const tokens = COURSE_SURFACE_TOKENS[theme.appearance.surface];
      for (const background of [tokens.page, tokens.canvas, tokens.raised]) {
        expect(contrast(tokens.ink, background), `${theme.id} on ${background}`).toBeGreaterThanOrEqual(7);
      }
    }
  });

  it("still honours the reading modes stored by earlier releases", () => {
    for (const legacy of ["auto", "paper", "night", "focus"] as const) {
      expect(isReadingAtmosphereMode(legacy)).toBe(true);
    }
    expect(isReadingAtmosphereMode("moonbeam")).toBe(false);
    expect(readingAppearance("story-path", "auto")).toEqual(READING_VIBES["story-path"].appearance);
    expect(readingAppearance("story-path", "paper")).toEqual(READING_VIBES["archive-glow"].appearance);
    expect(readingAppearance("story-path", "night")).toEqual(READING_VIBES["night-ink"].appearance);
    expect(readingAppearance("story-path", "focus")).toEqual(READING_VIBES["clear-day"].appearance);
  });

  it("applies a chosen typeface without disturbing the rest of the room", () => {
    const base = readingAppearance("cosmic-margin", "midnight");
    const restyled = readingAppearance("cosmic-margin", "midnight", "clear");

    expect(restyled).toEqual({ ...base, typography: "clear" });
    expect(readingAppearance("cosmic-margin", "midnight", "auto")).toEqual(base);
  });

  it("previews each theme with its own real palette", () => {
    const swatches = READING_ATMOSPHERE_IDS.map((mode) => readingThemeSwatch("modern-atlas", mode));

    for (const swatch of swatches) {
      for (const color of [swatch.page, swatch.canvas, swatch.ink, swatch.accent]) {
        expect(color).toMatch(/^#[0-9A-F]{6}$/i);
      }
    }
    expect(new Set(swatches.map((swatch) => swatch.page)).size).toBeGreaterThanOrEqual(8);
  });
});

describe("creation output costs", () => {
  it("creates a full book without AI or credits even when generation was requested", async () => {
    const { resolveCreationOutput } = await import("../lib/creation-output");

    expect(resolveCreationOutput("book", true)).toEqual({
      output: "book",
      wantsBook: true,
      wantsCourse: false,
      wantsSummary: false,
      courseUsesAi: false,
      requiresAi: false,
      creditsRequired: 0,
    });
  });

  it("retains existing AI costs and the source-only course option", async () => {
    const { resolveCreationOutput } = await import("../lib/creation-output");

    expect(resolveCreationOutput("summary", false)).toMatchObject({
      wantsSummary: true,
      requiresAi: true,
      creditsRequired: 1,
    });
    expect(resolveCreationOutput("course", true)).toMatchObject({
      wantsCourse: true,
      courseUsesAi: true,
      requiresAi: true,
      creditsRequired: 1,
    });
    expect(resolveCreationOutput("course", false)).toMatchObject({
      wantsCourse: true,
      courseUsesAi: false,
      requiresAi: false,
      creditsRequired: 0,
    });
    expect(resolveCreationOutput("both", false)).toMatchObject({
      wantsCourse: true,
      wantsSummary: true,
      courseUsesAi: true,
      requiresAi: true,
      creditsRequired: 2,
    });
    expect(resolveCreationOutput("unexpected", true)).toBeNull();
  });
});
