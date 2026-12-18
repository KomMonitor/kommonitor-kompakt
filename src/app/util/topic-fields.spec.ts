import topics from './testing/essen-topics.fixture.json';
import { indicatorTopicFields, topicFieldResolver, OTHER_QUESTIONS } from './topic-fields';
import type { Topic, Indicator } from 'app/models/domain.models';
import type { TopicView } from 'app/models/topic-view.models';
const tree: Topic[] = topics;
const find = (nodes: readonly Topic[], name: string): Topic | undefined => {
  for (const node of nodes) {
    if (node.name === name) return node;
    const child = find(node.children, name);
    if (child) return child;
  }
  return undefined;
};
const view = (topicField = '', leadIndicatorId = 'lead') =>
  ({ topicField, leadIndicator: '', leadIndicatorId }) as TopicView;
describe('Essen topic hierarchy as the shared topic-field catalog', () => {
  it('excludes six georesource roots and nested duplicate labels, retaining API order', () => {
    expect(tree).toHaveLength(14);
    expect(indicatorTopicFields(tree)).toEqual([
      'Bevölkerung',
      'Bildung',
      'Flächen und Siedlungsstruktur',
      'Fokusthemen',
      'Gesundheit',
      'Sozioökonomische Lage',
      'Umwelt',
      'Wohnen',
    ]);
  });
  it('resolves nested focus topics by ID despite duplicate child names', () => {
    const focus = tree.find((t) => t.name === 'Fokusthemen')!;
    const education = find(focus.children, 'Bildung')!;
    const resolve = topicFieldResolver(tree, [
      { id: 'lead', name: 'Lead', topicId: education.id },
    ] as Indicator[]);
    expect(resolve(view('Old free text'))).toBe('Fokusthemen');
    expect(resolve(view(' Bildung '))).toBe('Bildung');
    expect(resolve(view('Unknown', 'missing'))).toBe(OTHER_QUESTIONS);
    expect(resolve(view('Wohnen', 'missing'))).toBe('Wohnen');
  });
  it('supports choice before indicator selection and empty focus branches, trimming labels', () => {
    const local = [{ id: 'focus', name: ' Fokusthemen ', resource: 'indicator', children: [] }];
    expect(indicatorTopicFields(local)).toEqual(['Fokusthemen']);
    expect(topicFieldResolver(local, [])(view('Fokusthemen', ''))).toBe('Fokusthemen');
    expect(topicFieldResolver([], [])(view('Legacy'))).toBe(OTHER_QUESTIONS);
  });
});
