/**
 * Android 12+ Material You bridge: turn the system's wallpaper-derived tonal
 * palette into the app's semantic color tokens. Every generated foreground is
 * contrast-checked against the surfaces it is used on, so a dynamic palette
 * can never drop the UI below WCAG AA.
 */

export interface DynamicPalette {
  accent100: string;
  accent200: string;
  accent300: string;
  accent700: string;
  neutral50: string;
  neutral100: string;
  neutral200: string;
  neutral300: string;
  neutral700: string;
  neutral800: string;
  neutral900: string;
}

export interface DynamicThemeTokens {
  primary: string;
  onPrimary: string;
  bg: string;
  primaryLight: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  card: string;
  surface: string;
  ringTrack: string;
  ringTrackActive: string;
  ringComplete: string;
  success: string;
  onSuccess: string;
  warning: string;
  onWarning: string;
  danger: string;
  onDanger: string;
  shadow: string;
}

const TOKEN_KEYS: [keyof DynamicThemeTokens, string][] = [
  ["primary", "--c-primary"],
  ["onPrimary", "--c-on-primary"],
  ["bg", "--c-bg"],
  ["primaryLight", "--c-primary-light"],
  ["text", "--c-text"],
  ["textSecondary", "--c-text-secondary"],
  ["textMuted", "--c-text-muted"],
  ["border", "--c-border"],
  ["card", "--c-card"],
  ["surface", "--c-surface"],
  ["ringTrack", "--c-ring-track"],
  ["ringTrackActive", "--c-ring-track-active"],
  ["ringComplete", "--c-ring-complete"],
  ["success", "--c-success"],
  ["onSuccess", "--c-on-success"],
  ["warning", "--c-warning"],
  ["onWarning", "--c-on-warning"],
  ["danger", "--c-danger"],
  ["onDanger", "--c-on-danger"],
  ["shadow", "--c-shadow"],
];

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

type Rgb = [number, number, number];

function parseHex(value: string): Rgb | null {
  if (!HEX_RE.test(value)) return null;
  return [
    Number.parseInt(value.slice(1, 3), 16),
    Number.parseInt(value.slice(3, 5), 16),
    Number.parseInt(value.slice(5, 7), 16),
  ];
}

