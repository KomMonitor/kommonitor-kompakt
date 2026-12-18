import { decimalPlaces } from 'app/util/indicator-values';

/**
 * Traffic-light logic of the metric tile.
 *
 * Thresholds are optional and configurable per topic view. Without them the tile stays neutral.
 *
 * Two bounds split the values into three levels. Which level counts as
 * favourable is for the editorial side to decide, because the data does not
 * say: a high share of older people is neither good nor bad, a high share of
 * children at risk of poverty clearly is.
 *
 * Accessibility, WCAG 2.1 AA: the rating must not be carried by colour
 * alone. Every level therefore also carries a text, a sign and the value
 * range spelled out.
 */

export type Level = 'good' | 'medium' | 'poor' | 'neutral';

export interface Thresholds {
  /** Values up to here form the lower level. */
  lowerBound: number;
  /** Values from here up form the upper level. */
  upperBound: number;
  /**
   * Which level is the favourable one? "low" means low values are good.
   * "none" means the data supports no rating at all — the levels are then
   * named but not judged.
   */
  favourable: 'low' | 'high' | 'none';
  /**
   * Wording of the three levels. Required when `favourable` is "none",
   * otherwise good / medium / poor apply.
   */
  wording?: { low: string; middle: string; high: string };
}

export interface Assessment {
  level: Level;
  /** For people who cannot tell colours apart. */
  text: string;
  /** Additional sign, likewise independent of colour. */
  sign: string;
  /**
   * The value range of this level spelled out, "ab 28 Prozent" for
   * instance. Without it a rating like "mittel" stays an assertion.
   */
  range: string;
}

const SIGNS: Record<Level, string> = {
  good: '▲',
  medium: '●',
  poor: '▼',
  neutral: '–',
};

const UNRATED: Assessment = {
  level: 'neutral',
  text: 'ohne Bewertung',
  sign: SIGNS.neutral,
  range: '',
};

/** Number with unit, without needless zeros: "28 Prozent". */
function withUnit(value: number, unit: string): string {
  const text = value.toLocaleString('de-DE', { maximumFractionDigits: 1 });
  return unit ? `${text} ${unit}` : text;
}

/**
 * Places a value in one of the three levels.
 *
 * The unit is needed only to spell out the range of the level.
 */
export function assess(value: number | null, thresholds?: Thresholds, unit = ''): Assessment {
  if (value === null || !thresholds) return UNRATED;

  const { lowerBound, upperBound, favourable, wording } = thresholds;

  const position: 'low' | 'middle' | 'high' =
    value <= lowerBound ? 'low' : value >= upperBound ? 'high' : 'middle';

  const range = {
    low: `bis ${withUnit(lowerBound, unit)}`,
    middle: `${withUnit(lowerBound, unit)} bis ${withUnit(upperBound, unit)}`,
    high: `ab ${withUnit(upperBound, unit)}`,
  }[position];

  // Without a rating the tile stays colour-neutral and only names the position.
  if (favourable === 'none') {
    const name = wording ?? { low: 'niedrig', middle: 'mittel', high: 'hoch' };
    return { level: 'neutral', text: name[position], sign: SIGNS.neutral, range };
  }

  const level: Level = position === 'middle' ? 'medium' : position === favourable ? 'good' : 'poor';

  const fallback = { good: 'günstig', medium: 'mittel', poor: 'ungünstig' };
  const text = wording
    ? wording[position === 'middle' ? 'middle' : position]
    : fallback[level as 'good' | 'medium' | 'poor'];

  return { level, text, sign: SIGNS[level], range };
}

/** Number formatted with the decimals from the metadata, German comma. */
export function format(value: number | null, decimals: number): string {
  if (value === null || !Number.isFinite(value)) return 'keine Angabe';
  decimals = decimalPlaces(decimals);
  const options = { minimumFractionDigits: decimals, maximumFractionDigits: decimals };
  // A nonzero source must remain visibly different from an actual zero.
  if (value !== 0 && Math.abs(value) < 0.5 * 10 ** -decimals) {
    const bound = (10 ** -decimals).toLocaleString('de-DE', options);
    return value > 0 ? '< ' + bound : '> -' + bound;
  }
  return value.toLocaleString('de-DE', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}
