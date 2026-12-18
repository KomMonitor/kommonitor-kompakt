import { classificationMapping, type MapDesign } from 'app/util/classification';

export const DEFAULT_TOKENS = {
  primary: '#337ab7',
  primaryText: '#20547e',
  surface: '#ffffff',
  background: '#f5f7f8',
  text: '#17242d',
  mutedText: '#5c6c77',
  border: '#d9e1e5',
  strongBorder: '#b9c2cc',
  accent: '#f58f22',
  softSurface: '#eaf3f7',
  insightSurface: '#fff7e9',
} as const;
export type DesignTokens = { -readonly [K in keyof typeof DEFAULT_TOKENS]: string };
const TOKEN_CSS: Record<keyof DesignTokens, string> = {
  primary: '--kommonitor-primary',
  primaryText: '--kommonitor-text',
  surface: '--surface',
  background: '--surface-muted',
  text: '--text',
  mutedText: '--text-muted',
  border: '--border',
  strongBorder: '--border-strong',
  accent: '--accent',
  softSurface: '--surface-blue',
  insightSurface: '--insight-surface',
};
export const DESIGN_FONTS = {
  system: "'Segoe UI', Arial, sans-serif",
  humanist: 'Verdana, Geneva, sans-serif',
  serif: "Georgia, 'Times New Roman', serif",
};
export interface InstallationDesign {
  name: string;
  subtitle: string;
  logo: string;
  font: keyof typeof DESIGN_FONTS;
  tokens: DesignTokens;
  maps: MapDesign;
  warnings: string[];
}
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const colour = (value: unknown): value is string =>
  typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
