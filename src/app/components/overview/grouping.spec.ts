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

describe('Gliederung nach KomMonitor-Themenfeldern', () => {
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

  it('ordnet über den Leitindikator dem Hauptthema zu, Unterthemen eingeschlossen', () => {
    expect(fieldOf(older)).toBe('Bevölkerung');
    expect(fieldOf(school)).toBe('Bildung');
    expect(fieldOf(byName)).toBe('Sozioökonomische Lage');
  });

  it('ordnet Ansichten ohne Themenbezug oder auflösbaren Indikator Weitere Fragen zu', () => {
    expect(fieldOf(noTopic)).toBe(OTHER_QUESTIONS);
    expect(fieldOf(unknown)).toBe(OTHER_QUESTIONS);
    expect(topicFieldResolver([], [])(older)).toBe(OTHER_QUESTIONS);
  });

  it('gruppiert jede Ansicht genau einmal in KomMonitor-Reihenfolge, Weitere Fragen zuletzt', () => {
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

  it('bietet nur belegte Themenfelder mit Anzahl an', () => {
    expect(topicFieldFacets([poverty, byName, older, noTopic], fieldOf, order)).toEqual([
      { value: 'Bevölkerung', count: 1 },
      { value: 'Sozioökonomische Lage', count: 2 },
      { value: OTHER_QUESTIONS, count: 1 },
    ]);
  });

  it('verknüpft mehrere Themenfelder mit oder, ohne Wahl keine Einschränkung', () => {
    const all = [older, school, poverty];
    expect(withTopicFields(all, new Set(), fieldOf)).toEqual(all);
    expect(withTopicFields(all, new Set(['Bildung', 'Bevölkerung']), fieldOf)).toEqual([
      older,
      school,
    ]);
  });

  it('findet Ansichten auch über ihr KomMonitor-Themenfeld', () => {
    expect(matching([older, school], 'bildung', fieldOf)).toEqual([school]);
    expect(matching([older, school], 'bildung')).toEqual([]);
  });
});

describe('Filter nach Zielgruppe und Lebenslage', () => {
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

  it('zählt Zielgruppen pro Ansicht einmal und ignoriert leere Begriffe', () => {
    expect(facetsOf(all, 'ageCohorts')).toEqual([
      { value: 'Ältere', count: 1 },
      { value: 'Kinder', count: 1 },
    ]);
    expect(facetsOf([], 'ageCohorts')).toEqual([]);
  });

  it('erhält alle Ansichten ohne Zielgruppenwahl und verknüpft mehrere Zielgruppen mit oder', () => {
    expect(withCohorts(all, new Set())).toEqual(all);
    expect(withCohorts(all, new Set(['Kinder', 'Ältere']))).toEqual([child, older]);
    expect(withCohorts(all, new Set(['Kinder']))).toEqual([child]);
  });

  it('verknüpft Zielgruppe und Suche', () => {
    const filtered = matching(withCohorts(all, new Set(['Kinder'])), '  KINDER  ');
    expect(filtered).toEqual([child]);
    expect(matching(filtered, 'unbekannt')).toEqual([]);
  });

  it('sucht weiterhin nach Themenfeld und Indikator und zusätzlich nach Lebenslagen', () => {
    expect(matching(all, '   ')).toEqual(all);
    expect(matching(all, '65 Jahre')).toEqual(all);
    expect(matching(all, 'Alter & Pflege')).toEqual([older]);
    expect(matching(all, '  HERAUSFORDERNDE LEBENSLAGEN ')).toEqual([child]);
  });

  it('verknüpft Lebenslagen mit oder und mit der Zielgruppe mit und', () => {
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
