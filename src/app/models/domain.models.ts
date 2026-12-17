import type { ClassificationMapping } from 'app/util/classification';
import type { ValueStatus } from 'app/util/indicator-values';

/**
 * The terms KomMonitor Kompakt works with.
 *
 * Deliberately small and deliberately not congruent with the API: maps,
 * charts and tiles should know these types only. When the Data Management
 * schema changes, only the translator in data-management.mapper.ts changes.
 */

/**
 * One step of an indicator that sorts instead of measuring.
 *
 * Essen's socioeconomic status index knows exactly four: 1 is the best-off
 * quarter, 4 the worst-off. The number is a label, not a quantity — the
 * distance between step 1 and step 2 is not twice anything.
 *
 * KomMonitor has no field for this. Essen writes the key into the free-text
 * interpretation, and that is where the translator reads it from; see
 * `categoriesFrom` in data-management.mapper.ts.
 */
export interface Category {
  value: number;
  label: string;
}

/** An indicator, for example the SGB II rate among under-15s. */
export interface IndicatorMetadata {
  description?: string;
  method?: string;
  basis?: string;
  source?: string;
  update?: string;
  notes?: string;
}

/** Publisher-supplied reference values. Their scope/field is assigned explicitly by the view. */
export interface RegionalReferenceValue {
  referenceDate: string;
  regionalSum?: number;
  regionalAverage?: number;
  spatiallyUnassignable?: number;
}

export interface Indicator {
  defaultClassificationMapping?: ClassificationMapping;
  id: string;
  name: string;
  /** Explicit publisher flag, never inferred from the display name. */
  isHeadlineIndicator?: boolean;
  /** Explicit references to subordinate indicators supplied by the API. */
  referencedIndicatorIds?: string[];
  /** Reference to the installation's topic tree, independent of editorial topic fields. */
  topicId?: string;
  /** Short form for tight labels, in the legend for instance. */
  shortName?: string;
  /** Unit of measurement, for example "%" or "Personen". */
  unit: string;
  /** Helps readers place high and low values. */
  interpretation: string;
  /** Decimal places for display. */
  decimals: number;
  /** Spatial levels this indicator has values for. */
  spatialLevels: string[];
  /** Years this indicator has values for, ascending. */
  years: number[];
  /** Normalized dates supplied by the catalog, before annual projection. */
  applicableDates?: string[];
  regionalReferenceValues?: RegionalReferenceValue[];
  /**
   * How the figure is arrived at, in the words of whoever publishes it.
   *
   * This is the one place where the method itself travels with the data, so
   * a view never has to retype it: for Essen's socioeconomic index the field
   * holds the full description — three age groups, z-transformation, equal
   * weighting, the class bounds in standard deviations.
   *
   * Empty in our reference environment: of its 21 indicators none carries
   * the field, while 311 of Essen's 315 do. The test data was copied without
   * it. A view must therefore stand without this text, and show it where it
   * exists.
   */
  method?: string;
  /** Where the figures come from, as the publisher states it. */
  source?: string;
  /** Optional publisher metadata, independent of the editorial topic view. */
  metadata?: IndicatorMetadata;
  /**
   * The steps, where this indicator sorts areas instead of measuring them.
   * Undefined for every ordinary indicator.
   *
   * Where it is set, mean, spread, trend and ranking say nothing and must
   * not be shown: averaging "mittlerer Status" and "niedriger Status" into
   * 2.5 produces a figure that means nothing at all.
   */
  categories?: Category[];
}

/** Whether this indicator sorts into steps instead of measuring. */
export function isCategorical(indicator: Indicator): boolean {
  return (indicator.categories?.length ?? 0) > 0;
}

/**
 * A single place out of a georesource, a care home for instance.
 *
 * Unlike an indicator value it belongs to no area; it has coordinates of
 * its own.
 */