function luminance(hex: string): number {
  const channels = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4));
  return channels[0]! * 0.2126 + channels[1]! * 0.7152 + channels[2]! * 0.0722;
}
/** Mirrors the bounded sRGB tints used by badges, hover states and assessed tiles. */
function tint(foreground: string, background: string, alpha: number): string {
  return (
    '#' +
    [1, 3, 5]
      .map((i) =>
        Math.round(
          parseInt(foreground.slice(i, i + 2), 16) * alpha +
            parseInt(background.slice(i, i + 2), 16) * (1 - alpha)
        )
          .toString(16)
          .padStart(2, '0')
      )
      .join('')
  );
}
export function contrast(a: string, b: string): number {
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** Atomic colour validation avoids unreadable combinations caused by partial overrides. */
export function installationDesign(raw: unknown): InstallationDesign {
  const source = record(raw),
    warnings: string[] = [];
  const text = (value: unknown, fallback: string, max: number) =>
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= max &&
    !/[<>]/.test(value) &&
    !Array.from(value).some((char) => char.charCodeAt(0) < 32)
      ? value.trim()
      : fallback;
  const requested = record(source['tokens']);
  let tokens: DesignTokens = { ...DEFAULT_TOKENS };
  for (const key of Object.keys(DEFAULT_TOKENS) as (keyof DesignTokens)[]) {
    if (requested[key] !== undefined) {
      if (colour(requested[key])) tokens[key] = requested[key];
      else warnings.push(`Ungültiger Farbtoken ${key}.`);
    }
  }
  const validText = ['surface', 'background', 'softSurface', 'insightSurface'].every((key) =>
    ['text', 'mutedText', 'primaryText'].every(
      (fg) => contrast(tokens[fg as keyof DesignTokens], tokens[key as keyof DesignTokens]) >= 4.5
    )
  );
  const validCharts = ['surface', 'background', 'softSurface'].every(
    (key) => contrast(tokens.primary, tokens[key as keyof DesignTokens]) >= 3
  );
  // Fixed semantic callouts stay readable independently of the municipality's brand.
  const validCallouts = ['#fff7ed', '#fff8e6', '#fff7e9'].every((bg) =>
    ['text', 'mutedText', 'primaryText'].every(
      (fg) => contrast(tokens[fg as keyof DesignTokens], bg) >= 4.5
    )
  );
  const semantic = { good: '#2e7d54', medium: '#8a6508', poor: '#a5281b', warning: '#b45309' };
  const validSemanticText =
    [semantic.good, semantic.warning, semantic.poor].every((fg) =>
      [tokens.surface, tokens.background].every((bg) => contrast(fg, bg) >= 4.5)
    ) &&
    [tokens.softSurface, tokens.insightSurface, tint(semantic.poor, tokens.surface, 0.08)].every(
      (bg) => contrast(semantic.poor, bg) >= 4.5
    );
  const validAssessedTiles = [semantic.good, semantic.medium, semantic.poor].every(
    (fg) => contrast(fg, tint(fg, tokens.surface, 0.07)) >= 4.5
  );
  const validTintedText =
    [tokens.surface, tokens.background].every(
      (bg) => contrast(tokens.primaryText, tint(tokens.primary, bg, 0.2)) >= 4.5
    ) &&
    [tokens.text, tokens.mutedText, tokens.primaryText].every(
      (fg) => contrast(fg, tint(tokens.primaryText, tokens.surface, 0.07)) >= 4.5
    );
  if (
    !validText ||
    !validCharts ||
    !validCallouts ||
    !validSemanticText ||
    !validAssessedTiles ||
    !validTintedText
  ) {
    tokens = { ...DEFAULT_TOKENS };
    warnings.push('Unzureichender Textkontrast. Standardfarben gelten.');
  }
  const font =
    typeof source['font'] === 'string' && Object.hasOwn(DESIGN_FONTS, source['font'])
      ? (source['font'] as keyof typeof DESIGN_FONTS)
      : 'system';
  if (source['font'] !== undefined && font !== source['font'])
    warnings.push('Schrift nicht freigegeben. Systemschrift gilt.');
  const logoInput = source['logo'];
  // Same-origin, path-only raster images. No URL schemes, query strings or executable formats.
  const logo =
    typeof logoInput === 'string' &&
    /^(?:\/?[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(?:png|webp|jpe?g)$/i.test(logoInput) &&
    !logoInput.startsWith('//')
      ? logoInput
      : 'kommonitor-logo.png';
  if (logoInput !== undefined && logo !== logoInput)
    warnings.push('Logoquelle nicht freigegeben. Standardlogo gilt.');
  const mapsInput = record(source['maps']);
  const override = classificationMapping(mapsInput['override']);
  const overrideIssues: string[] = [];
  if (mapsInput['override'] !== undefined) {
    if (!override)
      overrideIssues.push('Installationsvorgabe für Karten hat kein gültiges Objektformat');
    else
      for (const key of ['classificationMethod', 'numClasses', 'colorBrewerSchemeName'] as const) {
        if (record(mapsInput['override'])[key] !== undefined && override[key] === undefined)
          overrideIssues.push(`Installationsvorgabe für ${key} hat kein gültiges Format`);
      }
  }
  warnings.push(...overrideIssues);
  const palettes: NonNullable<MapDesign['palettes']> = {};
  for (const [name, variants] of Object.entries(record(mapsInput['palettes']))) {
    if (!/^[\w -]{1,64}$/.test(name) || ['__proto__', 'constructor', 'prototype'].includes(name))
      continue;
    const validated: Record<number, readonly string[]> = {};
    for (const [size, colours] of Object.entries(record(variants))) {
      const n = Number(size);
      if (
        Number.isInteger(n) &&
        n >= 3 &&
        n <= 9 &&
        Array.isArray(colours) &&
        colours.length === n &&
        colours.every(colour)
      )
        validated[n] = [...colours] as string[];
      else warnings.push(`Ungültige Kartenpalette ${name}.`);
    }
    palettes[name] = validated;
  }
  return {
    name: text(source['name'], 'KomMonitor Kompakt', 100),
    subtitle: text(source['subtitle'], 'Kommunale Daten verständlich erklärt', 160),
    logo,
    font,
    tokens,
    maps: {
      override,
      overrideIssues,
      fallback: classificationMapping(mapsInput['fallback']),
      palettes,
    },
    warnings,
  };
}
export function applyInstallationDesign(design: InstallationDesign, root: HTMLElement): void {
  for (const key of Object.keys(TOKEN_CSS) as (keyof DesignTokens)[])
    root.style.setProperty(TOKEN_CSS[key], design.tokens[key]);
  root.style.setProperty('--custom-font-family', DESIGN_FONTS[design.font]);
  root.style.setProperty(
    '--on-brand',
    contrast('#ffffff', design.tokens.primaryText) >= 4.5 ? '#ffffff' : '#000000'
  );
}
