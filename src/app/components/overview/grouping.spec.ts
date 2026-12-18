import {
  OTHER_QUESTIONS,
  byTopicField,
  facetsOf,
  matching,
  topicFieldFacets,
  topicFieldResolver,
  withCohorts,
  withFacets,
  withTopicFields,
} from 'app/components/overview/grouping';
import type { Indicator, Topic } from 'app/models/domain.models';
import type { TopicView } from 'app/models/topic-view.models';
function view(id: string, topicField: string, question = 'Eine Frage?'): TopicView {
  return {
    id,
    topicField,
    question,
    teaser: 'Ein Anriss.',
    leadIndicator: 'Anteil Bevölkerung 65 Jahre oder älter',
    spatialLevel: 'Stadtteile Essen',
    keyStatement: 'Im Mittel {mittel} {einheit}.',
    interpretation: '',
    caveat: '',
    owner: 'Sozialplanung',
    ownerMail: 'a@b.de',
    lastReviewed: '04.10.2026',
  };
}

function topic(id: string, name: string, children: Topic[] = []): Topic {
  return { id, name, resource: 'indicator', children };
}

function indicator(id: string, name: string, topicId?: string): Indicator {
  return { id, name, topicId, unit: '%', interpretation: '' } as Indicator;
}

describe('Grouping by KomMonitor topic fields', () => {
  const topics = [
    topic('bev', 'Bevölkerung', [topic('alt', 'Altersgruppen')]),
    topic('bil', 'Bildung'),
    topic('soz', 'Sozioökonomische Lage'),
  ];
  const indicators = [
    indicator('i65', 'Anteil Bevölkerung 65 Jahre oder älter', 'alt'),
    indicator('igym', 'Übergänge Gymnasium', 'bil'),
    indicator('iarm', 'Existenzsicherung', 'soz'),
    indicator('iohne', 'Ohne Thema'),
  ];
  const fieldOf = topicFieldResolver(topics, indicators);
  const order = topics.map((entry) => entry.name);

  const older = { ...view('alter', 'Alter & Pflege'), leadIndicatorId: 'i65' };
  const school = {
    ...view('schule', 'Kinder & Familie'),
    leadIndicator: 'Übergänge Gymnasium',
    leadIndicatorId: 'igym',
  };
  const poverty = { ...view('armut', 'Soziale Lage'), leadIndicatorId: 'iarm' };
  const byName = { ...view('name', 'Alter & Pflege'), leadIndicator: 'Existenzsicherung' };
  const noTopic = { ...view('ohne', 'Zusammenleben'), leadIndicatorId: 'iohne' };
  const unknown = { ...view('fremd', 'Zusammenleben'), leadIndicatorId: 'gibt-es-nicht' };

  it('assigns views to the main topic via the lead indicator, including subtopics', () => {
    expect(fieldOf(older)).toBe('Bevölkerung');
    expect(fieldOf(school)).toBe('Bildung');
    expect(fieldOf(byName)).toBe('Sozioökonomische Lage');
  });

  it('assigns views without a topic or resolvable indicator to Other questions', () => {
    expect(fieldOf(noTopic)).toBe(OTHER_QUESTIONS);
    expect(fieldOf(unknown)).toBe(OTHER_QUESTIONS);
    expect(topicFieldResolver([], [])(older)).toBe(OTHER_QUESTIONS);
  });

  it('groups each view exactly once in KomMonitor order, with Other questions last', () => {
    const groups = byTopicField([noTopic, poverty, older, school, byName], fieldOf, order);
    expect(groups.map((group) => [group.topicField, group.views.map((entry) => entry.id)])).toEqual(
      [
        ['Bevölkerung', ['alter']],
        ['Bildung', ['schule']],
        ['Sozioökonomische Lage', ['armut', 'name']],
        [OTHER_QUESTIONS, ['ohne']],
      ]
    );
    expect(byTopicField([], fieldOf, order)).toEqual([]);
  });

  it('offers only topic fields with evidence and counts', () => {
    expect(topicFieldFacets([poverty, byName, older, noTopic], fieldOf, order)).toEqual([
      { value: 'Bevölkerung', count: 1 },
      { value: 'Sozioökonomische Lage', count: 2 },
      { value: OTHER_QUESTIONS, count: 1 },
    ]);
  });

  it('combines multiple topic fields with OR, with no restriction when none are selected', () => {
    const all = [older, school, poverty];
    expect(withTopicFields(all, new Set(), fieldOf)).toEqual(all);
    expect(withTopicFields(all, new Set(['Bildung', 'Bevölkerung']), fieldOf)).toEqual([
      older,
      school,
    ]);
  });

  it('also finds views through their KomMonitor topic field', () => {
    expect(matching([older, school], 'bildung', fieldOf)).toEqual([school]);
    expect(matching([older, school], 'bildung')).toEqual([]);
  });
});

describe('Filter by target group and life situation', () => {
  const child: TopicView = {
    ...view('kind', 'Kinder & Familie', 'Wo leben viele Kinder?'),
    ageCohorts: [' Kinder ', 'Kinder', '', '   '],
    lifeSituations: [' Aufwachsen ', 'Aufwachsen', 'Herausfordernde Lebenslagen', '', '   '],
  };
  const older: TopicView = {
    ...view('alter', 'Alter & Pflege'),
    ageCohorts: ['Ältere'],
    lifeSituations: ['Älter werden'],
  };
  const unassigned = view('ohne', 'Zusammenleben');
  const all = [child, older, unassigned];

  it('counts each target group once per view and ignores empty terms', () => {
    expect(facetsOf(all, 'ageCohorts')).toEqual([
      { value: 'Ältere', count: 1 },
      { value: 'Kinder', count: 1 },
    ]);
    expect(facetsOf([], 'ageCohorts')).toEqual([]);
  });

  it('keeps all views when no target group is selected and combines multiple target groups with OR', () => {
    expect(withCohorts(all, new Set())).toEqual(all);
    expect(withCohorts(all, new Set(['Kinder', 'Ältere']))).toEqual([child, older]);
    expect(withCohorts(all, new Set(['Kinder']))).toEqual([child]);
  });

  it('combines target group and search', () => {
    const filtered = matching(withCohorts(all, new Set(['Kinder'])), '  KINDER  ');
    expect(filtered).toEqual([child]);
    expect(matching(filtered, 'unbekannt')).toEqual([]);
  });

  it('continues searching by topic field and indicator and also searches by life situation', () => {
    expect(matching(all, '   ')).toEqual(all);
    expect(matching(all, '65 Jahre')).toEqual(all);
    expect(matching(all, 'Alter & Pflege')).toEqual([older]);
    expect(matching(all, '  HERAUSFORDERNDE LEBENSLAGEN ')).toEqual([child]);
  });

  it('combines life situations with OR and with the target group using AND', () => {
    const chosen = new Set(['Aufwachsen']);
    expect(withFacets(all, new Set(), chosen)).toEqual([child]);
    expect(withFacets(all, new Set(['Ältere']), chosen)).toEqual([]);
    expect(withFacets(all, new Set(), new Set(['Aufwachsen', 'Älter werden']))).toEqual([
      child,
      older,
    ]);
    expect(facetsOf(all, 'lifeSituations')).toEqual([
      { value: 'Älter werden', count: 1 },
      { value: 'Aufwachsen', count: 1 },
      { value: 'Herausfordernde Lebenslagen', count: 1 },
    ]);
  });
});
