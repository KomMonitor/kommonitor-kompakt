import type { TopicView } from 'app/models/topic-view.models';
import { OTHER_QUESTIONS } from 'app/util/topic-fields';
export { OTHER_QUESTIONS, topicFieldResolver } from 'app/util/topic-fields';
export interface Group {
  topicField: string;
  views: TopicView[];
}

/** Follows KomMonitor's order, with the other questions group and unknown topics last. */
function byTopicOrder(order: readonly string[]) {
  const rank = (name: string) => {
    const index = order.indexOf(name);
    if (index >= 0) return index;
    return name === OTHER_QUESTIONS ? order.length + 1 : order.length;
  };
  return (a: string, b: string) => rank(a) - rank(b) || a.localeCompare(b, 'de');
}

/** Each topic view belongs to exactly one topic. */
export function byTopicField(
  views: readonly TopicView[],
  fieldOf: (view: TopicView) => string,
  order: readonly string[]
): Group[] {
  const groups = new Map<string, TopicView[]>();
  for (const view of views) {
    const field = fieldOf(view);
    let entries = groups.get(field);
    if (!entries) groups.set(field, (entries = []));
    entries.push(view);
  }
  const compare = byTopicOrder(order);
  return [...groups.entries()]
    .map(([topicField, entries]) => ({ topicField, views: entries }))
    .sort((a, b) => compare(a.topicField, b.topicField));
}

/** Offers topics with at least one view, in KomMonitor's order. */
export function topicFieldFacets(
  views: readonly TopicView[],
  fieldOf: (view: TopicView) => string,
  order: readonly string[]
): Facet[] {
  const counts = new Map<string, number>();
  for (const view of views) counts.set(fieldOf(view), (counts.get(fieldOf(view)) ?? 0) + 1);
  const compare = byTopicOrder(order);
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => compare(a.value, b.value));
}

/** Matches any selected topic, or all topics when none is selected. */
export function withTopicFields(
  views: readonly TopicView[],
  fields: ReadonlySet<string>,
  fieldOf: (view: TopicView) => string
): TopicView[] {
  return views.filter((view) => fields.size === 0 || fields.has(fieldOf(view)));
}

/** A filter option with the number of views that use it. */
export interface Facet {
  value: string;
  count: number;
}

/**
 * Selected terms with no matching views show a count of zero and can still be cleared.
 */
export function withSelected(facets: readonly Facet[], selected: ReadonlySet<string>): Facet[] {
  const missing = [...selected]
    .filter((value) => !facets.some((facet) => facet.value === value))
    .map((value) => ({ value, count: 0 }));
  return [...facets, ...missing];
}

/** Offers assigned terms and counts each term once per view. */
export function facetsOf(
  views: readonly TopicView[],
  field: 'ageCohorts' | 'lifeSituations'
): Facet[] {
  const counts = new Map<string, number>();
  for (const view of views) {
    for (const value of new Set((view[field] ?? []).map((entry) => entry.trim()))) {
      if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => a.value.localeCompare(b.value, 'de'));
}

/** Matches any selected audience, or all audiences when none is selected. */
export function withCohorts(
  views: readonly TopicView[],
  cohorts: ReadonlySet<string>
): TopicView[] {
  return views.filter(
    (view) =>
      cohorts.size === 0 || (view.ageCohorts ?? []).some((value) => cohorts.has(value.trim()))
  );
}

/** Uses OR within each category and AND between audiences and life situations. */
export function withFacets(
  views: readonly TopicView[],
  cohorts: ReadonlySet<string>,
  situations: ReadonlySet<string>
): TopicView[] {
  return withCohorts(views, cohorts).filter(
    (view) =>
      situations.size === 0 ||
      (view.lifeSituations ?? []).some((value) => situations.has(value.trim()))
  );
}

/** Searches questions, teasers, topics, life situations and indicator names. */
export function matching(
  views: readonly TopicView[],
  suchwort: string,
  fieldOf?: (view: TopicView) => string
): TopicView[] {
  const wort = suchwort.trim().toLowerCase();
  if (!wort) return [...views];
  return views.filter((a) =>
    [
      a.question,
      a.teaser,
      a.topicField,
      fieldOf?.(a) ?? '',
      ...(a.lifeSituations ?? []),
      a.leadIndicator,
      ...(a.companionIndicators ?? []),
    ]
      .join(' ')
      .toLowerCase()
      .includes(wort)
  );
}
