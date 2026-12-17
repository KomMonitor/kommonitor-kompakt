import essenTopics from 'app/util/essen-topics.fixture.json';
import { indicatorTopicFields } from 'app/util/topic-fields';
import { LocalTagCatalog } from './tag-catalog.service';
import type { DataManagement } from 'app/services/data-management/data-management.service';
import type { TopicView } from 'app/models/topic-view.models';

describe('Kategorien vorhandener veröffentlichter Ansichten', () => {
  const data = {
    topics: async () => [],
    georesources: async () => [],
  } as unknown as DataManagement;

  beforeEach(() => localStorage.clear());

  it('bietet bestehende Zuordnungen auch ohne eigenen Redaktionsbestand an', async () => {
    const view = {
      ageCohorts: ['65 Jahre oder älter'],
      lifeSituations: ['Älter werden'],
      topicField: 'Alter & Pflege',
    } as TopicView;
    const catalog = new LocalTagCatalog(data, async () => [view, view]);
    expect(await catalog.all()).toEqual({
      ageCohorts: [{ value: '65 Jahre oder älter', origin: 'daten' }],
      lifeSituations: [{ value: 'Älter werden', origin: 'daten' }],
      topicFields: [],
    });
  });

  it('takes topic fields only from indicator roots and prevents local topic additions', async () => {
    localStorage.setItem(
      'kommonitor-kompakt-kategorien-v2',
      JSON.stringify({ topicFields: ['Old own field'] })
    );
    const fixtureData = {
      ...data,
      topics: async () => essenTopics,
    } as unknown as DataManagement;
    const catalog = new LocalTagCatalog(fixtureData, async () => [
      { topicField: 'Published custom field' } as TopicView,
    ]);
    expect('add' in catalog).toBe(false);
    expect('remove' in catalog).toBe(false);
    expect((await catalog.all()).topicFields).toEqual(
      indicatorTopicFields(essenTopics).map((value) => ({ value, origin: 'daten' }))
    );
    expect(localStorage.getItem('kommonitor-kompakt-kategorien-v2')).not.toContain(
      'Another own field'
    );
  });

  it('does not offer or delete legacy local additions when the installation is unavailable', async () => {
    const raw = JSON.stringify({
      ageCohorts: ['Legacy cohort'],
      lifeSituations: ['Legacy life situation'],
    });
    localStorage.setItem('kommonitor-kompakt-kategorien-v2', raw);
    const catalog = new LocalTagCatalog(data, async () => {
      throw new Error('unavailable');
    });
    expect(await catalog.all()).toEqual({ ageCohorts: [], lifeSituations: [], topicFields: [] });
    expect(localStorage.getItem('kommonitor-kompakt-kategorien-v2')).toBe(raw);
  });

  it('lädt bei bewusster Aktualisierung die Quelldaten frisch', async () => {
    const fresh = jest.fn().mockReturnValue(data);
    const catalog = new LocalTagCatalog({ ...data, fresh } as unknown as DataManagement);
    await catalog.all();
    expect(fresh).not.toHaveBeenCalled();
    await catalog.all({ fresh: true });
    expect(fresh).toHaveBeenCalledTimes(1);
  });
});
