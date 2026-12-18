import { LocalViewStore } from 'app/services/view-store/testing/local-view-store';
import type { TopicView } from 'app/models/topic-view.models';
import { VIEWS } from 'app/components/topic-view/testing/topic-views.data';
import { normalizeTopicView } from 'app/models/topic-view.contract';

const SHIPPED: TopicView[] = [
  {
    id: 'beispiel',
    topicField: 'Test',
    question: 'Eine Frage?',
    teaser: 'Ein Anriss.',
    leadIndicator: 'Irgendein Indikator',
    keyStatement: 'Im Mittel {mittel} {einheit}.',
    interpretation: '',
    caveat: '',
    owner: 'Stelle',
    ownerMail: 'stelle@beispiel.de',
    lastReviewed: '01.10.2026',
  },
];

describe('Local topic view storage', () => {
  let store: LocalViewStore;

  beforeEach(async () => {
    localStorage.clear();
    store = new LocalViewStore(SHIPPED);
  });

  it('preserves the published reader state when saving a draft and reopens the working state', async () => {
    const live = { ...SHIPPED[0], published: true, question: 'Freigegeben' };
    await store.save(live);
    await store.save({ ...live, published: false, question: 'Unfertig', isPublic: true });
    expect((await store.all())[0].question).toBe('Freigegeben');
    expect((await new LocalViewStore(SHIPPED).drafts())[0]).toMatchObject({
      question: 'Unfertig',
      isPublic: true,
      published: true,
    });
    await store.save({ ...live, question: 'Neue Freigabe', published: true });
    expect((await store.all())[0].question).toBe('Neue Freigabe');
    await store.withdraw(live.id);
    expect((await store.all())[0].published).toBe(false);
  });

  it('returns the template when nothing is stored', async () => {
    expect((await store.all()).map((a) => a.id)).toEqual(['beispiel']);
  });

  it('returns the template as a copy so it cannot be changed', async () => {
    const eins = await store.all();
    eins[0]!.question = 'Verändert';
    expect((await store.all())[0]!.question).toBe('Eine Frage?');
  });

  it('overwrites an existing view instead of duplicating it', async () => {
    await store.save({ ...SHIPPED[0]!, question: 'Neue Frage?' });
    const all = await store.all();
    expect(all).toHaveLength(1);
    expect(all[0]!.question).toBe('Neue Frage?');
  });

  it('shows newly shipped views even after the first save', async () => {
    await store.save({ ...SHIPPED[0]!, question: 'Geändert?' });
    const withNew = new LocalViewStore([...SHIPPED, { ...SHIPPED[0]!, id: 'frisch' }]);
    const all = await withNew.all();
    expect(all.map((a) => a.id).sort()).toEqual(['beispiel', 'frisch']);
    expect(all.find((a) => a.id === 'beispiel')!.question).toBe('Geändert?');
  });

  it('appends a new view', async () => {
    await store.save({ ...SHIPPED[0]!, id: 'zweite', question: 'Zweite?' });
    expect((await store.all()).map((a) => a.id)).toEqual(['beispiel', 'zweite']);
  });

  it('does not restore a deleted example view', async () => {
    await store.remove('beispiel');
    expect(await store.all()).toEqual([]);
    const fresh = new LocalViewStore(SHIPPED);
    expect(await fresh.all()).toEqual([]);
  });

  it('deletes a view', async () => {
    await store.save({ ...SHIPPED[0]!, id: 'zweite' });
    await store.remove('beispiel');
    expect((await store.all()).map((a) => a.id)).toEqual(['zweite']);
  });

  it('restores the initial state with reset', async () => {
    await store.save({ ...SHIPPED[0]!, question: 'Verändert?' });
    await store.reset();
    expect((await store.all())[0]!.question).toBe('Eine Frage?');
  });

  it('propagates write errors and preserves the previously saved browser state', async () => {
    await store.save({ ...SHIPPED[0], question: 'Vorher gespeichert?' });
    const before = localStorage.getItem('kommonitor-kompakt-ansichten-v1');
    const write = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('voll', 'QuotaExceededError');
    });
    try {
      await expect(store.save({ ...SHIPPED[0], question: 'Noch ungespeichert?' })).rejects.toThrow(
        'voll'
      );
      expect(localStorage.getItem('kommonitor-kompakt-ansichten-v1')).toBe(before);
      expect((await new LocalViewStore(SHIPPED).all())[0].question).toBe('Vorher gespeichert?');
    } finally {
      write.mockRestore();
    }
  });

  it('reads the old list format and preserves all IDs during compatible saving', async () => {
    const view = {
      ...SHIPPED[0],
      leadIndicatorId: 'lead',
      companionIndicators: Array.from({ length: 10 }, (_, i) => `Indikator ${i}`),
      companionIndicatorIds: Array.from({ length: 10 }, (_, i) => `id-${i}`),
    };
    localStorage.setItem('kommonitor-kompakt-ansichten-v1', JSON.stringify([view]));
    const raw = localStorage.getItem('kommonitor-kompakt-ansichten-v1');
    expect(await store.all()).toEqual([normalizeTopicView(view)]);
    expect(localStorage.getItem('kommonitor-kompakt-ansichten-v1')).toBe(raw);
    await store.save(view);
    expect(await new LocalViewStore(SHIPPED).all()).toEqual([normalizeTopicView(view)]);
  });

  it('preserves more than eight IDs, metadata, media and ordered blocks after saving and reloading', async () => {
    const view = normalizeTopicView({
      ...SHIPPED[0],
      id: 'eigene-stabile-kennung',
      published: false,
      leadIndicatorId: 'initial',
      companionIndicators: Array.from({ length: 100 }, () => 'Gleiche Bezeichnung'),
      companionIndicatorIds: Array.from({ length: 100 }, (_, index) => `i-${index}`),
      ageCohorts: ['Senioren'],
      lifeSituations: ['Pflege'],
      georesources: ['Beratung'],
      year: 2025,
      notice: 'Datenhinweis',
      media: {
        kind: 'video',
        source: '/medium.mp4',
        captionsFile: '/text.vtt',
        caption: 'Film',
        altText: 'Erläuterung',
      },
      thresholds: {
        lowerBound: 2,
        upperBound: 7,
        favourable: 'none',
        wording: { low: 'wenig', middle: 'mittel', high: 'viel' },
      },
      layout: [
        { id: 'interpretation', visible: true, width: 12 },
        { id: 'map', visible: false, width: 4, future: { keep: true } },
        { id: 'future-block', payload: { retained: true } },
      ],
      extension: { retained: true },
    });
    await store.save(view);
    const reloaded = new LocalViewStore(SHIPPED);
    const stored = (await reloaded.all()).find((entry) => entry.id === view.id)!;
    expect(stored).toEqual(view);
    await reloaded.save({ ...stored, question: 'Umbenannte Frage?' });
    const edited = (await new LocalViewStore(SHIPPED).all()).find((entry) => entry.id === view.id)!;
    expect(edited).toEqual({ ...view, question: 'Umbenannte Frage?' });
    const envelope = JSON.parse(localStorage.getItem('kommonitor-kompakt-ansichten-v1')!);
    expect(envelope.schemaVersion).toBe(1);
    expect(edited.companionIndicatorIds).toHaveLength(100);
  });

  it.each([
    '{beschädigt',
    '',
    JSON.stringify({ schemaVersion: 99, views: [], deleted: [] }),
    JSON.stringify({ views: [{ ...SHIPPED[0], schemaVersion: 2 }], deleted: [] }),
    JSON.stringify({ views: [{ ...SHIPPED[0], question: null }], deleted: [] }),
    JSON.stringify({
      views: [{ ...SHIPPED[0], companionIndicators: ['A'], companionIndicatorIds: [] }],
      deleted: [],
    }),
    JSON.stringify({ views: [SHIPPED[0], SHIPPED[0]], deleted: [] }),
    JSON.stringify({ views: [], deleted: [null] }),
  ])('reports invalid or future data and prevents overwriting', async (raw) => {
    const key = 'kommonitor-kompakt-ansichten-v1';
    localStorage.setItem(key, raw);
    await expect(store.all()).rejects.toThrow('bleibt erhalten');
    await expect(store.save(SHIPPED[0])).rejects.toThrow('bleibt erhalten');
    await expect(store.remove('beispiel')).rejects.toThrow('bleibt erhalten');
    expect(localStorage.getItem(key)).toBe(raw);
  });

  it('rejects invalid new drafts without changing valid stored data', async () => {
    await store.save(SHIPPED[0]);
    const raw = localStorage.getItem('kommonitor-kompakt-ansichten-v1');
    await expect(
      store.save({
        ...SHIPPED[0],
        leadIndicatorId: 'same',
        companionIndicators: ['Andere Bezeichnung'],
        companionIndicatorIds: ['same'],
      })
    ).rejects.toThrow('mehrfach');
    expect(localStorage.getItem('kommonitor-kompakt-ansichten-v1')).toBe(raw);
  });

  describe('Withdrawn fictional senior poverty view', () => {
    const key = 'kommonitor-kompakt-ansichten-v1';
    const retired = { ...SHIPPED[0]!, id: 'altersarmut-essen' };
    const copied = {
      ...SHIPPED[0]!,
      id: 'alte-kopie',
      leadIndicator: 'Altersarmut, fiktive Beispieldaten',
    };

    it.each(['Liste', 'Zustand'])(
      'suppresses withdrawn browser content in %s format without changing raw data when reading',
      async (format) => {
        const views = [retired, copied, { ...SHIPPED[0]!, question: 'Eigene Bearbeitung?' }];
        localStorage.setItem(
          key,
          JSON.stringify(format === 'Liste' ? views : { views, deleted: ['anderes'] })
        );
        const raw = localStorage.getItem(key);
        expect(await store.all()).toEqual([
          normalizeTopicView({ ...SHIPPED[0]!, question: 'Eigene Bearbeitung?' }),
        ]);
        expect(localStorage.getItem(key)).toBe(raw);
        expect(await new LocalViewStore(SHIPPED).all()).toEqual(await store.all());
      }
    );

    it('also filters old templates and does not restore them after reset', async () => {
      const oldDefaults = new LocalViewStore([...SHIPPED, retired, copied]);
      expect(await oldDefaults.all()).toEqual(SHIPPED.map(normalizeTopicView));
      await oldDefaults.reset();
      expect(await oldDefaults.all()).toEqual(SHIPPED.map(normalizeTopicView));
    });

    it.each([
      retired,
      copied,
      {
        ...SHIPPED[0]!,
        id: 'alte-begleitzahl',
        companionIndicators: ['Altersarmut, fiktive Beispieldaten'],
      },
    ])('prevents saving $id again', async (view) => {
      await expect(store.save(view)).rejects.toThrow('nicht mehr verfügbar');
      expect(await store.all()).toEqual(SHIPPED.map(normalizeTopicView));
    });

    it('returns only the remaining product views and preserves the real age structure', async () => {
      const product = new LocalViewStore(VIEWS);
      const views = await product.all();
      expect(views.map((view) => view.id)).toEqual([
        'teilhabechancen',
        'kinderarmut',
        'altersstruktur',
        'junge-menschen',
        'sozioekonomische-lage',
        'abhaengigkeitsindex',
      ]);
      expect(views.find((view) => view.id === 'altersstruktur')?.leadIndicator).toBe(
        'Anteil Bevölkerung 65 Jahre oder älter'
      );
    });

    it('suppresses old content even when the browser cannot save the cleanup', async () => {
      localStorage.setItem(key, JSON.stringify({ views: [retired, ...SHIPPED], deleted: [] }));
      const write = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('voll');
      });
      try {
        expect(await store.all()).toEqual(SHIPPED.map(normalizeTopicView));
        expect(await new LocalViewStore(SHIPPED).all()).toEqual(SHIPPED.map(normalizeTopicView));
      } finally {
        write.mockRestore();
      }
    });
  });
});
