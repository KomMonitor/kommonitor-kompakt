import type { Indicator, SpatialLevel, Topic } from 'app/models/domain.models';

/** Only explicit headline flags and subordinate references identify a hierarchy. */
export function isSingleIndicator(indicator: Indicator): boolean {
  return !indicator.isHeadlineIndicator && !indicator.referencedIndicatorIds?.length;
}

/** Explicit ids never fall back to another dataset. Names from older saved views resolve only when unambiguous. */
export function resolveIndicator(
  indicators: readonly Indicator[],
  name: string,
  id?: string
): Indicator | undefined {
  if (id) return indicators.find((indicator) => indicator.id === id);
  const matches = [
    ...new Map(
      indicators
        .filter((indicator) => indicator.name === name)
        .map((indicator) => [indicator.id, indicator])
    ).values(),
  ];
  return matches.length === 1 ? matches[0] : undefined;
}

/** Resolve the persisted root label once, then use only topic identity and hierarchy. */
export function indicatorTopicIds(topics: readonly Topic[], field: string): ReadonlySet<string> {
  const ids = new Set<string>();
  const visit = (topic: Topic) => {
    if (topic.resource !== 'indicator' || ids.has(topic.id)) return;
    ids.add(topic.id);
    topic.children.forEach(visit);
  };
  topics
    .filter((topic) => topic.resource === 'indicator' && topic.name.trim() === field.trim())
    .forEach(visit);
  return ids;
}

/** Catalog availability and the explicitly chosen view context, never guessed from names. */
export function indicatorUnavailableReason(
  indicator: Indicator,
  levels?: readonly SpatialLevel[],
  level?: string,
  year?: number
): string | null {
  if (!indicator.years.length) return 'Keine verfügbaren Datenstände';
  if (
    !indicator.spatialLevels.length ||
    (levels && !levels.some((item) => indicator.spatialLevels.includes(item.name)))
  )
    return 'Keine verfügbare Raumebene';
  if (level && !indicator.spatialLevels.includes(level))
    return 'Für die gewählte Raumebene nicht verfügbar';
  if (year !== undefined && !indicator.years.includes(year))
    return 'Für das gewählte Jahr nicht verfügbar';
  return null;
}
