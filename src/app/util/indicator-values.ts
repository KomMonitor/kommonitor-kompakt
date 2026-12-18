/**
 * Rules compared with KomMonitor/web-client IndicatorValueService,
 * revision e041c442d9fe29f6e036e89499885baa77ff8806 (Apache-2.0).
 * Independent typed implementation; stricter input/date validation and explicit
 * suppression configuration.
 */
export type ValueStatus = 'valid' | 'missing' | 'suppressed' | 'invalid';
export interface PreparedValue {
  value: number | null;
  status: ValueStatus;
}

/** No installation-specific suppression code is assumed. */
export function prepareValue(raw: unknown, suppressed: readonly unknown[] = []): PreparedValue {
  if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')) {
    return { value: null, status: 'missing' };
  }
  if (suppressed.some((marker) => Object.is(marker, raw))) {
    return { value: null, status: 'suppressed' };
  }
  // API numbers use a decimal point. Locale strings, booleans, arrays and
  // objects must never become apparently valid values through Number coercion.
  if (
    typeof raw !== 'number' &&
    !(typeof raw === 'string' && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw.trim()))
  ) {
    return { value: null, status: 'invalid' };
  }
  const value = Number(raw);
  return Number.isFinite(value) ? { value, status: 'valid' } : { value: null, status: 'invalid' };
}

/** Keep the existing one-decimal fallback; reject invalid Intl options. */
export function decimalPlaces(precision: unknown): number {
  return typeof precision === 'number' &&
    Number.isInteger(precision) &&
    precision >= 0 &&
    precision <= 20
    ? precision
    : 1;
}

/** Calendar date only, including the unpadded dates delivered by older APIs. */
export function indicatorDate(raw: string): string | null {
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > days[month - 1]!) return null;
  return [match[1], String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
}

/** Prefix matching is anchored, unlike the upstream includes check. */
export function valueAtDate(
  properties: Record<string, unknown>,
  date: string,
  prefix = 'DATE_',
  suppressed: readonly unknown[] = []
): PreparedValue {
  const target = indicatorDate(date.startsWith(prefix) ? date.slice(prefix.length) : date);
  if (!target) return { value: null, status: 'invalid' };
  const keys = Object.keys(properties).filter(
    (key) => key.startsWith(prefix) && indicatorDate(key.slice(prefix.length)) === target
  );
  if (keys.length > 1) return { value: null, status: 'invalid' };
  return prepareValue(keys.length ? properties[keys[0]!] : undefined, suppressed);
}
