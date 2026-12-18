import type { Indicator, SpatialLevel } from 'app/models/domain.models';

/** The same eligible catalog and preference order for overview and detail. */
export function selectSpatialLevel(
  levels: readonly SpatialLevel[],
  indicator: Indicator,
  preferences: readonly (string | null | undefined)[]
): SpatialLevel | undefined {
  const eligible = levels.filter((level) => indicator.spatialLevels.includes(level.name));
  for (const name of preferences) {
    const level = eligible.find((item) => item.name === name);
    if (level) return level;
  }
  return eligible[0];
}

export function spatialReplacementNotice(
  requested: string | null | undefined,
  level: SpatialLevel
): string | null {
  return requested && requested !== level.name
    ? `Die Raumebene "${requested}" ist für diesen Indikator nicht verfügbar. Angezeigt wird ${level.name}.`
    : null;
}