function toHex(rgb: Rgb): string {
  return `#${rgb
    .map((channel) =>
      Math.max(0, Math.min(255, Math.round(channel)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

function mix(a: string, b: string, weightB: number): string {
  const ca = parseHex(a);
  const cb = parseHex(b);
  if (!ca || !cb) return a;
  const w = Math.max(0, Math.min(1, weightB));
  return toHex([
    ca[0] + (cb[0] - ca[0]) * w,
    ca[1] + (cb[1] - ca[1]) * w,
    ca[2] + (cb[2] - ca[2]) * w,
  ]);
}

const RGBA_RE =
  /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*(0|0?\.\d+|1)\s*)?\)$/;

type ParsedColor = { rgb: Rgb; alpha: number };

function parseColor(value: string): ParsedColor | null {
  if (HEX_RE.test(value)) return { rgb: parseHex(value) as Rgb, alpha: 1 };
  const match = RGBA_RE.exec(value);
  if (!match) return null;
  const rgb = [
    Number.parseInt(match[1], 10),
    Number.parseInt(match[2], 10),
    Number.parseInt(match[3], 10),
  ] as Rgb;
  if (rgb.some((channel) => channel > 255)) return null;
  return {
    rgb,
    alpha: match[4] === undefined ? 1 : Number.parseFloat(match[4]),
  };
}

/**
 * Composite a (possibly translucent) foreground color over an opaque backdrop
 * and return the resulting opaque hex. Themes define some surfaces as rgba()
 * tints over the page background, so contrast checks must use the composited
 * color — measuring the raw rgba() as if it were black produced wrong ratios.
 */
export function compositeOver(foreground: string, backdrop: string): string {
  const fg = parseColor(foreground);
  const bg = parseColor(backdrop);
  if (!fg) throw new Error(`Unsupported color: ${foreground}`);
  if (!bg || bg.alpha < 1) {
    throw new Error(`Backdrop must be an opaque color: ${backdrop}`);
  }
  if (fg.alpha >= 1) return foreground;
  const composited = [
    fg.rgb[0] * fg.alpha + bg.rgb[0] * (1 - fg.alpha),
    fg.rgb[1] * fg.alpha + bg.rgb[1] * (1 - fg.alpha),
    fg.rgb[2] * fg.alpha + bg.rgb[2] * (1 - fg.alpha),
  ] as Rgb;
  return toHex(composited);
}

function luminance(value: string): number {
  const parsed = parseColor(value);
  if (!parsed) throw new Error(`Unsupported color: ${value}`);
  if (parsed.alpha < 1) {
    throw new Error(
      `Translucent color needs compositing before contrast math: ${value}`,
    );
  }
  const [r, g, b] = parsed.rgb.map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

function ensureContrast(
  foreground: string,
  backgrounds: string[],
  minimum: number,
): string {
  let current = foreground;
  for (const background of backgrounds) {
    const toward = luminance(background) > 0.4 ? "#000000" : "#ffffff";
    let guard = 0;
    while (contrastRatio(current, background) < minimum && guard < 80) {
      current = mix(current, toward, 0.08);
      guard++;
    }
  }
  return current;
}

function pickOnColor(background: string): string {
  const light = "#ffffff";
  const dark = "#111111";
  return contrastRatio(light, background) >= contrastRatio(dark, background)
    ? light
    : dark;
}

export function parseDynamicColors(raw: unknown): DynamicPalette | null {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const record = parsed as Record<string, unknown>;
    if (record.available !== true) return null;
    const keys: (keyof DynamicPalette)[] = [
      "accent100",
      "accent200",
      "accent300",
      "accent700",
      "neutral50",
      "neutral100",
      "neutral200",
      "neutral300",
      "neutral700",
      "neutral800",
      "neutral900",
    ];
    const palette = {} as DynamicPalette;
    for (const key of keys) {
      const value = record[key];
      if (typeof value !== "string" || !parseHex(value)) return null;
      palette[key] = value;
    }
    return palette;
  } catch {
    return null;
  }
}

export function buildDynamicTokens(
  palette: DynamicPalette,
  dark: boolean,
): DynamicThemeTokens {
  const semantic = dark
    ? {
        success: "#7bd3a2",
        onSuccess: "#0d1a12",
        warning: "#e0a45c",
        onWarning: "#1f1505",
        danger: "#f08a7a",
        onDanger: "#1f0b08",
      }
    : {
        success: "#256b4b",
        onSuccess: "#ffffff",
        warning: "#8a5a1c",
        onWarning: "#ffffff",
        danger: "#a63a2c",
        onDanger: "#ffffff",
      };

  if (!dark) {
    const bg = palette.neutral50;
    const surface = mix(palette.neutral50, "#ffffff", 0.7);
    const card = mix(palette.neutral50, palette.neutral100, 0.55);
    const primaryLight = mix(palette.accent100, surface, 0.5);
    const text = ensureContrast(palette.neutral900, [bg, surface, card], 7);
    const textSecondary = ensureContrast(
      palette.neutral800,
      [bg, surface, card],
      4.5,
    );
    const textMuted = ensureContrast(
      palette.neutral700,
      [bg, surface, card],
      4.5,
    );
    const primary = ensureContrast(
      palette.accent700,
      [bg, surface, card, primaryLight],
      4.5,
    );
    return {
      primary,
      onPrimary: ensureContrast(pickOnColor(primary), [primary], 4.5),
      bg,
      primaryLight,
      text,
      textSecondary,
      textMuted,
      border: mix(bg, text, 0.22),
      card,
      surface,
      ringTrack: mix(bg, text, 0.1),
      ringTrackActive: bg,
      ringComplete: primary,
      ...semantic,
      shadow: mix(palette.neutral900, "#000000", 0.2),
    };
  }

  const bg = palette.neutral900;
  const surface = mix(palette.neutral900, "#ffffff", 0.06);
  const card = mix(palette.neutral900, "#ffffff", 0.1);
  const primaryLight = mix(palette.accent700, palette.neutral900, 0.82);
  const text = ensureContrast(palette.neutral50, [bg, surface, card], 7);
  const textSecondary = ensureContrast(
    palette.neutral200,
    [bg, surface, card],
    4.5,
  );
  const textMuted = ensureContrast(
    palette.neutral300,
    [bg, surface, card],
    4.5,
  );
  const primary = ensureContrast(
    palette.accent300,
    [bg, surface, card, primaryLight],
    4.5,
  );
  return {
    primary,
    onPrimary: ensureContrast(pickOnColor(primary), [primary], 4.5),
    bg,
    primaryLight,
    text,
    textSecondary,
    textMuted,
    border: mix(bg, text, 0.25),
    card,
    surface,
    ringTrack: mix(bg, text, 0.14),
    ringTrackActive: bg,
    ringComplete: primary,
    ...semantic,
    shadow: mix(palette.neutral900, "#000000", 0.6),
  };
}

export function applyDynamicTheme(
  root: HTMLElement,
  tokens: DynamicThemeTokens,
): void {
  for (const [key, property] of TOKEN_KEYS) {
    root.style.setProperty(property, tokens[key]);
  }
}

export function clearDynamicTheme(root: HTMLElement): void {
  for (const [, property] of TOKEN_KEYS) {
    root.style.removeProperty(property);
  }
}
