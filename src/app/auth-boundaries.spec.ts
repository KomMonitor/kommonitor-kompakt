import { PublishedReadError } from './services/view-store/published-view-store';
import { EnvConfig } from './services/env-config/env-config.service';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import {
  DATA_MANAGEMENT,
  EDITORIAL_VIEW_STORE,
  PROVIDERS,
  TAG_CATALOG,
  VIEW_STORE,
} from './app.providers';
import { canEdit } from './guards/auth.guard';
import { Auth, SessionRequiredError } from './services/auth/auth.service';
import type { TopicView } from './models/topic-view.models';
import { VIEWS } from './components/topic-view/topic-views.data';
import { DataManagement } from './services/data-management/data-management.service';

const publicCategories = {
  ageCohorts: [],
  lifeSituations: [],
  topicFields: [],
};
const publicTags = Object.fromEntries(
  Object.entries(publicCategories).map(([kind, values]) => [
    kind,
    values.map((value) => ({ value, origin: 'daten' })),
  ])
);

describe('Sitzungsprüfung an den Schreib- und Routengrenzen', () => {
  const originalFetch = globalThis.fetch;
  let requireSession: jest.Mock;
  let protectedViews: jest.Mock;
  beforeEach(() => {
    localStorage.clear();
    requireSession = jest.fn().mockRejectedValue(new SessionRequiredError());
    protectedViews = jest.fn().mockResolvedValue([
      {
        ...VIEWS[0],
        topicField: 'Geschützter Entwurf',
        ageCohorts: ['Geschützte Kohorte'],
        lifeSituations: ['Geschützte Lebenslage'],
      },
    ]);
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => [],
    } as Response);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        ...PROVIDERS,
        {
          provide: EnvConfig,
          useValue: { topicViewsApiUrl: 'https://config.example.test/api/topic-views' },
        },
        {
          provide: Auth,
          useValue: {
            requireEditorSession: requireSession,
            readerToken: async () => null,
            accessEpoch: () => 0,
          },
        },
        { provide: EDITORIAL_VIEW_STORE, useValue: { all: protectedViews } },
        {
          provide: DATA_MANAGEMENT,
          useValue: { topics: async () => [], georesources: async () => [] },
        },
      ],
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('sperrt Speichern, Löschen, Zurücksetzen und Kategorien nach Sitzungsverlust', async () => {
    localStorage.setItem('unrelated', 'preserved');
    const store = TestBed.inject(VIEW_STORE);
    const tags = TestBed.inject(TAG_CATALOG);
    const previous = JSON.stringify({ ...localStorage });
    for (const mutation of [
      () => store.save({ id: 'synthetic-view' } as TopicView),
      () => store.remove('synthetic-view'),
      () => store.reset(),
    ])
      await expect(mutation()).rejects.toBeInstanceOf(PublishedReadError);
    expect(JSON.stringify({ ...localStorage })).toBe(previous);
    expect(requireSession).not.toHaveBeenCalled();
    await expect(store.all()).resolves.toBeInstanceOf(Array);
    await expect(tags.all()).resolves.toEqual(publicTags);
    expect(protectedViews).not.toHaveBeenCalled();
    expect(requireSession).not.toHaveBeenCalled();
  });

  it('offers a read-only catalogue without touching stored local additions', async () => {
    const tags = TestBed.inject(TAG_CATALOG);
    localStorage.setItem('kommonitor-kompakt-kategorien-v2', '{legacy}');
    expect('add' in tags).toBe(false);
    expect('remove' in tags).toBe(false);
    await expect(tags.all()).resolves.toEqual(publicTags);
    expect(localStorage.getItem('kommonitor-kompakt-kategorien-v2')).toBe('{legacy}');
    expect(requireSession).not.toHaveBeenCalled();
  });

  it('liest nach Sitzungsverlust nur öffentliche Themen und keine geschützten Georessourcen oder Entwürfe', async () => {
    const originalFetch = globalThis.fetch;
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      text: async () =>
        JSON.stringify([
          {
            topicId: 'focus',
            topicName: 'Fokusthemen',
            topicResource: 'indicator',
            subTopics: [
              { topicId: 'public', topicName: 'Öffentliches Thema', topicResource: 'indicator' },
            ],
          },
        ]),
    });
    const token = jest.fn().mockRejectedValue(new SessionRequiredError());
    TestBed.overrideProvider(DATA_MANAGEMENT, {
      useValue: new DataManagement({ baseUrl: 'https://example.invalid', token }),
    });
    globalThis.fetch = fetchMock;
    try {
      await expect(TestBed.inject(TAG_CATALOG).all()).resolves.toEqual({
        ...publicTags,
        topicFields: [{ value: 'Fokusthemen', origin: 'daten' }],
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(fetchMock).toHaveBeenCalledWith(
        'https://config.example.test/api/topic-views/published',
        expect.objectContaining({ headers: {} })
      );
      expect(fetchMock).toHaveBeenCalledWith('https://example.invalid/management/public/topics', {
        headers: { Accept: 'application/json, text/plain, */*' },
        signal: expect.any(AbortSignal),
      });
      expect(token).toHaveBeenCalledTimes(1);
      expect(protectedViews).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('prüft die Sitzung beim Eintritt erneut und führt bei Fehlern zur Zugriffssperre', async () => {
    const enter = () => TestBed.runInInjectionContext(() => canEdit({} as never, {} as never));
    const result = await enter();
    expect(TestBed.inject(Router).serializeUrl(result as never)).toBe('/kein-zugriff');
    requireSession.mockResolvedValue(undefined);
    expect(await enter()).toBe(true);
  });
});
