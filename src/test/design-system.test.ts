import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildDynamicTokens,
  compositeOver,
  contrastRatio,
  parseDynamicColors,
} from "@/lib/dynamic-color";

const ROOT = process.cwd();
const stylesheet = readFileSync(path.join(ROOT, "src", "styles.css"), "utf8");

function themeBlock(marker: RegExp): Record<string, string> {
  const match = stylesheet.match(marker);
  if (!match) throw new Error(`Theme block not found: ${marker}`);
  const vars: Record<string, string> = {};
  for (const line of match[0].matchAll(/--c-([a-z-]+):\s*([^;]+);/g)) {
    vars[line[1]] = line[2].trim();
  }
  return vars;
}

const THEMES: Record<string, RegExp> = {
  "sahara-light": /:root\s*\{[^}]*--c-primary[^}]*\}/,
  "sahara-dark": /\.dark\s*\{[^}]*--c-primary[^}]*\}/,
  "forest-light": /\[data-theme="forest"\]\s*\{[^}]*--c-primary[^}]*\}/,
  "forest-dark": /\.dark\[data-theme="forest"\]\s*\{[^}]*--c-primary[^}]*\}/,
  "ocean-light": /\[data-theme="ocean"\]\s*\{[^}]*--c-primary[^}]*\}/,
  "ocean-dark": /\.dark\[data-theme="ocean"\]\s*\{[^}]*--c-primary[^}]*\}/,
  "mono-light": /\[data-theme="mono"\]\s*\{[^}]*--c-primary[^}]*\}/,
  "mono-dark": /\.dark\[data-theme="mono"\]\s*\{[^}]*--c-primary[^}]*\}/,
};

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry !== "test") out.push(...sourceFiles(full));
    } else if (/\.(tsx|ts)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

const ALLOWED_BLUR_FILES = new Set([
  "modal-overlay.tsx",
  "toast.tsx",
  "timer-mini-player.tsx",
  "achievement-announcement-host.tsx",
  "mobile-nav.tsx",
  "add-task-modal.tsx",
  "category-manager.tsx",
]);

describe("accessible color themes", () => {
  for (const [name, marker] of Object.entries(THEMES)) {
    it(`${name} meets WCAG AA for text, accents, and semantic colors`, () => {
      const vars = themeBlock(marker);
      const surfaces = ["bg", "surface", "card"];
      const minContrast = (fg: string, backgrounds: string[]) =>
        Math.min(
          ...backgrounds.map((background) =>
            contrastRatio(vars[fg], vars[background]),
          ),
        );

      for (const token of [
        "text",
        "text-secondary",
        "text-muted",
        "primary",
        "success",
        "warning",
        "danger",
      ]) {
        expect(
          minContrast(token, surfaces),
          `${name} --c-${token}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
      expect(
        contrastRatio(vars["on-primary"], vars.primary),
      ).toBeGreaterThanOrEqual(4.5);
      // Dark themes define primary-light as an rgba() tint over the page
      // background — composite it first or the ratio silently measures
      // against black (CodeRabbit finding).
      expect(
        contrastRatio(
          vars.primary,
          compositeOver(vars["primary-light"], vars.bg),
        ),
      ).toBeGreaterThanOrEqual(4.5);
      for (const semantic of ["success", "warning", "danger"]) {
        expect(
          contrastRatio(vars[`on-${semantic}`], vars[semantic]),
        ).toBeGreaterThanOrEqual(4.5);
      }
    });
  }

  it("defines a four-size typography scale and two weights", () => {
    const themeBlock = stylesheet.match(/@theme\s*\{[\s\S]*?\n\}/)?.[0] ?? "";
    const sizes = new Set<string>();
    const weights = new Set<string>();
    for (const match of themeBlock.matchAll(/--text-[a-z0-9]+:\s*(\d+px);/g)) {
      sizes.add(match[1]);
    }
    for (const match of themeBlock.matchAll(
      /--font-weight-[a-z]+:\s*(\d+);/g,
    )) {
      weights.add(match[1]);
    }
    expect([...sizes].sort()).toEqual(["11px", "16px", "24px", "32px"]);
    expect([...weights].sort()).toEqual(["500", "700"]);
    const mobileBlock =
      stylesheet.match(
        /@media \(max-width: 47\.99rem\) \{\s*:root \{([\s\S]*?)\n {2}\}/,
      )?.[1] ?? "";
    const mobileSizes = new Set<string>();
    for (const match of mobileBlock.matchAll(/--text-[a-z0-9]+:\s*(\d+px);/g)) {
      mobileSizes.add(match[1]);
    }
    expect([...mobileSizes].sort()).toEqual(["14px", "20px", "28px"]);
    expect(themeBlock).toMatch(/--text-xs: 11px;/);
  });

  it("builds contrast-safe Material You dynamic tokens", () => {
    const palette = {
      accent100: "#D9E2FF",
      accent200: "#B0C6FF",
      accent300: "#94AAE4",
      accent700: "#2F4578",
      neutral50: "#F1F0F7",
      neutral100: "#E2E2E9",
      neutral200: "#C6C6CD",
      neutral300: "#ABABB1",
      neutral700: "#45464C",
      neutral800: "#2F3036",
      neutral900: "#1A1B20",
    };
    for (const dark of [false, true]) {
      const tokens = buildDynamicTokens(palette, dark);
      const surfaces = [tokens.bg, tokens.surface, tokens.card];
      for (const foreground of [
        tokens.text,
        tokens.textSecondary,
        tokens.textMuted,
        tokens.primary,
        tokens.success,
        tokens.warning,
        tokens.danger,
      ]) {
        for (const surface of surfaces) {
          expect(
            contrastRatio(foreground, surface),
            `${dark ? "dark" : "light"} ${foreground} on ${surface}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
      expect(
        contrastRatio(tokens.onPrimary, tokens.primary),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(tokens.primary, tokens.primaryLight),
      ).toBeGreaterThanOrEqual(4.5);
      // Ring track and borders must stay subtle (not collapse toward text).
      expect(contrastRatio(tokens.ringTrack, tokens.bg)).toBeLessThan(2);
      expect(contrastRatio(tokens.border, tokens.bg)).toBeLessThan(3);
    }
  });

  it("parses only complete dynamic palettes", () => {
    expect(parseDynamicColors('{"available":false}')).toBeNull();
    expect(
      parseDynamicColors(
        JSON.stringify({
          available: true,
          accent100: "#fff",
        }),
      ),
    ).toBeNull();
  });
});

describe("design token enforcement", () => {
  const files = sourceFiles(path.join(ROOT, "src"));

  it("keeps raw values, off-grid spacing, and black shadows out of UI code", () => {
    const problems: string[] = [];
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      const rel = path.relative(ROOT, file);
      if (/text-\[\d+(?:\.\d+)?px\]/.test(source)) {
        problems.push(`${rel}: arbitrary font size`);
      }
      if (/(?:text|bg|border|ring|fill|stroke)-\[#/.test(source)) {
        problems.push(`${rel}: raw hex color class`);
      }
      if (/(?:shadow|bg|border)-(?:black|gray)-?\d*/.test(source)) {
        problems.push(`${rel}: black/gray shadow or surface`);
      }
      if (
        /(?:^|[\s"'])-?(?:gap|gap-x|gap-y|p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr)-\d+\.\d+/.test(
          source,
        )
      ) {
        problems.push(`${rel}: off-grid spacing utility`);
      }
      if (/shadow-\[/.test(source)) {
        problems.push(`${rel}: arbitrary shadow value`);
      }
      if (/rounded-\[/.test(source)) {
        problems.push(`${rel}: arbitrary radius value`);
      }
      if (/tracking-\[/.test(source)) {
        problems.push(`${rel}: arbitrary tracking value`);
      }
      if (
        /backdrop-blur/.test(source) &&
        !ALLOWED_BLUR_FILES.has(path.basename(file))
      ) {
        problems.push(`${rel}: backdrop blur outside layering surfaces`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("documents the token hierarchy", () => {
    const doc = readFileSync(
      path.join(ROOT, "docs", "design-tokens.md"),
      "utf8",
    );
    expect(doc).toMatch(/Layer 1/);
    expect(doc).toMatch(/Layer 2/);
    expect(doc).toMatch(/Layer 3/);
  });
});
