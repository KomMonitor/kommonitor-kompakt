/**
 * Data layer for KomMonitor Kompakt.
 *
 * Combines the API client and mappers into queries that expose only domain model types.
 */
import {
  KomMonitorClient,
  type ClientSettings,
} from 'app/services/kommonitor-api/kommonitor-api.client';
import {
  toGeoresource,
  toIndicator,
  toPlaces,
  toSpatialLevels,
  toSeries,
  toTopic,
} from 'app/services/data-management/data-management.mapper';
import { assignUpperAreas } from 'app/util/upper-level';
import type {
  Dataset,
  Georesource,
  Indicator,
  SpatialLevel,
  Topic,
} from 'app/models/domain.models';

/** Features of the parent spatial unit, loaded with names and geometries only. */
interface UpperCollection {
  features?: { properties?: Record<string, unknown>; geometry?: unknown }[];
}

export class DataManagement {
  private readonly client: KomMonitorClient;

  constructor(private readonly settings: ClientSettings) {
    this.client = new KomMonitorClient(settings);
  }

  /** Fresh authenticated reads for checking the data actually being exported. */
  fresh(): DataManagement {
    return new DataManagement({ ...this.settings, cache: 'no-store' });
  }

  /** Drop only in-memory catalog results after access-right changes. */
  invalidateCatalogs(): void {
    this.client.invalidateCatalogs();
  }

  /** All indicators accessible to the signed-in user. */
  async indicators(): Promise<Indicator[]> {
    return this.client.fetch(
      '/indicators',
      { metadata: true },
      (raw: Parameters<typeof toIndicator>[0][]) => raw.map(toIndicator)
    );
  }

  /** A single indicator with its metadata. */
  async indicator(id: string): Promise<Indicator> {
    const raw = await this.client.fetch<Parameters<typeof toIndicator>[0]>(`/indicators/${id}`);
    return toIndicator(raw);
  }

  /** All georesources, excluding individual places. */
  async georesources(): Promise<Georesource[]> {
    return this.client.fetch(
      '/georesources',
      { metadata: true },
      (raw: Parameters<typeof toGeoresource>[0][]) => raw.map(toGeoresource)
    );
  }

  /** A georesource with all its places. */
  async georesource(id: string): Promise<Georesource> {
    const data = this.fresh();
    const [all, collection] = await Promise.all([
      data.georesources(),
      data.client.fetch<Parameters<typeof toPlaces>[0]>(`/georesources/${id}/allFeatures`),
    ]).catch((error: unknown) => {
      this.invalidateCatalogs();
      throw error;
    });
    const head = all.find((g) => g.id === id) ?? {
      id,
      name: 'Unbekannte Georessource',
      description: '',
      places: [],
    };
    return { ...head, places: toPlaces(collection) };
  }

  /** All spatial units. */
  /**
   * The installation's topic tree.
   *
   * Supplies the city's vocabulary for age cohorts and life situations rather than
   * a display tree. A new installation returns an almost empty tree until topics are added.
   */
  async topics(): Promise<Topic[]> {
    return this.client.fetch(
      '/topics',
      { public: true, metadata: true },
      (raw: Parameters<typeof toTopic>[0][]) => raw.map(toTopic)
    );
  }

  async spatialLevels(): Promise<SpatialLevel[]> {
    return this.client.fetch('/spatial-units', { metadata: true }, toSpatialLevels);
  }

  /**
   * Values for one indicator, spatial unit and year.
   * The map needs geometries. Charts and rankings use values alone.
   */
  async dataset(
    indikatorId: string,
    raumebeneId: string,
    year: number,
    mitGeometrie = false
  ): Promise<Dataset> {
    // Every new display reaches DM, including metadata with regional references.
    // A stable token and a browser/catalog cache cannot authorize stored results.
    const data = this.fresh();
    const [indicator, levels, collection] = await Promise.all([
      data.indicator(indikatorId),
      this.spatialLevels(),
      data.client.fetch<Parameters<typeof toSeries>[0]>(
        `/indicators/${indikatorId}/${raumebeneId}/${year}/01/01?simplifyGeometries=original`
      ),
    ]).catch((error: unknown) => {
      this.invalidateCatalogs();
      throw error;
    });

    const spatialLevel = levels.find((e) => e.id === raumebeneId) ?? {
      id: raumebeneId,
      name: 'Unbekannte Raumebene',
    };

    const rows = toSeries(collection, mitGeometrie);
    const parents = await this.parentAreas(data, levels, spatialLevel, year, collection);
    if (parents.size === 0) return { indicator, spatialLevel, rows };
    return {
      indicator,
      spatialLevel,
      parentLevel: spatialLevel.nextCoarser,
      rows: rows.map((row) => {
        const parent = parents.get(row.area.id);
        return parent ? { ...row, area: { ...row.area, parent } } : row;
      }),
    };
  }

  /**
   * Maps area IDs to the corresponding entities in the parent spatial unit.
   *
   * The result is empty if the parent spatial unit is missing or fails to load.
   * Areas without a match are omitted.
   */
  private async parentAreas(
    data: DataManagement,
    levels: SpatialLevel[],
    level: SpatialLevel,
    year: number,
    collection: Parameters<typeof toSeries>[0]
  ): Promise<Map<string, string>> {
    const upper = level.nextCoarserId
      ? levels.find((e) => e.id === level.nextCoarserId)
      : levels.find((e) => e.name === level.nextCoarser);
    if (!upper) return new Map();
    try {
      const raw = await data.client.fetch<UpperCollection>(
        `/spatial-units/${upper.id}/${year}/01/01`
      );
      const features = (raw.features ?? []).map((f) => ({
        name: String(f.properties?.['NAME'] ?? ''),
        geometry: f.geometry,
      }));
      const areas = (collection.features ?? []).map((f) => ({
        id: String(f.properties?.['ID'] ?? ''),
        geometry: f.geometry,
      }));
      return assignUpperAreas(
        areas,
        features.filter((f) => f.name)
      );
    } catch {
      return new Map();
    }
  }
}