export interface Place {
  id: string;
  name: string;
  /** Longitude and latitude as delivered by the API. */
  longitude: number;
  latitude: number;
  /** Whatever else the source provides, address or capacity for instance. */
  details: Record<string, string>;
}

/**
 * A georesource: a set of places instead of one figure per area.
 *
 * In a topic view it sits as a point layer on top of the shaded map and
 * answers what a figure alone cannot: do many affected people live here,
 * and is there any provision for them nearby?
 */
export interface Georesource {
  id: string;
  name: string;
  description: string;
  places: Place[];
  /** API marker preferences, interpreted through a bounded local symbol catalog. */
  marker?: { style?: string; text?: string; symbol?: string };
}

/**
 * A node of the topic hierarchy an installation keeps.
 *
 * KomMonitor files every indicator and every georesource under a topic, and
 * the tree is where an installation's own vocabulary lives: Essen keeps its
 * age bands under "Bevölkerung → Altersstruktur" and its life situations —
 * Aufwachsen, Älter werden, An(ge)kommen — under "Soziale Einrichtungen".
 *
 * `resource` says which kind of thing a topic files, "indicator" or
 * "georesource". The two trees are separate even where names repeat.
 */
export interface Topic {
  id: string;
  name: string;
  resource: string;
  children: Topic[];
}

/** A spatial level, "Sozialräume" or "Stadtteile" for instance. */
export interface SpatialLevel {
  id: string;
  name: string;
  /**
   * Name of the next coarser level, if the installation records one.
   *
   * KomMonitor keeps the levels in a chain. Essen runs five of them, from
   * the city boundary down to 129 quarters. Reading the chain is the only
   * way to order levels coarse to fine without knowing their names — which
   * differ from city to city.
   */
  nextCoarser?: string;
  /** ID of the next coarser level in Data Management V6. */
  nextCoarserId?: string;
  /** Name of the next finer level, if the installation records one. */
  nextFiner?: string;
  /**
   * Position within the hierarchy, lower means coarser.
   *
   * This is how version 6 of the Data Management API expresses the order.
   * Where it is present it wins, because it is unambiguous even when a
   * level sits in several hierarchies.
   */
  position?: number;
}

/**
 * Orders levels coarse to fine.
 *
 * Three sources, in descending order of trust:
 *
 *  1. The position version 6 states outright.
 *  2. The chain of "next coarser" links. Only upward links are followed —
 *     in the reference environment the downward ones contradict them: after
 *     adding a district level, KomMonitor recorded the city quarters as
 *     having the districts below them, which is the wrong way round. The
 *     upward links were right in every case observed.
 *  3. How many areas a level holds. More areas means finer, and that holds
 *     whatever an installation did or did not record.
 */
export function coarseToFine(
  levels: readonly SpatialLevel[],
  areaCount?: (level: SpatialLevel) => number
): SpatialLevel[] {
  if (levels.every((e) => e.position !== undefined)) {
    return [...levels].sort((a, b) => a.position! - b.position!);
  }

  const byName = new Map(levels.map((e) => [e.name, e]));

  /** How many steps up to the coarsest level. Undefined when unlinked. */
  const depth = (level: SpatialLevel, seen = new Set<string>()): number | undefined => {
    if (seen.has(level.name)) return undefined; // a cycle in the recorded data
    seen.add(level.name);
    const above = level.nextCoarser ? byName.get(level.nextCoarser) : undefined;
    if (!above) return level.nextCoarser ? undefined : 0;
    const d = depth(above, seen);
    return d === undefined ? undefined : d + 1;
  };

  // A level takes part in the chain if it names a coarser one, or if some
  // other level names it. Everything else is unlinked, however many levels
  // happen to sit at the top.
  const genannt = new Set(
    levels.map((e) => e.nextCoarser).filter((n): n is string => !!n && byName.has(n))
  );
  const tiefe = new Map(
    levels.map((e) => [
      e.name,
      (e.nextCoarser && byName.has(e.nextCoarser)) || genannt.has(e.name) ? depth(e) : undefined,
    ])
  );
  const verknuepft = levels.filter((e) => tiefe.get(e.name) !== undefined);
  const rest = levels.filter((e) => tiefe.get(e.name) === undefined);

  // A single linked level says nothing about order; treat it as unlinked.
  if (verknuepft.length < 2) {
    const alle = [...levels];
    if (areaCount) alle.sort((a, b) => areaCount(a) - areaCount(b));
    return alle;
  }

  verknuepft.sort((a, b) => tiefe.get(a.name)! - tiefe.get(b.name)!);
  if (areaCount) rest.sort((a, b) => areaCount(a) - areaCount(b));
  return [...verknuepft, ...rest];
}

