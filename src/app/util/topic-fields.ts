import type { Indicator, Topic } from 'app/models/domain.models';
import type { TopicView } from 'app/models/topic-view.models';
import { resolveIndicator } from 'app/util/indicator-selection';
export const OTHER_QUESTIONS = 'Weitere Fragen';
/** API indicator roots only, in API order. */
export function indicatorTopicFields(topics: readonly Topic[]): string[] {
  return [
    ...new Set(
      topics
        .filter((t) => t.resource === 'indicator')
        .map((t) => t.name.trim())
        .filter(Boolean)
    ),
  ];
}
/** Valid selected roots win. Free text from older saved views resolves through the lead indicator. */
export function topicFieldResolver(
  topics: readonly Topic[],
  indicators: readonly Indicator[]
): (view: TopicView) => string {
  const fields = new Set(indicatorTopicFields(topics));
  const roots = new Map<string, string>();
  const walk = (topic: Topic, root: string) => {
    if (topic.resource !== 'indicator') return;
    roots.set(topic.id, root);
    topic.children.forEach((child) => walk(child, root));
  };
  topics
    .filter((t) => t.resource === 'indicator' && t.name.trim())
    .forEach((t) => walk(t, t.name.trim()));
  return (view) => {
    const field = view.topicField.trim();
    if (fields.has(field)) return field;
    const id = resolveIndicator(indicators, view.leadIndicator, view.leadIndicatorId)?.topicId;
    return (id && roots.get(id)) || OTHER_QUESTIONS;
  };
}
