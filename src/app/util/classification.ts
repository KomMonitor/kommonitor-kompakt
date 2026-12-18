import { MAP_PALETTES } from './map-palettes';

export type Method = 'QUANTILE' | 'EQUAL_INTERVAL';
/** Safe publisher metadata. Unknown names are retained so fallback stays explainable. */
export interface ClassificationMapping {
  classificationMethod?: string;
  numClasses?: number;
  colorBrewerSchemeName?: string;
}
export interface MapDesign {
  override?: ClassificationMapping;
  /** Parser notices for malformed override fields, without raw configuration values. */
  overrideIssues?: readonly string[];
  fallback?: ClassificationMapping;
  palettes?: Record<string, Record<number, readonly string[]>>;
}
export interface Class {
  from: number;
  to: number;
  colour: string;
  count: number;
  label?: string;
}
export function classificationMapping(raw: unknown): ClassificationMapping | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const item = raw as Record<string, unknown>;
  const text = (value: unknown) =>
    typeof value === 'string' && /^[\w -]{1,64}$/.test(value) ? value : undefined;
  return {
    classificationMethod: text(item['classificationMethod']),
    colorBrewerSchemeName: text(item['colorBrewerSchemeName']),
    numClasses:
      typeof item['numClasses'] === 'number' && Number.isInteger(item['numClasses'])
        ? item['numClasses']
        : undefined,
  };
}
const finite = (value: number | null): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** One set of non-overlapping bounds for polygon fill, legend counts and exports. */
export function classify(
  values: readonly (number | null)[],
  classCount = 5,
  method: Method = 'QUANTILE',
  colours: readonly string[] = MAP_PALETTES['OrRd']![5]!
): Class[] {
  const numbers = values.filter(finite).sort((a, b) => a - b);
  if (!numbers.length) return [];
  const k = Math.min(
    Number.isInteger(classCount) && classCount > 0 ? classCount : 5,
    numbers.length,
    9
  );
  const min = numbers[0]!,
    max = numbers.at(-1)!;
  if (min === max) return [{ from: min, to: max, colour: colours.at(-1)!, count: numbers.length }];
  const interior = Array.from({ length: k - 1 }, (_, i) =>
    method === 'QUANTILE'
      ? numbers[Math.floor(((i + 1) * numbers.length) / k)]!
      : min + ((max - min) * (i + 1)) / k
  );
  // Equal values must never be split between two classes; remove zero-width duplicates.
  const bounds = [min, ...new Set(interior.filter((x) => x > min && x <= max)), max];
  const classes: Class[] = bounds.slice(0, -1).map((from, i) => ({
    from,
    to: bounds[i + 1]!,
    colour: colours[Math.min(i, colours.length - 1)]!,
    count: 0,
  }));
  for (const number of numbers) {
    const item = classOf(number, classes);
    if (item) item.count++;
  }
  return classes;
}
export function classifyByCategory(
  values: readonly (number | null)[],
  categories: readonly { value: number; label: string }[],
  colours: readonly string[] = MAP_PALETTES['OrRd']![Math.max(3, Math.min(9, categories.length))]!
): Class[] {
  return categories
    .filter((c, i) => finite(c.value) && categories.findIndex((x) => x.value === c.value) === i)
    .map((category, i) => ({
      from: category.value,
      to: category.value,
      colour: colours[Math.min(i, colours.length - 1)]!,
      count: values.filter((w) => finite(w) && w === category.value).length,
      label: category.label,
    }));
}
export function classOf(value: number | null, classes: readonly Class[]): Class | null {
  if (!finite(value)) return null;
  if (classes[0]?.label !== undefined) return classes.find((k) => k.from === value) ?? null;
  return (
    classes.find(
      (k, i) => value >= k.from && (i === classes.length - 1 ? value <= k.to : value < k.to)
    ) ?? null
  );
}

/** Explicit installation overrides, API, installation fallback, then built-in defaults per field. */
export function resolveClassification(
  values: readonly (number | null)[],
  indicator: {
    defaultClassificationMapping?: ClassificationMapping;
    categories?: readonly { value: number; label: string }[];
  },
  design: MapDesign = {}
) {
  const requested = indicator.defaultClassificationMapping;
  const override = design.override;
  const fallback = design.fallback;
  const issues: string[] = [...(design.overrideIssues ?? [])];
  const overridden: string[] = [];
  const select = <T>(
    field: keyof ClassificationMapping,
    label: string,
    valid: (value: unknown) => value is T,
    builtin: T
  ): T => {
    const installed = override?.[field];
    if (valid(installed)) {
      overridden.push(label);
      return installed;
    }
    if (installed !== undefined)
      issues.push(
        `Installationsvorgabe für ${label} ${String(installed)} nicht verfügbar oder ungültig`
      );
    const api = requested?.[field];
    if (valid(api)) return api;
    issues.push(
      api === undefined
        ? `Keine API-Vorgabe für ${label}`
        : `API-Vorgabe für ${label} ${String(api)} nicht verfügbar oder ungültig`
    );
    if (valid(fallback?.[field])) return fallback![field] as T;
    return builtin;
  };
  const supportedMethod = (value: unknown): value is Method =>
    value === 'QUANTILE' || value === 'EQUAL_INTERVAL';
  // Categories keep their given names and exact values, regardless of numeric overrides.
  const categoryCount = indicator.categories?.length;
  const method = categoryCount
    ? 'QUANTILE'
    : select('classificationMethod', 'Verfahren', supportedMethod, 'QUANTILE');
  const validCount = (n: unknown): n is number =>
    typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 9;
  const count = categoryCount || select('numClasses', 'Klassenanzahl', validCount, 5);
  const paletteCount = Math.max(3, categoryCount || count);
  const palette = (name: string | undefined) =>
    name
      ? (MAP_PALETTES[name]?.[paletteCount] ?? design.palettes?.[name]?.[paletteCount])
      : undefined;
  const scheme = select(
    'colorBrewerSchemeName',
    'Farbpalette',
    (name): name is string => typeof name === 'string' && !!palette(name),
    'OrRd'
  );
  const colours = palette(scheme) ?? MAP_PALETTES['OrRd']![5]!;
  const effectiveCount = categoryCount || count;
  const selectedColours = effectiveCount < 3 ? colours.slice(-effectiveCount) : colours;
  const classes = categoryCount
    ? classifyByCategory(values, indicator.categories!, selectedColours)
    : classify(values, count, method, selectedColours);
  const classLabel = classes.length === 1 ? 'Klasse' : 'Klassen';
  const classificationDescription = categoryCount
    ? `Benannte Stufen, ${classes.length} ${classLabel}.`
    : `${method === 'QUANTILE' ? 'Quantilverfahren' : 'Gleiche Werteintervalle'}, ${classes.length} ${classLabel}.`;
  const description =
    classificationDescription +
    (overridden.length
      ? ` Installationsvorgabe für ${overridden.join(', ')}. Farbpalette ${scheme}.`
      : '');
  return {
    classes,
    method,
    scheme,
    description,
    fallbackNotice: issues.length
      ? `Rückfall auf verfügbare API-, Installations- oder Standardvorgaben. ${issues.join('. ')}.`
      : '',
  };
}