/** A single area within a spatial level. */
export interface Area {
  id: string;
  name: string;
  /** GeoJSON geometry, only filled when fetched with geometry. */
  geometry?: unknown;
  /** Name of the parent area, when the spatial hierarchy resolves it. */
  parent?: string;
}

/** Appends the parent name when available, for example "Altstadt (Dorsten)". */
export function areaLabel(area: Area): string {
  return area.parent ? `${area.name} (${area.parent})` : area.name;
}

/** One value at one point in time. */
export interface Measurement {
  year: number;
  /** Normalized source date, where unambiguous. */
  date?: string;
  status?: ValueStatus;
  value: number | null;
}

/** The values of one area over time. */
export interface Series {
  area: Area;
  values: Measurement[];
  /** Complete dated measurements before the existing annual projection. */
  sourceValues?: Measurement[];
}

/**
 * What a presentation needs: one indicator, one spatial level, and one
 * time series per area.
 */
export interface Dataset {
  indicator: Indicator;
  spatialLevel: SpatialLevel;
  /** Name of the parent spatial unit, available only when areas are assigned to it. */
  parentLevel?: string;
  rows: Series[];
}

/** The value of one area in one year, or null. */
export function valueFor(series: Series, year: number): number | null {
  const matches = series.values.filter((m) => m.year === year);
  const value = matches.length === 1 ? matches[0]!.value : null;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Mean across all areas for one year. Basis of the comparison line. */
export function average(dataset: Dataset, year: number): number | null {
  const values = dataset.rows.map((r) => valueFor(r, year)).filter((w): w is number => w !== null);
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/**
 * How many areas sit in each step, for an indicator that sorts.
 *
 * This replaces the ranking there. A ranking would suggest an order within
 * a step that the data does not carry: fifty quarters share "hoher Status"
 * and nothing distinguishes them.
 *
 * Only an exact category value identifies a step. Decimal values must not
 * silently become a neighbouring category.
 */
export function distribution(dataset: Dataset, year: number) {
  const steps = dataset.indicator.categories ?? [];
  const values = dataset.rows.map((r) => valueFor(r, year));
  return {
    steps: steps.map((category) => ({
      category,
      count: values.filter((w) => w !== null && w === category.value).length,
    })),
    without: values.filter((w) => w === null).length,
    total: values.length,
  };
}

/** The step an area sits in, or null. */
export function categoryOf(dataset: Dataset, series: Series, year: number): Category | null {
  const value = valueFor(series, year);
  if (value === null) return null;
  return dataset.indicator.categories?.find((c) => c.value === value) ?? null;
}

/** Areas by value, descending, for the ranking. */
export function ranking(dataset: Dataset, year: number, atMost = 15) {
  return dataset.rows
    .map((r) => ({ area: r.area, value: valueFor(r, year) }))
    .filter((e): e is { area: Area; value: number } => e.value !== null)
    .sort(
      (a, b) =>
        b.value - a.value ||
        a.area.name.localeCompare(b.area.name, 'de') ||
        a.area.id.localeCompare(b.area.id, 'de')
    )
    .slice(0, atMost);
}
