import { classificationMapping } from 'app/util/classification';
/**
 * Maps Data Management responses to the domain model.
 *
 * Data Management 5.x names the parent spatial unit directly.
 * In Data Management API 6, the mapper looks up the parent ID in the list of spatial units.
 */
import type {
  Category,
  Topic,
  Georesource,
  Indicator,
  Measurement,
  Place,
  SpatialLevel,
  Series,
  RegionalReferenceValue,
} from 'app/models/domain.models';

import { decimalPlaces, indicatorDate, prepareValue } from 'app/util/indicator-values';
import { toIndicatorMetadata, type RawIndicatorMetadata } from './indicator-metadata.adapter';

/** Indicator metadata returned by the API. */
interface RawIndicator extends RawIndicatorMetadata {
  defaultClassificationMapping?: unknown;
  indicatorId: string;
  isHeadlineIndicator?: boolean;
  referencedIndicators?: { referencedIndicatorId: string }[];
  topicReference?: string | null;
  datasetName?: string;
  indicatorName?: string;
  abbreviation?: string;
  unit?: string;
  interpretation?: string;
  precision?: number;
  applicableSpatialUnits?: { spatialUnitName?: string }[];
  applicableDates?: string[];
  regionalReferenceValues?: RegionalReferenceValue[];
}

/**
 * A spatial level as the API delivers it.
 *
 * The two versions describe the hierarchy differently, and the mapper reads
 * both: Data Management 5.x names the neighbouring levels directly, while the
 * 6.x schema used for the generated types models hierarchies as their own entity
 * with an ordered position and neighbouring IDs per membership. Both are optional here, so a
 * deployment that fills neither still works.
 */
interface RawSpatialLevel {
  spatialUnitId: string;
  spatialUnitLevel?: string;
  /** 5.x */
  nextUpperHierarchyLevel?: string | null;
  /** 5.x */
  nextLowerHierarchyLevel?: string | null;
  /** Data Management API 6 */
  hierarchies?: { hierarchyLevel?: number; nextUpperSpatialUnitId?: string | null }[];
}

/** A GeoJSON feature returned by the indicator values endpoint. */
interface RohMerkmal {
  properties: Record<string, unknown>;
  geometry?: unknown;
}

interface RawCollection {
  features?: RohMerkmal[];
}

export interface ValueMappingOptions {
  datePrefix?: string;
  suppressedValues?: readonly unknown[];
}

export function toIndicator(raw: RawIndicator): Indicator {
  const categories = categoriesFrom(raw.interpretation);
  const metadata = toIndicatorMetadata(raw);
  const { method, source } = metadata;
  return {
    id: raw.indicatorId,
    defaultClassificationMapping: classificationMapping(raw.defaultClassificationMapping),
    ...(raw.isHeadlineIndicator !== undefined
      ? { isHeadlineIndicator: raw.isHeadlineIndicator }
      : {}),
    ...(raw.referencedIndicators?.length
      ? {
          referencedIndicatorIds: raw.referencedIndicators.map(
            (item) => item.referencedIndicatorId
          ),
        }
      : {}),
    ...(raw.topicReference ? { topicId: raw.topicReference } : {}),
    name: raw.datasetName ?? raw.indicatorName ?? 'Ohne Namen',
    shortName: raw.abbreviation,
    unit: raw.unit ?? '',
    interpretation: raw.interpretation ?? '',
    decimals: decimalPlaces(raw.precision),
    spatialLevels: (raw.applicableSpatialUnits ?? [])
      .map((s) => s.spatialUnitName)
      .filter((n): n is string => Boolean(n)),
    applicableDates: [
      ...new Set(
        (raw.applicableDates ?? []).flatMap((date) => {
          const normalized = indicatorDate(date);
          return normalized ? [normalized] : [];
        })
      ),
    ].sort(),
    years: [
      ...new Set(
        (raw.applicableDates ?? []).flatMap((date) => {
          const normalized = indicatorDate(date);
          return normalized ? [Number(normalized.slice(0, 4))] : [];
        })
      ),
    ].sort((a, b) => a - b),
    ...(method ? { method } : {}),
    ...(source ? { source } : {}),
    metadata,
    ...(raw.regionalReferenceValues
      ? { regionalReferenceValues: raw.regionalReferenceValues.map((value) => ({ ...value })) }
      : {}),
    ...(categories ? { categories } : {}),
  };
}

/**
 * Reads the categories of an ordinal indicator from its interpretation note.
 *
 * KomMonitor has no dedicated category field. Essen lists categories in free text,
 * separated by commas or line breaks, as in "1 = high status, 2 = medium status, ...".
 *
 * Categories must be numbered consecutively from 1. Essen's aggregate index for low
 * and very low status omits four of six equals signs. A partial list would silently
 * leave areas uncoloured, so the indicator remains numeric when the list is incomplete.
 *
 * Ordinary notes without numbered assignments remain untouched. Checking the 315
 * indicators in one installation found four matches, all correct.
 */
export function categoriesFrom(interpretation: string | undefined): Category[] | undefined {
  if (!interpretation) return undefined;

  const found: Category[] = [];
  for (const treffer of interpretation.matchAll(/(?:^|[,;\n])\s*(\d+)\s*=\s*([^,;\n]+)/g)) {
    const value = Number.parseInt(treffer[1]!, 10);
    const label = treffer[2]!.trim();
    if (!label || found.some((k) => k.value === value)) continue;
    found.push({ value, label });
  }

  found.sort((a, b) => a.value - b.value);
  const lueckenlos = found.every((k, i) => k.value === i + 1);
  return found.length >= 2 && lueckenlos ? found : undefined;
}

/** A topic tree node returned by the API. */
interface RawTopic {
  topicId?: string;
  topicName?: string;
  topicResource?: string;
  subTopics?: RawTopic[] | null;
}

/** Maps the topic tree, including child nodes. */
export function toTopic(raw: RawTopic): Topic {
  return {
    id: raw.topicId ?? '',
    name: (raw.topicName ?? '').trim(),
    resource: raw.topicResource ?? '',
    children: (raw.subTopics ?? []).map(toTopic),
  };
}

export function toSpatialLevels(levels: RawSpatialLevel[]): SpatialLevel[] {
  const namesById = new Map(levels.map((level) => [level.spatialUnitId, level.spatialUnitLevel]));

  return levels.map((raw) => {
    const upperId = raw.hierarchies?.[0]?.nextUpperSpatialUnitId;
    // Kompakt shows a single parent spatial unit. Matching memberships ensure
    // the same parent is selected regardless of their order.
    const nextCoarserId =
      upperId && raw.hierarchies?.every((entry) => entry.nextUpperSpatialUnitId === upperId)
        ? upperId
        : undefined;
    const upperName = nextCoarserId ? namesById.get(nextCoarserId) : undefined;

    return {
      id: raw.spatialUnitId,
      name: raw.spatialUnitLevel ?? 'Ohne Namen',
      nextCoarser: upperName ?? raw.nextUpperHierarchyLevel ?? undefined,
      nextCoarserId,
      nextFiner: raw.nextLowerHierarchyLevel ?? undefined,
      position: raw.hierarchies?.[0]?.hierarchyLevel,
    };
  });
}

/**
 * Builds a time series from columns such as DATE_2020-01-01 and DATE_2021-01-01.
 * Uppercase fields ID and NAME hold the area identifier and name.
 */
export function toSeries(
  collection: RawCollection,
  mitGeometrie = false,
  options: ValueMappingOptions = {}
): Series[] {
  const prefix = options.datePrefix ?? 'DATE_';
  return (collection.features ?? []).map((merkmal) => {
    const p = merkmal.properties ?? {};
    const byYear = new Map<number, Measurement[]>();
    for (const [key, raw] of Object.entries(p)) {
      if (!key.startsWith(prefix)) continue;
      const date = indicatorDate(key.slice(prefix.length));
      if (!date) continue;
      const year = Number(date.slice(0, 4));
      const measurement: Measurement = {
        year,
        date,
        ...prepareValue(raw, options.suppressedValues),
      };
      byYear.set(year, [...(byYear.get(year) ?? []), measurement]);
    }
    // The UI selects years. Reducing multiple source dates to one annual value
    // requires an explicit rule.
    const values: Measurement[] = [...byYear.entries()]
      .map(([year, entries]) =>
        entries.length === 1 ? entries[0]! : { year, value: null, status: 'invalid' as const }
      )
      .sort((a, b) => a.year - b.year);

    return {
      area: {
        id: String(p['ID'] ?? ''),
        name: String(p['NAME'] ?? 'Ohne Namen'),
        ...(mitGeometrie ? { geometry: merkmal.geometry } : {}),
      },
      values,
      sourceValues: [...byYear.values()].flat().sort((a, b) => a.date!.localeCompare(b.date!)),
    };
  });
}

/** Raw georesource returned by the API. */
interface RawGeoresource {
  georesourceId?: string;
  datasetName?: string;
  metadata?: { description?: string } | null;
  poiMarkerStyle?: string;
  poiMarkerText?: string;
  poiSymbolBootstrap3Name?: string;
}

/** Raw collection of point features. */
interface RawPlaces {
  features?: {
    geometry?: { type?: string; coordinates?: unknown };
    properties?: Record<string, unknown>;
  }[];
}

/** Maps georesource metadata to the domain model. */
export function toGeoresource(raw: RawGeoresource): Georesource {
  return {
    id: raw.georesourceId ?? '',
    name: raw.datasetName ?? '',
    description: raw.metadata?.description ?? '',
    marker: {
      style: raw.poiMarkerStyle,
      text: raw.poiMarkerText,
      symbol: raw.poiSymbolBootstrap3Name,
    },
    places: [],
  };
}

/**
 * Reads points from a GeoJSON collection.
 *
 * Topic views support point features. Properties other than ID and NAME are kept
 * as details so the view can display the information supplied by the source.
 */
export function toPlaces(raw: RawPlaces): Place[] {
  const places: Place[] = [];
  for (const f of raw.features ?? []) {
    if (f.geometry?.type !== 'Point') continue;
    const k = f.geometry.coordinates;
    if (!Array.isArray(k) || k.length < 2) continue;
    const [longitude, latitude] = k;
    if (
      typeof longitude !== 'number' ||
      typeof latitude !== 'number' ||
      !Number.isFinite(longitude) ||
      !Number.isFinite(latitude) ||
      longitude < -180 ||
      longitude > 180 ||
      latitude < -90 ||
      latitude > 90
    )
      continue;

    const p = f.properties ?? {};
    const details: Record<string, string> = {};
    for (const [name, value] of Object.entries(p)) {
      if (name === 'ID' || name === 'NAME' || value === null || value === undefined) continue;
      details[name] = String(value);
    }
    places.push({
      id: String(p['ID'] ?? places.length),
      name: String(p['NAME'] ?? 'Ohne Namen'),
      longitude,
      latitude,
      details,
    });
  }
  return places;
}
