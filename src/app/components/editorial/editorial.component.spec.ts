import essenTopics from 'app/util/essen-topics.fixture.json';
import { InstallationDefaults } from 'app/services/installation-defaults/installation-defaults.service';
import { Component, input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { By } from '@angular/platform-browser';
import { DATA_MANAGEMENT, EDITORIAL_VIEW_STORE, TAG_CATALOG, VIEW_STORE } from 'app/app.providers';
import { Editorial } from './editorial.component';
import { TopicView } from 'app/components/topic-view/topic-view.component';
import type { TopicView as ViewModel } from 'app/models/topic-view.models';
import type { PreviewBlock } from 'app/util/preview-block-layout';
import type { Dataset } from 'app/models/domain.models';
import { Auth } from 'app/services/auth/auth.service';

@Component({
  selector: 'app-topic-view',
  template: '<p>{{ view().question }} {{ view().teaser }}</p>',
})
class PreviewStub {
  readonly preview = input(false);
  readonly previewExport = input(false);
  pdfExportContext: () => {
    source: HTMLElement;
    state: () => unknown;
    notes: readonly string[];
    authorize: () => Promise<void>;
  } | null = () => null;
  readonly authorizeExport = input<() => Promise<void>>(async () => {});
  readonly blockLayout = input<readonly PreviewBlock[]>();
  readonly view = input.required<ViewModel>();
  readonly data = input.required<unknown>();
  readonly displayRevision = input(0);
  readonly designOrganization = input<string>();
  readonly discardUnavailableData = jest.fn();
}

const VIEW: ViewModel = {
  id: 'testansicht',
  topicField: 'Bildung',
  question: 'Wo besteht Bedarf?',
  teaser: 'Anteil der Bevölkerung.',
  leadIndicator: 'Anteil',
  spatialLevel: 'Stadtteile',
  keyStatement: 'Im Mittel {mittel} {einheit}.',
  interpretation: '',
  caveat: '',
  owner: 'Sozialplanung',
  ownerMail: '',
  lastReviewed: '19.10.2026',
  published: false,
};

describe('Visueller Ansichten-Editor', () => {
  let fixture: ComponentFixture<Editorial>;
  let host: HTMLElement;
  let save: jest.Mock;
  let catalogAll: jest.Mock;
  let dataset: jest.Mock;
  let views: ViewModel[];

  async function render() {
    // Event handlers can await multiple native store promises outside Angular's render queue.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  function button(text: string): HTMLButtonElement {
    const match = Array.from(host.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === text
    );
    if (!match) throw new Error(`Schaltfläche fehlt: ${text}`);
    return match;
  }
  async function click(text: string) {
    button(text).click();
    await render();
  }
  async function publish() {
    // Isolate publication validation from the separately tested guided-step navigation.
    fixture.componentInstance['guidedStep'].set(4);
    await render();
    await click('Veröffentlichen');
    if (fixture.componentInstance['pendingPublication']()) await click('Jetzt veröffentlichen');
  }
  async function recreate() {
    fixture.destroy();
    fixture = TestBed.createComponent(Editorial);
    host = fixture.nativeElement;
    await render();
  }
  async function enter(name: string, value: string) {
    const field = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`)!;
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    await render();
  }
  beforeEach(async () => {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true,
      value: jest.fn(function (this: HTMLDialogElement) {
        this.setAttribute('open', '');
      }),
    });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', {
      configurable: true,
      value: jest.fn(function (this: HTMLDialogElement) {
        this.removeAttribute('open');
      }),
    });

    save = jest.fn(async (view: ViewModel) => {
      views = views.map((old) => (old.id === view.id ? view : old));
    });
    views = [VIEW];
    catalogAll = jest.fn(async () => ({ ageCohorts: [], lifeSituations: [], topicFields: [] }));
    dataset = jest.fn().mockResolvedValue(AREA_DATA);
    TestBed.configureTestingModule({
      imports: [Editorial],
      providers: [
        provideRouter([]),
        { provide: InstallationDefaults, useValue: { spatialLevel: async () => null } },
        { provide: VIEW_STORE, useValue: { all: async () => views, save } },
        // This suite exercises its explicit in-memory editor fixture, not the central transport.
        { provide: EDITORIAL_VIEW_STORE, useValue: null },
        {
          provide: DATA_MANAGEMENT,
          useValue: {
            dataset,
            indicators: async () => [
              {
                id: 'anteil',
                name: 'Anteil',
                unit: '%',
                spatialLevels: ['Stadtteile'],
                years: [2025],
              },
            ],
            spatialLevels: async () => [{ id: 'stadtteile', name: 'Stadtteile' }],
            georesources: async () => [],
            topics: async () => essenTopics,
          },
        },
        {
          provide: TAG_CATALOG,
          useValue: { all: catalogAll },
        },
      ],
    }).overrideComponent(Editorial, {
      remove: { imports: [TopicView] },
      add: { imports: [PreviewStub] },
    });
    fixture = TestBed.createComponent(Editorial);
    host = fixture.nativeElement;
    await render();
  });

  const AREA_DATA: Dataset = {
    indicator: {
      id: 'anteil',
      name: 'Anteil',
      unit: '%',
      interpretation: '',
      decimals: 0,
      spatialLevels: ['Stadtteile'],
      years: [2025],
    },
    spatialLevel: { id: 'stadtteile', name: 'Stadtteile' },
    rows: [{ area: { id: 'zentrum', name: 'Zentrum' }, values: [{ year: 2025, value: 12 }] }],
  };
  function deferredDataset() {
    let resolve!: (value: Dataset) => void;
    let reject!: (reason: Error) => void;
    const promise = new Promise<Dataset>((ok, fail) => {
      resolve = ok;
      reject = fail;
    });
    return { promise, resolve, reject };
  }
  async function openAreaSource() {
    await click('Bearbeiten');
    await click('2. Antwort');
    const source = host.querySelector<HTMLSelectElement>('[name="zeitreihenquelle"]')!;
    source.value = 'area';
    source.dispatchEvent(new Event('change', { bubbles: true }));
    await render();
  }
  function areaField() {
    return host.querySelector<HTMLSelectElement>('[name="zeitreihengebiet"]')!;
  }

  it('rechecks cached editorial data when opening another preview block', async () => {
    dataset.mockResolvedValue(AREA_DATA);
    await click('Bearbeiten');
    expect(fixture.componentInstance['previewDataset']()).not.toBeNull();
    dataset.mockRejectedValue(new Error('Synthetic source revoked'));
    fixture.componentInstance['selectBlock']('glance');
    await render();
    expect(fixture.componentInstance['previewDataset']()).toBeNull();
    expect(fixture.componentInstance['previewDataState']()).toBe('error');
  });

  it.each([
    [50, 10],
    [10, 10],
  ])(
    'keeps an invalid assessment draft editable and saveable but blocks publication %s / %s',
    async (lowerBound, upperBound) => {
      const thresholds = { lowerBound, upperBound, favourable: 'high' as const };
      views = [{ ...VIEW, thresholds }];
      await recreate();
      await click('Bearbeiten');
      expect(fixture.componentInstance['draft']()?.thresholds).toEqual(thresholds);
      expect(fixture.componentInstance['maengel']()).toContainEqual(
        expect.objectContaining({
          field: 'unten',
          message: expect.stringContaining('kleiner als die obere Grenze'),
        })
      );
      await publish();
      expect(save).not.toHaveBeenCalled();
      await click('Entwurf speichern');
      expect(save).toHaveBeenCalledWith(expect.objectContaining({ thresholds, published: false }));
    }
  );

  it.each(['missing', 'duplicate', 'idle', 'loading', 'error', 'stale'] as const)(
    'blocks an unresolved area source (%s) while retaining draft storage',
    async (state) => {
      const source: ViewModel['timeSeriesSource'] = {
        kind: 'area',
        indicatorId: 'anteil',
        spatialLevelId: 'stadtteile',
        areaId: 'zentrum',
        label: 'Zentrum',
      };
      views = [
        {
          ...VIEW,
          keyStatement: 'Redaktionelle Aussage.',
          leadIndicatorId: 'anteil',
          timeSeriesSource: source,
        },
      ];
      dataset.mockResolvedValue(
        state === 'missing'
          ? { ...AREA_DATA, rows: [] }
          : state === 'duplicate'
            ? { ...AREA_DATA, rows: [...AREA_DATA.rows, ...AREA_DATA.rows] }
            : AREA_DATA
      );
      await recreate();
      await click('Bearbeiten');
      if (state === 'idle' || state === 'loading' || state === 'error')
        fixture.componentInstance['previewDataState'].set(state);
      if (state === 'stale') fixture.componentInstance['previewYear'].set(2024);
      await render();
      expect(fixture.componentInstance['maengel']()).toContainEqual(
        expect.objectContaining({
          field: 'zeitreihenquelle',
          message: expect.stringContaining(
            state === 'missing'
              ? 'fehlt'
              : state === 'duplicate'
                ? 'nicht eindeutig'
                : 'nicht abgeschlossen'
          ),
        })
      );
      await publish();
      expect(save).not.toHaveBeenCalled();
      await click('Entwurf speichern');
      expect(save).toHaveBeenCalledWith(
        expect.objectContaining({ timeSeriesSource: source, published: false })
      );
    }
  );

  it('allows publication after a saved area resolves uniquely in current data', async () => {
    views = [
      {
        ...VIEW,
        leadIndicatorId: 'anteil',
        timeSeriesSource: {
          kind: 'area',
          indicatorId: 'anteil',
          spatialLevelId: 'stadtteile',
          areaId: 'zentrum',
          label: 'Zentrum',
        },
      },
    ];
    await recreate();
    await click('Bearbeiten');
    expect(fixture.componentInstance['maengel']()).toEqual([]);
    await publish();
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ published: true }));
  });

  it('explains loading, failure and empty areas and retries only on deliberate request', async () => {
    views = [{ ...VIEW, leadIndicatorId: 'anteil' }];
    await recreate();
    const pending = deferredDataset();
    dataset
      .mockReturnValueOnce(pending.promise)
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce({ ...AREA_DATA, rows: [] })
      .mockResolvedValueOnce(AREA_DATA);
    await openAreaSource();
    expect(areaField().disabled).toBe(true);
    expect(host.querySelector('#zeitreihengebiet-status')?.textContent).toContain(
      'Gebiete werden geladen.'
    );
    expect(dataset).toHaveBeenCalledTimes(2);
    pending.reject(new Error('503'));
    await render();
    expect(areaField().disabled).toBe(true);
    expect(host.querySelector('#zeitreihengebiet-status')?.textContent).toContain(
      'Gebiete konnten nicht geladen werden.'
    );
    expect(dataset).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance['draft']()?.timeSeriesSource).toBeUndefined();
    await click('Gebiete erneut laden');
    expect(areaField().disabled).toBe(true);
    expect(host.querySelector('#zeitreihengebiet-status')?.textContent).toContain(
      'Keine Gebiete für diese Auswahl verfügbar.'
    );
    expect(dataset).toHaveBeenCalledTimes(3);
    await click('Gebiete erneut laden');
    expect(areaField().disabled).toBe(false);
    expect([...areaField().options].map((option) => option.text)).toEqual([
      'Gebiet wählen',
      'Zentrum',
    ]);
    expect(host.querySelector('#zeitreihengebiet-status')).toBeNull();
    expect(dataset).toHaveBeenCalledTimes(4);
    expect(dataset).toHaveBeenLastCalledWith('anteil', 'stadtteile', 2025, true);
    expect(fixture.componentInstance['draft']()?.timeSeriesSource).toBeUndefined();
    areaField().value = 'zentrum';
    areaField().dispatchEvent(new Event('change', { bubbles: true }));
    await render();
    expect(fixture.componentInstance['draft']()?.timeSeriesSource).toMatchObject({
      kind: 'area',
      areaId: 'zentrum',
    });
  });

  it('preserves a saved area while loading, on failure and after an empty retry', async () => {
    const source: ViewModel['timeSeriesSource'] = {
      kind: 'area',
      indicatorId: 'anteil',
      spatialLevelId: 'stadtteile',
      areaId: 'saved',
      label: 'Gespeichertes Gebiet',
    };
    views = [{ ...VIEW, leadIndicatorId: 'anteil', timeSeriesSource: source }];
    const pending = deferredDataset();
    dataset.mockReturnValueOnce(pending.promise).mockResolvedValueOnce({ ...AREA_DATA, rows: [] });
    await recreate();
    await click('Bearbeiten');
    await click('2. Antwort');
    expect(areaField().value).toBe('saved');
    expect(areaField().selectedOptions[0]?.text).toContain('Gespeichertes Gebiet');
    pending.reject(new Error('503'));
    await render();
    expect(areaField().value).toBe('saved');
    await click('Gebiete erneut laden');
    expect(areaField().value).toBe('saved');
    expect(fixture.componentInstance['draft']()?.timeSeriesSource).toEqual(source);
  });

  it.each(['success', 'failure'])(
    'ignores stale dataset %s after data selection changes',
    async (result) => {
      const stale = deferredDataset();
      const current = deferredDataset();
      dataset
        .mockReturnValueOnce(stale.promise)
        .mockReturnValueOnce(stale.promise)
        .mockReturnValueOnce(current.promise);
      await openAreaSource();
      const year = host.querySelector<HTMLSelectElement>('[name="jahr"]')!;
      year.value = '2025';
      year.dispatchEvent(new Event('change', { bubbles: true }));
      await render();
      expect(dataset).toHaveBeenCalledTimes(3);
      current.resolve(AREA_DATA);
      await render();
      if (result === 'success') stale.resolve({ ...AREA_DATA, rows: [] });
      else stale.reject(new Error('old failure'));
      await render();
      expect(areaField().disabled).toBe(false);
      expect([...areaField().options].map((option) => option.text)).toContain('Zentrum');
      expect(host.querySelector('#zeitreihengebiet-status')).toBeNull();
    }
  );

  it('keeps unavailable saved tokens visible, blocks publication and permits saving the draft', async () => {
    dataset.mockRejectedValue(new Error('Unavailable'));
    views = [
      { ...VIEW, keyStatement: 'Seit {seit} um {veraenderung} {veraenderungsEinheit} {richtung}.' },
    ];
    await recreate();
    await click('Bearbeiten');
    fixture.componentInstance['guidedStep'].set(1);
    await render();
    const field = host.querySelector<HTMLTextAreaElement>('[name="kernaussage"]')!;
    expect(host.querySelector('#statement-token-status')?.textContent).toContain('{seit}');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(host.querySelectorAll('[aria-label="Datenplatzhalter einfügen"] button')).toHaveLength(
      0
    );
    expect(fixture.componentInstance['statementPreview']()).toContain(
      '[veraenderung nicht verfügbar]'
    );
    await publish();
    expect(save).not.toHaveBeenCalled();
    expect(host.querySelector('#kernaussage-error')).toBeNull();
    expect(host.querySelectorAll('#statement-token-status')).toHaveLength(1);
    await click('Entwurf speichern');
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ keyStatement: views[0]!.keyStatement, published: false })
    );
  });

  it('initializes only untouched new statements after data arrives and clears them while loading', async () => {
    const pending = deferredDataset();
    dataset.mockReturnValueOnce(pending.promise);
    await click('Neue Themenansicht');
    const editor = fixture.componentInstance;
    expect(editor['draft']()?.keyStatement).toBe('');
    expect(host.querySelector('.statement-editor .placeholder')).toBeNull();
    editor['setLead'](editor['indicators']()[0]!);
    await render();
    expect(editor['draft']()?.keyStatement).toBe('');
    pending.resolve(AREA_DATA);
    await render();
    expect(editor['draft']()?.keyStatement).toBe(
      'Der ungewichtete Mittelwert der Gebiete beträgt {mittel} {einheit}.'
    );
    expect(dataset).toHaveBeenCalledTimes(1);
    editor['previewDataState'].set('loading');
    await render();
    expect(editor['draft']()?.keyStatement).toBe('');
    expect(editor['unavailableStatementTokens']()).toEqual([]);
    editor['previewDataState'].set('ready');
    await render();
    expect(editor['draft']()?.keyStatement).toContain('{mittel}');
  });

  it.each(['Eigene Aussage', ''])(
    'preserves the first manual statement %p across data changes',
    async (text) => {
      await click('Neue Themenansicht');
      const editor = fixture.componentInstance;
      editor['setLead'](editor['indicators']()[0]!);
      await render();
      editor['set']('keyStatement', text);
      editor['previewDataState'].set('loading');
      await render();
      editor['previewDataState'].set('ready');
      await render();
      expect(editor['draft']()?.keyStatement).toBe(text);
    }
  );

  it.each([
    ['indicators', 'Indikatoren', 'indicators'],
    ['spatialLevels', 'Raumebenen', 'spatialLevels'],
    ['georesources', 'Georessourcen', 'georesources'],
  ] as const)(
    'zeigt den fehlgeschlagenen %s-Katalog und lädt ohne Eingabenverlust erneut',
    async (method, label, target) => {
      const data = TestBed.inject(DATA_MANAGEMENT);
      const request = jest
        .spyOn(data, method)
        .mockRejectedValueOnce(new Error('synthetic unavailable'));
      await recreate();
      expect(host.querySelector('[data-catalog-error]')?.textContent).toContain(
        `${label} konnten nicht geladen werden`
      );
      await click('Bearbeiten');
      await enter('frage', 'Eigene noch ungespeicherte Frage');
      const current = fixture.componentInstance['draft']();
      const retry = button(`${label} erneut laden`);
      retry.click();
      retry.click();
      await render();
      expect(request).toHaveBeenCalledTimes(2);
      expect(host.querySelector('[data-catalog-error]')).toBeNull();
      expect(fixture.componentInstance['draft']()).toBe(current);
      expect(fixture.componentInstance['changed']()).toBe(true);
      expect(fixture.componentInstance[target]()).toBeDefined();
      expect(save).not.toHaveBeenCalled();
    }
  );

  it('leert alle Kataloge beim Zugriffswechsel und bewahrt die Eingaben', async () => {
    await click('Bearbeiten');
    await enter('frage', 'Ungespeicherte Frage');
    const editor = fixture.componentInstance;
    const draft = editor['draft']();
    editor['kategorien'].set({
      ageCohorts: [{ value: 'Privat', origin: 'daten' }],
      lifeSituations: [],
      topicFields: [],
    });
    TestBed.inject(Auth).accessEpoch.update((value) => value + 1);
    await render();
    expect(editor['indicators']()).toEqual([]);
    expect(editor['spatialLevels']()).toEqual([]);
    expect(editor['georesources']()).toEqual([]);
    expect(editor['topics']()).toEqual([]);
    expect(editor['kategorien']().ageCohorts).toEqual([]);
    expect(editor['dataCatalogState']()).toEqual({
      indicators: 'idle',
      spatialLevels: 'idle',
      georesources: 'idle',
    });
    expect(editor['draft']()).toBe(draft);
  });

  it.each(['success', 'error'] as const)(
    'verwirft verspätete Katalog-%s alter Zugriffe',
    async (outcome) => {
      const data = TestBed.inject(DATA_MANAGEMENT);
      let finish!: (value: never) => void;
      const pending = new Promise<never>((resolve, reject) => {
        finish = outcome === 'success' ? resolve : reject;
      });
      jest.spyOn(data, 'indicators').mockReturnValueOnce(pending);
      const editor = fixture.componentInstance;
      const request = editor['loadDataCatalog']('indicators');
      TestBed.inject(Auth).accessEpoch.update((value) => value + 1);
      await render();
      finish((outcome === 'success' ? [{ id: 'alt' }] : new Error('alter Fehler')) as never);
      await request;
      expect(editor['indicators']()).toEqual([]);
      expect(editor['dataCatalogState']().indicators).toBe('idle');
    }
  );

  it.each(['success', 'error'] as const)(
    'verwirft verspätete Themen und Kategorien (%s) nach dem Zugriffswechsel',
    async (outcome) => {
      const data = TestBed.inject(DATA_MANAGEMENT);
      let topics!: (value: never) => void;
      let categories!: (value: unknown) => void;
      jest.spyOn(data, 'topics').mockReturnValueOnce(
        new Promise((resolve, reject) => {
          topics = outcome === 'success' ? resolve : reject;
        })
      );
      catalogAll.mockReturnValueOnce(
        new Promise((resolve, reject) => {
          categories = outcome === 'success' ? resolve : reject;
        })
      );
      await recreate();
      const editor = fixture.componentInstance;
      TestBed.inject(Auth).accessEpoch.update((value) => value + 1);
      await render();
      topics((outcome === 'success' ? essenTopics : new Error('alte Themen')) as never);
      categories(
        outcome === 'success'
          ? { ageCohorts: [{ value: 'Alt', origin: 'daten' }], lifeSituations: [], topicFields: [] }
          : new Error('alte Kategorien')
      );
      await render();
      expect(editor['topics']()).toEqual([]);
      expect(editor['kategorien']().ageCohorts).toEqual([]);
      expect(editor['catalogState']()).toBe('idle');
    }
  );

  it.each(['success', 'error'] as const)(
    'verwirft alte Listen-%s und beendet deren Ladeanzeige beim Zugriffswechsel',
    async (outcome) => {
      const editor = fixture.componentInstance;
      let finish!: (value: never) => void;
      jest.spyOn(TestBed.inject(VIEW_STORE), 'all').mockReturnValueOnce(
        new Promise((resolve, reject) => {
          finish = outcome === 'success' ? resolve : reject;
        })
      );
      const request = editor['refreshList'](false);
      TestBed.inject(Auth).accessEpoch.update((value) => value + 1);
      await render();
      const issue = editor['saveError']();
      finish((outcome === 'success' ? [VIEW] : new Error('alter Listenfehler')) as never);
      await request;
      expect(editor['list']()).toEqual([]);
      expect(editor['loading']()).toBe(false);
      expect(editor['saveError']()).toBe(issue);
    }
  );

  it.each(['success', 'error'] as const)(
    'verändert nach Zerstörung keine Katalogsignale durch %s',
    async (outcome) => {
      let finish!: (value: never) => void;
      catalogAll.mockReturnValueOnce(
        new Promise((resolve, reject) => {
          finish = outcome === 'success' ? resolve : reject;
        })
      );
      const editor = fixture.componentInstance;
      const request = editor['loadCategories']();
      fixture.destroy();
      const categories = editor['kategorien']();
      const state = editor['catalogState']();
      finish(
        (outcome === 'success'
          ? { ageCohorts: [{ value: 'Alt', origin: 'daten' }], lifeSituations: [], topicFields: [] }
          : new Error('zerstört')) as never
      );
      await request;
      expect(editor['kategorien']()).toBe(categories);
      expect(editor['catalogState']()).toBe(state);
    }
  );

  it('aktualisiert Metadaten bewusst ohne Cache und erhält den geöffneten Entwurf', async () => {
    await click('Bearbeiten');
    const editor = fixture.componentInstance;
    const draft = editor['draft']();
    const data = TestBed.inject(DATA_MANAGEMENT);
    const fresh = jest.fn().mockReturnValue(data);
    Object.assign(data, { fresh });
    await editor['refreshList']();
    await render();
    expect(fresh).toHaveBeenCalledTimes(4);
    expect(catalogAll).toHaveBeenLastCalledWith({ fresh: true });
    expect(editor['draft']()).toBe(draft);
  });

  it('ends automatic statement ownership after successful draft saving', async () => {
    await click('Neue Themenansicht');
    const editor = fixture.componentInstance;
    editor['setLead'](editor['indicators']()[0]!);
    await render();
    const statement = editor['draft']()!.keyStatement;
    await click('Entwurf speichern');
    expect(save).toHaveBeenCalled();
    expect(editor['draft']()).toBeNull();
    expect(editor['systemStatement']()).toBe(false);
    await editor['edit'](save.mock.calls.at(-1)![0]);
    editor['previewDataState'].set('loading');
    await render();
    expect(editor['draft']()?.keyStatement).toBe(statement);
  });

  it('keeps automatic ownership after failed saving', async () => {
    save.mockRejectedValueOnce(new Error('Storage unavailable'));
    await click('Neue Themenansicht');
    const editor = fixture.componentInstance;
    editor['setLead'](editor['indicators']()[0]!);
    await render();
    await click('Entwurf speichern');
    expect(editor['saveError']()).toBeTruthy();
    editor['previewDataState'].set('loading');
    await render();
    expect(editor['draft']()?.keyStatement).toBe('');
  });

  it('preserves an opened saved statement even when it equals the generated example', async () => {
    const statement = 'Der ungewichtete Mittelwert der Gebiete beträgt {mittel} {einheit}.';
    views = [{ ...VIEW, keyStatement: statement }];
    await recreate();
    await click('Bearbeiten');
    fixture.componentInstance['previewDataState'].set('loading');
    await render();
    expect(fixture.componentInstance['draft']()?.keyStatement).toBe(statement);
  });

  it('withdraws placeholder choices immediately for loading, errors and stale contexts', async () => {
    await click('Bearbeiten');
    fixture.componentInstance['guidedStep'].set(1);
    await render();
    const editor = fixture.componentInstance;
    expect(editor['statementPlaceholders']().length).toBeGreaterThan(0);
    for (const state of ['loading', 'error'] as const) {
      editor['previewDataState'].set(state);
      await render();
      expect(editor['statementPlaceholders']()).toEqual([]);
      expect(editor['statementPreview']()).toContain('[mittel nicht verfügbar]');
    }
    editor['previewDataState'].set('ready');
    editor['previewDataset'].set({
      ...AREA_DATA,
      indicator: { ...AREA_DATA.indicator, id: 'old' },
    });
    await render();
    expect(editor['statementPlaceholders']()).toEqual([]);
    expect(editor['draft']()?.keyStatement).toBe(VIEW.keyStatement);
  });

  it('offers only supported current-data placeholders and inserts at the caret', async () => {
    await click('Bearbeiten');
    fixture.componentInstance['guidedStep'].set(1);
    await render();
    const group = host.querySelector<HTMLElement>('[aria-label="Datenplatzhalter einfügen"]')!;
    const field = host.querySelector<HTMLTextAreaElement>('[name="kernaussage"]')!;
    expect(group.closest('details')).toBeNull();
    expect(group.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(group.querySelectorAll('button')).toHaveLength(9);
    expect(group.textContent).toContain('Mittelwert');
    expect(group.textContent).not.toMatch(/\{[^}]+\}/);
    expect(group.querySelectorAll('button[title]')).toHaveLength(9);
    const mean = [...group.querySelectorAll('button')].find((item) =>
      item.title.includes('{mittel}')
    )!;
    expect(mean.querySelector('.placeholder-value')?.textContent).toContain('12');
    expect(mean.title).toContain('Aktueller Wert 12');
    await enter('kernaussage', 'Hier X.');
    field.setSelectionRange(5, 6);
    const highest = Array.from(group.querySelectorAll('button')).find((item) =>
      item.title.includes('{hoechsterWert}')
    )!;
    highest.click();
    await render();
    expect(field.value).toBe('Hier {hoechsterWert}.');
    expect(fixture.componentInstance['draft']()?.keyStatement).toBe(field.value);
    expect(field.selectionStart).toBe(20);
    expect(field.selectionEnd).toBe(20);
    expect(field).toBe(document.activeElement);
    const unit = Array.from(group.querySelectorAll('button')).find((item) =>
      item.title.includes('{einheit}')
    )!;
    unit.click();
    await render();
    expect(field.value).toBe('Hier {hoechsterWert}{einheit}.');
    expect(field.selectionStart).toBe(29);
  });

  it('offers API indicator roots only and saves an explicit selection', async () => {
    await click('Bearbeiten');
    const select = host.querySelector<HTMLSelectElement>('[name="themenfeldAuswahl"]')!;
    expect([...select.options].map((option) => option.value)).toEqual([
      '',
      'Bevölkerung',
      'Bildung',
      'Flächen und Siedlungsstruktur',
      'Fokusthemen',
      'Gesundheit',
      'Sozioökonomische Lage',
      'Umwelt',
      'Wohnen',
    ]);
    expect(host.textContent).not.toContain('Eigenes Themenfeld eingeben');
    expect(host.querySelector('[name="themenfeld"]')).toBeNull();
    select.value = 'Bildung';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await render();
    await click('Entwurf speichern');
    expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ topicField: 'Bildung' }));
  });

  it('blocks upper step navigation for an unselected legacy field without overwriting storage', async () => {
    views = [{ ...VIEW, topicField: 'Old free text' }];
    await recreate();
    await click('Bearbeiten');
    const select = host.querySelector<HTMLSelectElement>('[name="themenfeldAuswahl"]')!;
    expect(select.value).toBe('');
    expect(select.required).toBe(true);
    expect(select.getAttribute('aria-required')).toBe('true');
    expect(select.getAttribute('aria-invalid')).toBeNull();
    await click('2. Antwort');
    expect(host.querySelector('.step-count')?.textContent).toContain('Schritt 1 von 5');
    expect(document.activeElement).toBe(select);
    expect(select.getAttribute('aria-invalid')).toBe('true');
    expect(host.querySelector('#themenfeldAuswahl-error')?.textContent).toContain('Bitte wählen');
    expect(views[0]!.topicField).toBe('Old free text');
    expect(save).not.toHaveBeenCalled();
    select.value = 'Bildung';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await render();
    expect(select.getAttribute('aria-invalid')).toBeNull();
    await click('2. Antwort');
    expect(host.querySelector('.step-count')?.textContent).toContain('Schritt 2 von 5');
  });

  it('keeps the local image editor URL-only without upload controls', async () => {
    await click('Bearbeiten');
    await click('Bild');
    expect(host.querySelector('input[type="file"]')).toBeNull();
    expect(host.querySelector('[name="quelle"]')).not.toBeNull();
    expect(host.textContent).not.toContain('Ansicht zuerst speichern');
  });

  it.each(['Bild', 'Video', 'Weiterführender Link'])(
    'opens and closes %s without creating a medium or dirty state',
    async (kind) => {
      await click('Bearbeiten');
      const before = fixture.componentInstance['draft']();
      const problems = fixture.componentInstance['maengel']();
      await click(kind);
      expect(host.querySelector('[data-media-form]')).not.toBeNull();
      expect(fixture.componentInstance['draft']()).toBe(before);
      expect(fixture.componentInstance['changed']()).toBe(false);
      expect(fixture.componentInstance['pendingMediaChanges']()).toBe(false);
      expect(fixture.componentInstance['maengel']()).toEqual(problems);
      await click('Schließen');
      expect(host.querySelector('[data-media-form]')).toBeNull();
      expect(host.querySelector('[data-added-media]')).toBeNull();
      expect(fixture.componentInstance['draft']()).toBe(before);
      expect(fixture.componentInstance.canLeave()).toBe(true);
    }
  );

  it('adds only on confirmation and preserves the existing medium when staged editing or replacement is closed', async () => {
    await click('Bearbeiten');
    await click('Bild');
    await click('Hinzufügen');
    expect(fixture.componentInstance['draft']()?.media).toBeUndefined();
    await enter('quelle', '/confirmed.png');
    await enter('bildunterschrift', 'Bestätigt');
    await enter('textalternative', 'Beschreibung');
    expect(fixture.componentInstance['draft']()?.media).toBeUndefined();
    await click('Hinzufügen');
    const confirmed = fixture.componentInstance['draft']()?.media;
    expect(confirmed?.source).toBe('/confirmed.png');
    expect(host.querySelector('[data-media-form]')).toBeNull();
    expect(host.querySelectorAll('[data-added-media]')).toHaveLength(1);
    expect(host.querySelector('[data-added-media] button')?.getAttribute('aria-label')).toBe(
      'Medium entfernen'
    );
    fixture.componentInstance['editMedia']();
    await render();
    await enter('quelle', '/unconfirmed.png');
    await click('Schließen');
    expect(fixture.componentInstance['draft']()?.media).toBe(confirmed);
    expect(
      Array.from(host.querySelectorAll('button')).some(
        (b) => b.textContent?.trim() === 'Weiterführender Link'
      )
    ).toBe(false);
    expect(host.textContent).not.toContain('Eine neue Auswahl ersetzt');
    fixture.componentInstance['addMedia']('external');
    expect(fixture.componentInstance['mediaEditor']()).toBeNull();
    expect(fixture.componentInstance['draft']()?.media).toBe(confirmed);
    fixture.componentInstance['editMedia']();
    await render();
    await enter('bildunterschrift', 'Überarbeitet');
    await click('Änderungen übernehmen');
    expect(fixture.componentInstance['draft']()?.media?.caption).toBe('Überarbeitet');
    expect(host.querySelectorAll('[data-added-media]')).toHaveLength(1);
    await click('Medium entfernen');
    expect(fixture.componentInstance['draft']()?.media).toBeUndefined();
    expect(host.querySelector('[data-added-media]')).toBeNull();
  });

  it.each(['Bild', 'Video', 'Weiterführender Link'])(
    'prüft %s im offenen Formular vor jeder Draftänderung und gibt Hinzufügen erst nach Entfernen frei',
    async (kind) => {
      await click('Bearbeiten');
      await click(kind);
      document.body.append(host);
      const before = fixture.componentInstance['draft']();
      await enter('quelle', 'javascript:alert(1)');
      await click('Hinzufügen');
      expect(fixture.componentInstance['draft']()).toBe(before);
      expect(host.querySelector('[name="quelle"]')?.getAttribute('aria-invalid')).toBe('true');
      expect(document.activeElement).toBe(host.querySelector('[name="quelle"]'));
      expect(host.querySelector('#textalternative-error')).not.toBeNull();
      expect(host.querySelector('#bildunterschrift-error')).not.toBeNull();
      await enter('quelle', '/valid-media');
      await enter('bildunterschrift', 'Beschriftung');
      await enter('textalternative', 'Beschreibung');
      if (kind === 'Video') {
        await click('Hinzufügen');
        expect(fixture.componentInstance['draft']()).toBe(before);
        expect(document.activeElement).toBe(host.querySelector('[name="untertitel"]'));
        await enter('untertitel', 'javascript:invalid');
        await click('Hinzufügen');
        expect(host.querySelector('#untertitel-error')?.textContent).toContain('ungültig');
        await enter('untertitel', '/captions.vtt');
      }
      await click('Hinzufügen');
      const added = fixture.componentInstance['draft']()?.media;
      expect(added?.source).toBe('/valid-media');
      expect(host.querySelector('[data-media-form]')).toBeNull();
      expect(
        Array.from(host.querySelectorAll('button')).some((b) => b.textContent?.trim() === kind)
      ).toBe(false);
      fixture.componentInstance['editMedia']();
      await render();
      await enter('textalternative', '');
      await click('Änderungen übernehmen');
      expect(fixture.componentInstance['draft']()?.media).toBe(added);
      expect(host.querySelector('#textalternative-error')).not.toBeNull();
      await click('Schließen');
      expect(fixture.componentInstance['draft']()?.media).toBe(added);
      await click('Medium entfernen');
      expect(button(kind)).not.toBeNull();
    }
  );

  it('guards unconfirmed media text during save and leaving while allowing explicit discard', async () => {
    await click('Bearbeiten');
    await click('Weiterführender Link');
    await enter('quelle', 'https://example.org/report');
    await click('Entwurf speichern');
    expect(save).not.toHaveBeenCalled();
    expect(fixture.componentInstance['draft']()?.media).toBeUndefined();
    const decision = fixture.componentInstance.canLeave();
    await render();
    expect(host.querySelector('app-unsaved-changes-dialog')).not.toBeNull();
    await click('Verwerfen');
    await expect(decision).resolves.toBe(true);
    expect(fixture.componentInstance['mediaEditor']()).toBeNull();
  });

  it('exposes the live source PDF directly in step five with its unchanged authorization', async () => {
    await click('Bearbeiten');
    const live = fixture.debugElement.query(By.directive(PreviewStub))
      .componentInstance as PreviewStub;
    const source = document.createElement('article');
    source.textContent = 'Ungespeicherter aktueller Stand';
    const state = () => fixture.componentInstance['draft']();
    const context = {
      source,
      state,
      notes: ['Livequelle'],
      authorize: fixture.componentInstance['authorizeDraftExport'],
    };
    live.pdfExportContext = () => context;
    fixture.componentInstance['guidedStep'].set(4);
    await render();
    const pdf = host.querySelector('app-pdf-export[data-draft-pdf]');
    expect(pdf).not.toBeNull();
    expect(pdf?.textContent).toContain('PDF herunterladen');
    expect(host.querySelector('dialog')).toBeNull();
    expect(fixture.componentInstance['draftPdf']()).toBe(context);
    expect(live.authorizeExport()).toBe(context.authorize);
  });

  it('öffnet die große Entwurfsvorschau ohne zusätzlichen PDF-Export', async () => {
    await click('Bearbeiten');
    await click('Medien und Hinweise');
    expect(host.querySelector('#inspector-media .export-help')).toBeNull();
    fixture.componentInstance['guidedStep'].set(4);
    await render();
    await click('Große Vorschau öffnen');
    const previews = fixture.debugElement.queryAll(By.directive(PreviewStub));
    const large = previews.at(-1)!.componentInstance as PreviewStub;
    expect(large.previewExport()).toBe(false);
    expect(large.authorizeExport()).toBe(fixture.componentInstance['authorizeDraftExport']);
  });

  it('führt bei der Frage ein und erhält Seitenraster und Inspektor als ergänzende Werkzeuge', async () => {
    await click('Bearbeiten');
    expect(host.querySelectorAll('.block-card')).toHaveLength(6);
    expect(host.querySelector('.view-list')).toBeNull();
    expect(host.querySelector('.layout-workspace')?.textContent).not.toContain('Ansicht wechseln');
    expect(host.querySelectorAll('[role="tab"]')).toHaveLength(3);
    expect(host.querySelectorAll('.steps li')).toHaveLength(5);
    expect(host.querySelector('.step-count')?.textContent).toContain('Schritt 1 von 5');
    expect(host.querySelector('.layout-workspace')?.hasAttribute('hidden')).toBe(true);
    expect(host.querySelector('.inspector .layout-workspace')).not.toBeNull();
    expect(host.querySelector('.workbench > .live-preview app-topic-view')).not.toBeNull();
    expect(host.querySelectorAll('app-topic-view')).toHaveLength(1);
    expect(host.querySelector('#tab-content')?.getAttribute('aria-selected')).toBe('true');
    expect(save).not.toHaveBeenCalled();
  });

  it('ordnet die Antwort von der Datenauswahl zur Aussage und trennt Wertebewertung klar', async () => {
    await click('Bearbeiten');
    await click('2. Antwort');
    const panel = host.querySelector('#inspector-data')!;
    const fields = [...panel.querySelectorAll<HTMLInputElement>('input, select, textarea')];
    expect(fields.map((field) => field.name || field.id)).toEqual([
      'leit',
      'raumebene',
      'jahr',
      'zeitreihenquelle',
      'kernaussage',
      'unten',
      'oben',
    ]);
    expect(panel.querySelector<HTMLInputElement>('#leit')?.placeholder).toBe(
      'Weiteren Indikator suchen oder auswählen'
    );
    await click('Einordnung hinzufügen');
    for (const name of ['unten', 'oben', 'guenstig']) {
      const field = panel.querySelector(`[name="${name}"]`)!;
      expect(field).not.toBeNull();
      expect(field.closest('.side-by-side, .subblock')).toBeNull();
    }
    expect(
      Array.from(panel.querySelectorAll('summary'))
        .map((item) => item.textContent)
        .join(' ')
    ).not.toContain('Standorte und Einordnung');
    expect(
      panel.querySelector('[aria-labelledby="value-assessment-heading"] h3')?.textContent
    ).toBe('Werte einordnen');
    expect(panel.querySelector('[name="bu"]')?.closest('label')?.textContent).toContain(
      'Niedrige Werte'
    );
    expect(panel.querySelector('[name="bm"]')?.closest('label')?.textContent).toContain(
      'Mittlere Werte'
    );
    expect(panel.querySelector('[name="bo"]')?.closest('label')?.textContent).toContain(
      'Hohe Werte'
    );
  });

  it('offers API locations separately and preserves their selection in the draft', async () => {
    await click('Bearbeiten');
    await click('2. Antwort');
    expect(host.querySelector('[aria-labelledby="location-selection-heading"]')).toBeNull();
    fixture.componentInstance['georesources'].set([
      { id: 'schools', name: 'Schulen', description: 'Vorhandene Schulstandorte', places: [] },
    ]);
    await render();
    const section = host.querySelector<HTMLElement>(
      '[aria-labelledby="location-selection-heading"]'
    )!;
    expect(section.querySelector('h3')?.textContent).toBe('Standorte auf der Karte');
    expect(section.closest('details')).toBeNull();
    const checkbox = section.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event('change', { bubbles: true }));
    await render();
    expect(fixture.componentInstance['draft']()?.georesources).toEqual(['Schulen']);
    expect(section.textContent).toContain('Vorhandene Schulstandorte');
    checkbox.checked = false;
    checkbox.dispatchEvent(new Event('change', { bubbles: true }));
    await render();
    expect(fixture.componentInstance['draft']()?.georesources).toBeUndefined();
  });

  it('prüft Pflichtangaben beim Weitergehen, markiert die Felder und lässt Zurück immer zu', async () => {
    await click('Neue Themenansicht');
    await click('Weiter zu Antwort');
    expect(host.querySelector('.step-count')?.textContent).toContain('Schritt 1 von 5');
    for (const name of ['themenfeldAuswahl', 'frage', 'anriss']) {
      const field = host.querySelector(`[name="${name}"]`)!;
      expect(field.getAttribute('aria-invalid')).toBe('true');
      expect(host.querySelector(`#${name}-error`)?.textContent).toBeTruthy();
    }
    expect(document.activeElement).toBe(host.querySelector('[name="themenfeldAuswahl"]'));
    expect(host.querySelector('.field-error')).toBeNull();
    await enter('frage', 'Welche Unterstützung brauchen ältere Menschen?');
    expect(host.querySelector('#frage-error')).toBeNull();
    await enter('anriss', 'Kurz erklärt');
    const theme = host.querySelector<HTMLSelectElement>('[name="themenfeldAuswahl"]')!;
    theme.value = 'Bildung';
    theme.dispatchEvent(new Event('change', { bubbles: true }));
    await render();
    await click('Weiter zu Antwort');
    expect(host.querySelector('.step-count')?.textContent).toContain('Schritt 2 von 5');
    expect(host.querySelector('#inspector-data')?.hasAttribute('hidden')).toBe(false);
    expect(host.querySelector('[name="kernaussage"]')?.getAttribute('aria-invalid')).toBeNull();
    expect(host.querySelector('#statement-token-status')).toBeNull();
    await click('Weiter zu Erläuterung der Ergebnisse');
    expect(host.querySelector('.step-count')?.textContent).toContain('Schritt 2 von 5');
    expect(host.querySelector('#leit-error')?.textContent).toBeTruthy();
    await click('Zurück');
    expect(host.querySelector('.step-count')?.textContent).toContain('Schritt 1 von 5');
    expect(host.querySelector<HTMLInputElement>('[name="frage"]')?.value).toBe(
      'Welche Unterstützung brauchen ältere Menschen?'
    );
    expect(save).not.toHaveBeenCalled();
  });

  it('führt vor und zurück durch fünf Schritte ohne Eingabe- oder Layoutverlust', async () => {
    await click('Bearbeiten');
    await enter('frage', 'Welche Unterstützung brauchen ältere Menschen?');
    await click('Weiter zu Antwort');
    expect(host.querySelector('#inspector-data')?.hasAttribute('hidden')).toBe(false);
    expect(host.querySelector('#inspector-content')?.hasAttribute('hidden')).toBe(true);
    expect(host.querySelector('[name="kernaussage"]')?.closest('fieldset')?.id).toBe(
      'inspector-data'
    );
    await click('Weiter zu Erläuterung der Ergebnisse');
    expect(host.querySelector('.inspector h2')?.textContent).toBe('Erläuterung der Ergebnisse');
    expect(host.querySelector('.inspector h2 + p')?.textContent).toContain(
      'Erläutern Sie die Ergebnisse'
    );
    expect(host.querySelector('.layout-workspace')?.hasAttribute('hidden')).toBe(true);
    expect(host.querySelector('[name="deutung"]')?.closest('fieldset')?.id).toBe('inspector-media');
    await click('Weiter zu Seitenaufbau');
    expect(host.querySelector('.step-count')?.textContent).toContain('Schritt 4 von 5');
    expect(host.querySelector('.layout-workspace')?.hasAttribute('hidden')).toBe(false);
    expect(host.querySelector('.validation-summary')).toBeNull();
    expect(host.querySelector('#inspector-review')?.hasAttribute('hidden')).toBe(true);
    await click('Weiter zu Prüfen und veröffentlichen');
    expect(host.querySelector('.step-count')?.textContent).toContain('Schritt 5 von 5');
    expect(host.querySelector('.validation-summary')).toBeNull();
    expect(host.querySelector('.validation-summary')).toBeNull();
    expect(host.querySelector('.layout-workspace')?.hasAttribute('hidden')).toBe(true);
    expect(button('Veröffentlichen')).toBeTruthy();
    expect(host.querySelector('#inspector-review')?.hasAttribute('hidden')).toBe(false);
    await click('Zurück');
    expect(host.querySelector('.step-count')?.textContent).toContain('Schritt 4 von 5');
    expect(host.querySelector('.layout-workspace')?.hasAttribute('hidden')).toBe(false);
    await click('1. Frage');
    expect(host.querySelector<HTMLInputElement>('[name="frage"]')?.value).toBe(
      'Welche Unterstützung brauchen ältere Menschen?'
    );
    expect(host.querySelectorAll('.block-card')).toHaveLength(6);
    expect(save).not.toHaveBeenCalled();
  });

  it('hält eine echte Liveinstanz neben dem Editor über alle Schritte und aktualisiert Eingaben', async () => {
    await click('Bearbeiten');
    const preview = host.querySelector('.workbench > .live-preview app-topic-view')!;
    await enter('anriss', 'Direkt sichtbare Beschreibung');
    expect(preview.textContent).toContain('Direkt sichtbare Beschreibung');
    await enter('frage', 'Direkt sichtbare Frage');
    expect(preview.textContent).toContain('Direkt sichtbare Frage');
    for (const title of [
      '2. Antwort',
      '3. Erläuterung der Ergebnisse',
      '4. Seitenaufbau',
      '5. Prüfen und veröffentlichen',
    ]) {
      await click(title);
      expect(host.querySelectorAll('app-topic-view')).toHaveLength(1);
      expect(host.querySelector('.live-preview app-topic-view')).toBe(preview);
      expect(preview.closest('[hidden], details')).toBeNull();
    }
    await click('1. Frage');
    expect(host.querySelector('.live-preview app-topic-view')).toBe(preview);
    expect(preview.textContent).toContain('Direkt sichtbare Beschreibung');
    expect(preview.textContent).toContain('Direkt sichtbare Frage');
    expect(save).not.toHaveBeenCalled();
  });

  it('lässt den optionalen Aufbau aus und führt Blockinhalte zum passenden Schritt', async () => {
    await click('Bearbeiten');
    await click('5. Prüfen und veröffentlichen');
    expect(host.querySelector('.validation-summary')).toBeNull();
    expect(host.querySelector('.layout-workspace')?.hasAttribute('hidden')).toBe(true);
    await click('4. Seitenaufbau');
    host.querySelector<HTMLButtonElement>('[data-layout-block="map"] [data-select-block]')!.click();
    await render();
    expect(host.querySelector('.step-count')?.textContent).toContain('Schritt 2 von 5');
    expect(host.querySelector('#inspector-data')?.hasAttribute('hidden')).toBe(false);
    expect(document.activeElement).toBe(host.querySelector('.inspector h2'));
    await click('4. Seitenaufbau');
    host
      .querySelector<HTMLButtonElement>('[data-layout-block="interpretation"] [data-select-block]')!
      .click();
    await render();
    expect(host.querySelector('.step-count')?.textContent).toContain('Schritt 3 von 5');
    await click('4. Seitenaufbau');
    await click('Frage und Kernaussage bearbeiten');
    expect(host.querySelector('.step-count')?.textContent).toContain('Schritt 1 von 5');
    expect(document.activeElement).toBe(host.querySelector('.inspector h2'));
    expect(save).not.toHaveBeenCalled();
  });

  it('bearbeitet Herausgeber und Mail beim Prüfen und fokussiert fehlenden Herausgeber dort', async () => {
    await click('Bearbeiten');
    for (const name of ['verantwortlich', 'mail']) {
      expect(host.querySelector(`[name="${name}"]`)?.closest('fieldset')?.id).toBe(
        'inspector-review'
      );
    }
    expect(host.querySelector('#inspector-review')?.hasAttribute('hidden')).toBe(true);
    await click('5. Prüfen und veröffentlichen');
    expect(host.querySelector('#inspector-review')?.hasAttribute('hidden')).toBe(false);
    await enter('verantwortlich', '');
    await click('Zurück');
    expect(host.querySelector('.step-count')?.textContent).toContain('Schritt 4 von 5');
    expect(host.querySelector('.layout-workspace')?.hasAttribute('hidden')).toBe(false);
    await click('Weiter zu Prüfen und veröffentlichen');
    await click('Veröffentlichen');
    expect(host.querySelector('.step-count')?.textContent).toContain('Schritt 5 von 5');
    expect(document.activeElement).toBe(host.querySelector('[name="verantwortlich"]'));
    await click('Veröffentlichen');
    expect(save).not.toHaveBeenCalled();
    expect(host.querySelector('.step-count')?.textContent).toContain('Schritt 5 von 5');
    expect(document.activeElement).toBe(host.querySelector('[name="verantwortlich"]'));
    expect(host.querySelector('#verantwortlich-error')?.textContent).toBeTruthy();
    await enter('verantwortlich', 'Fachstelle');
    await enter('mail', 'fachstelle@beispiel.de');
    await click('Entwurf speichern');
    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({
        owner: 'Fachstelle',
        ownerMail: 'fachstelle@beispiel.de',
        lastReviewed: VIEW.lastReviewed,
      })
    );
  });

  it('shows invalid email on blur without activating validation for unrelated fields', async () => {
    await click('Bearbeiten');
    fixture.componentInstance['guidedStep'].set(4);
    await render();
    await enter('verantwortlich', '');
    await enter('mail', 'ungültig');
    const mail = host.querySelector<HTMLInputElement>('[name="mail"]')!;
    mail.dispatchEvent(new Event('blur'));
    await render();
    expect(mail.getAttribute('aria-invalid')).toBe('true');
    expect(mail.getAttribute('aria-describedby')).toBe('mail-error');
    expect(host.querySelector('#mail-error')?.textContent).toContain('gültige E-Mail-Adresse');
    expect(host.querySelector('#verantwortlich-error')).toBeNull();
    expect(fixture.componentInstance['validationVisible']()).toBe(false);
    await enter('mail', 'fachstelle@organisation.de');
    expect(host.querySelector('#mail-error')).toBeNull();
  });

  it('validates contact email accessibly while permitting invalid draft storage', async () => {
    await click('Bearbeiten');
    await click('5. Prüfen und veröffentlichen');
    await enter('mail', 'keine-mailadresse');
    await click('Veröffentlichen');
    const mail = host.querySelector<HTMLInputElement>('[name="mail"]')!;
    expect(mail.type).toBe('email');
    expect(mail.getAttribute('aria-invalid')).toBe('true');
    expect(mail.getAttribute('aria-describedby')).toBe('mail-error');
    expect(host.querySelector('#mail-error')?.textContent).toContain('gültige E-Mail-Adresse');
    expect(document.activeElement).toBe(mail);
    expect(save).not.toHaveBeenCalled();
    await click('Entwurf speichern');
    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({ ownerMail: 'keine-mailadresse', published: false })
    );
    await click('Bearbeiten');
    await click('5. Prüfen und veröffentlichen');
    await enter('mail', '');
    expect(host.querySelector('#mail-error')).toBeNull();
  });

  it.each(['19.10.2026', '2026-10-19', '31.02.2026', 'historisch unbekannt'])(
    'retains the old review date %p while opening and saving',
    async (lastReviewed) => {
      views = [{ ...VIEW, lastReviewed }];
      await recreate();
      await click('Bearbeiten');
      await click('5. Prüfen und veröffentlichen');
      expect(host.querySelector('[data-review-date]')?.textContent).toContain(
        lastReviewed === '2026-10-19' ? '19.10.2026' : lastReviewed
      );
      expect(host.querySelector('[name="geprueft"], app-review-date')).toBeNull();
      await click('Entwurf speichern');
      expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ lastReviewed }));
    }
  );

  it('keeps a new view unreviewed until publication and removes the duplicate lower review list', async () => {
    await click('Neue Themenansicht');
    expect(fixture.componentInstance['draft']()?.lastReviewed).toBe('');
    fixture.componentInstance['guidedStep'].set(4);
    await render();
    expect(host.querySelector('.validation-summary')).toBeNull();
    expect(host.querySelector('#inspector-review h3')).toBeNull();
    expect(host.querySelectorAll('[data-review-results]')).toHaveLength(1);
    expect(host.querySelectorAll('.field-error')).toHaveLength(
      fixture.componentInstance['maengel']().length
    );
    expect(button('Entwurf speichern').closest('.step-actions')).not.toBeNull();
    expect(button('Veröffentlichen').closest('.step-actions')).not.toBeNull();
    const split = host.querySelector('.review-save-actions')!;
    expect(split.getAttribute('role')).toBe('group');
    expect(split.querySelectorAll('button')).toHaveLength(2);
    expect(split.querySelector('[role="radio"]')).toBeNull();
    expect(split.querySelectorAll('button.haupt')).toHaveLength(1);

    expect(host.querySelector('.editing-header')?.textContent).not.toContain('Entwurf speichern');

    expect(host.textContent).not.toContain(
      'Entwürfe und Veröffentlichungen werden zentral gespeichert.'
    );
  });

  it('springt aus der Veröffentlichungsprüfung zum fehlenden Herausgeber auf Schritt 5', async () => {
    await click('Bearbeiten');
    await click('5. Prüfen und veröffentlichen');
    await enter('verantwortlich', '');
    await click('Zurück');
    await click('5. Prüfen und veröffentlichen');
    expect(host.querySelector('.step-count')?.textContent).toContain('Schritt 5 von 5');
    await click('Es ist keine verantwortliche Stelle genannt.');
    expect(host.querySelector('.step-count')?.textContent).toContain('Schritt 5 von 5');
    expect(host.querySelector('#inspector-review')?.hasAttribute('hidden')).toBe(false);
    expect(host.querySelector('.layout-workspace')?.hasAttribute('hidden')).toBe(true);
    expect(document.activeElement).toBe(host.querySelector('[name="verantwortlich"]'));
    expect(save).not.toHaveBeenCalled();
  });

  it('öffnet neue Ansichten mit allen bestehenden Inhaltsfeldern', async () => {
    await click('Neue Themenansicht');
    expect(host.querySelector('#tab-content')?.getAttribute('aria-selected')).toBe('true');
    for (const name of [
      'frage',
      'anriss',
      'verantwortlich',
      'mail',
      'kernaussage',
      'deutung',
      'hinweis',
    ])
      expect(host.querySelector(`[name="${name}"]`)).not.toBeNull();
    await enter('frage', 'Welche Gebiete brauchen Unterstützung?');
    await click('Daten');
    await click('Medien und Hinweise');
    await click('Inhalt');
    expect(host.querySelector<HTMLInputElement>('[name="frage"]')!.value).toContain(
      'Unterstützung'
    );
  });

  it('ändert Reihenfolge und Breite persistent und erhält Bewegungsfokus', async () => {
    await click('Bearbeiten');
    const down = host.querySelector<HTMLButtonElement>('[aria-label="Karte nach unten"]')!;
    down.focus();
    down.click();
    await render();
    expect(document.activeElement).toBe(down);
    expect(host.querySelector('[data-layout-block]')?.getAttribute('data-layout-block')).toBe(
      'glance'
    );
    expect(host.querySelector('.block-status')?.textContent).toContain('Position 2 von 6');
    const width = host.querySelector<HTMLInputElement>(
      '[data-layout-block="map"] [data-width="12"]'
    )!;
    width.click();
    await render();
    expect(
      host
        .querySelector<HTMLElement>('[data-layout-block="map"]')!
        .style.getPropertyValue('--block-span')
    ).toBe('12');
    await click('Entwurf speichern');
    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({
        layout: expect.arrayContaining([expect.objectContaining({ id: 'map', width: 12 })]),
      })
    );
    expect(fixture.componentInstance['draft']()).toBeNull();
    await click('Bearbeiten');
    expect(host.querySelector('[data-layout-block]')?.getAttribute('data-layout-block')).toBe(
      'glance'
    );
    expect(
      host
        .querySelector<HTMLElement>('[data-layout-block="map"]')!
        .style.getPropertyValue('--block-span')
    ).toBe('12');
  });

  it('passt die Partnerkarte an und macht beide Breiten mit einem Schritt rückgängig', async () => {
    await click('Bearbeiten');
    const before = [...host.querySelectorAll<HTMLElement>('[data-layout-block]')].map((el) =>
      el.style.getPropertyValue('--block-span')
    );
    host.querySelector<HTMLInputElement>('[data-layout-block="map"] [data-width="3"]')!.click();
    await render();
    expect(
      host
        .querySelector<HTMLElement>('[data-layout-block="map"]')!
        .style.getPropertyValue('--block-span')
    ).toBe('3');
    expect(
      host
        .querySelector<HTMLElement>('[data-layout-block="glance"]')!
        .style.getPropertyValue('--block-span')
    ).toBe('9');
    fixture.componentInstance['undoBlockChange']();
    await render();
    expect(
      [...host.querySelectorAll<HTMLElement>('[data-layout-block]')].map((el) =>
        el.style.getPropertyValue('--block-span')
      )
    ).toEqual(before);
    expect(host.querySelector('[data-undo-layout]')).toBeNull();
  });

  it('übernimmt Diagrammdaten nur für den aktuellen Entwurf und verwirft sie bei Rechteverlust', async () => {
    await click('Bearbeiten');
    const draft = fixture.componentInstance['draft']()!;
    const snapshot = {
      view: draft,
      comparison: AREA_DATA,
      year: 2025,
      status: '',
      trend: { label: 'Quelle', message: 'Keine Zahlen' },
    };
    fixture.componentInstance['liveChartData'].set(snapshot);
    expect(fixture.componentInstance['previewCharts']()).toBe(snapshot);
    fixture.componentInstance['liveChartData'].set({
      ...snapshot,
      view: { ...draft, id: 'alter-entwurf' },
    });
    expect(fixture.componentInstance['previewCharts']()).toBeNull();
    fixture.componentInstance['liveChartData'].set(snapshot);
    fixture.componentInstance['centralIssue'].set('conflict');
    expect(fixture.componentInstance['previewCharts']()).toBeNull();
  });

  it('fragt mit Blockname nach und bricht ohne Layout- oder Inhaltsänderung mit Fokusrückkehr ab', async () => {
    await click('Bearbeiten');
    await click('4. Seitenaufbau');
    document.body.append(host);
    const draft = fixture.componentInstance['draft']();
    const remove = host.querySelector<HTMLButtonElement>('[aria-label="Karte entfernen"]')!;
    remove.focus();
    remove.click();
    await render();
    expect(host.querySelector('dialog h2')?.textContent).toContain('Karte entfernen?');
    expect(document.activeElement).toBe(host.querySelector('[data-cancel-removal]'));
    expect(fixture.componentInstance['draft']()).toBe(draft);
    await click('Abbrechen');
    expect(host.querySelector('dialog')).toBeNull();
    expect(fixture.componentInstance['draft']()).toBe(draft);
    expect(fixture.componentInstance['canUndoLayout']()).toBe(false);
    expect(document.activeElement).toBe(remove);
    remove.click();
    await render();
    host.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true }));
    await render();
    expect(fixture.componentInstance['draft']()).toBe(draft);
    expect(host.querySelector('dialog')).toBeNull();
    host.remove();
  });

  it('entfernt, ergänzt und restauriert genau einen Block ohne Inhaltsverlust', async () => {
    views = [
      {
        ...VIEW,
        interpretation: 'Erhaltene Einordnung',
        caveat: 'Hinweis bleibt',
        layout: [
          { id: 'media', width: 3, visible: true },
          { id: 'interpretation', width: 9, visible: true },
          { id: 'map', width: 12, visible: true },
        ],
      },
    ];
    await recreate();
    await click('Bearbeiten');
    await click('4. Seitenaufbau');
    document.body.append(host);
    const originalLayout = fixture.componentInstance['blockLayout']();
    host.querySelector<HTMLButtonElement>('[aria-label="Was bedeutet das? entfernen"]')!.click();
    await render();
    host.querySelector<HTMLButtonElement>('dialog .gefahr')!.click();
    await render();
    expect(host.querySelectorAll('.block-card')).toHaveLength(5);
    expect(host.querySelector('[data-layout-block="interpretation"]')).toBeNull();
    fixture.componentInstance['undoBlockChange']();
    await render();
    expect(fixture.componentInstance['blockLayout']()).toEqual(originalLayout);
    expect(document.activeElement).toBe(
      host.querySelector('[data-layout-block="interpretation"] [data-select-block]')
    );
    expect(host.querySelectorAll('.block-card')).toHaveLength(6);
    host.querySelector<HTMLButtonElement>('[aria-label="Was bedeutet das? entfernen"]')!.click();
    await render();
    host.querySelector<HTMLButtonElement>('dialog .gefahr')!.click();
    await render();
    await click('+ Was bedeutet das?');
    expect(fixture.componentInstance['blockLayout']()).toEqual(originalLayout);
    expect(fixture.componentInstance['draft']()?.caveat).toBe('Hinweis bleibt');
    expect(host.querySelectorAll('.block-card')).toHaveLength(6);
    expect(host.querySelector('.block-card.selected')?.textContent).toContain(
      'Erhaltene Einordnung'
    );
    expect(host.querySelector('.layout-workspace')?.hasAttribute('hidden')).toBe(false);
    host.remove();
    await click('Entwurf speichern');
    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({ interpretation: 'Erhaltene Einordnung' })
    );
  });

  it('zeigt gespeicherte Drittel als Viertel im Canvas und beiden Vorschauen, speichert sie erst ausdrücklich und erhält Undo sowie unbekannte Daten', async () => {
    const future = { id: 'future-chart', visible: true, width: 7, payload: 'behalten' };
    views = [
      {
        ...VIEW,
        layout: [
          { id: 'interpretation', visible: true, width: 8, custom: 'bleibt' },
          { id: 'media', visible: true, width: 4 },
          future,
        ],
      } as unknown as ViewModel,
    ];
    await recreate();
    await click('Bearbeiten');
    const draft = fixture.componentInstance['draft']();
    expect(draft?.layout?.[0].width).toBe(8);
    expect(fixture.componentInstance['changed']()).toBe(false);
    expect(save).not.toHaveBeenCalled();
    expect(
      host
        .querySelector('[data-layout-block="interpretation"] input:checked')
        ?.getAttribute('data-width')
    ).toBe('9');
    expect(
      host.querySelector('[data-layout-block="media"] input:checked')?.getAttribute('data-width')
    ).toBe('3');
    await click('5. Prüfen und veröffentlichen');
    await click('Große Vorschau öffnen');
    const previews = fixture.debugElement.queryAll(By.directive(PreviewStub));
    expect(previews).toHaveLength(2);
    for (const preview of previews) {
      expect((preview.componentInstance as PreviewStub).blockLayout()?.[0].width).toBe(9);
      expect((preview.componentInstance as PreviewStub).blockLayout()?.[1].width).toBe(3);
    }
    fixture.componentInstance['largePreviewOpen'].set(false);
    await render();
    fixture.componentInstance['setBlockWidth']('media', 6);
    expect(fixture.componentInstance['draft']()?.layout?.[0].width).toBe(6);
    fixture.componentInstance['undoBlockChange']();
    expect(fixture.componentInstance['draft']()?.layout).toEqual(draft?.layout);
    expect(fixture.componentInstance['blockLayout']()[0].width).toBe(9);
    await click('Entwurf speichern');
    expect(save.mock.calls[0][0].layout).toContainEqual(future);
    expect(save.mock.calls[0][0].layout).toContainEqual(
      expect.objectContaining({ id: 'interpretation', width: 9, custom: 'bleibt' })
    );
    expect(save.mock.calls[0][0].layout).toContainEqual(
      expect.objectContaining({ id: 'media', width: 3 })
    );
  });

  it('übernimmt gespeicherte Sichtbarkeit und Legacy-Standardbreiten beim Wiederöffnen', async () => {
    views = [
      {
        ...VIEW,
        layout: [
          { id: 'media', visible: false, width: 12 },
          { id: 'map', visible: true, width: 6 },
        ],
      },
    ];
    await recreate();
    await click('Bearbeiten');
    expect(host.querySelector('[data-layout-block="media"]')).toBeNull();
    expect(
      host
        .querySelector<HTMLElement>('[data-layout-block="map"]')!
        .style.getPropertyValue('--block-span')
    ).toBe('6');
    expect(
      host
        .querySelector<HTMLElement>('[data-layout-block="comparison"]')!
        .style.getPropertyValue('--block-span')
    ).toBe('12');
    await click('Entwurf speichern');
    expect(save.mock.calls[0][0].layout).toEqual(views[0].layout);
  });

  it('bewahrt unbekannte Ansichts- und Layoutdaten beim lokalen Bearbeiten', async () => {
    const future = { id: 'future-chart', visible: true, width: 7, payload: { keep: true } };
    views = [
      {
        ...VIEW,
        future: { keep: true },
        layout: [future, { id: 'map', visible: true, width: 8, futureOption: 'keep' }],
      } as unknown as ViewModel,
    ];
    await recreate();
    await click('Bearbeiten');
    host.querySelector<HTMLButtonElement>('[aria-label="Karte nach unten"]')!.click();
    await render();
    await click('Entwurf speichern');
    expect(save.mock.calls[0][0].future).toEqual({ keep: true });
    expect(save.mock.calls[0][0].layout).toContainEqual(future);
    expect(save.mock.calls[0][0].layout).toContainEqual(
      expect.objectContaining({ id: 'map', futureOption: 'keep' })
    );
  });

  it('erhält Ansichten- und Indikatorkennung bei umbenanntem Katalogeintrag und geänderter Frage', async () => {
    views = [{ ...VIEW, leadIndicator: 'Alter Name', leadIndicatorId: 'anteil' }];
    await recreate();
    await click('Bearbeiten');
    await click('Inhalt');
    await enter('frage', 'Umbenannte Themenansicht?');
    await click('Entwurf speichern');
    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({
        id: VIEW.id,
        schemaVersion: 1,
        question: 'Umbenannte Themenansicht?',
        leadIndicator: 'Anteil',
        leadIndicatorId: 'anteil',
      })
    );
  });

  it('führt Veröffentlichungsmängel zum richtigen Tab und fokussiert das Feld', async () => {
    await click('Neue Themenansicht');
    const theme = host.querySelector<HTMLSelectElement>('[name="themenfeldAuswahl"]')!;
    theme.value = 'Bildung';
    theme.dispatchEvent(new Event('change', { bubbles: true }));
    await render();
    await click('Daten');
    await publish();
    expect(save).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(host.querySelector('[name="frage"]'));
    expect(host.querySelector('#tab-content')?.getAttribute('aria-selected')).toBe('true');
    await enter('frage', 'Aktuelle Frage?');
    await click('Es ist keine Raumebene gewählt. Die Zahlen hängen daran.');
    expect(document.activeElement).toBe(host.querySelector('#leit'));
    expect(host.querySelector<HTMLSelectElement>('[name="raumebene"]')!.disabled).toBe(true);
    expect(host.querySelector('#tab-data')?.getAttribute('aria-selected')).toBe('true');
  });

  it('öffnet ungültige Medien im Medienreiter und lässt die Textalternative fokussieren', async () => {
    views = [{ ...VIEW, media: { source: 'javascript:alert(1)', caption: '', altText: '' } }];
    await recreate();
    await click('Bearbeiten');
    await publish();
    expect(document.activeElement).toBe(host.querySelector('[name="quelle"]'));
    expect(host.querySelector('#tab-media')?.getAttribute('aria-selected')).toBe('true');
    expect(host.querySelector('.image-preview img')).toBeNull();
    await click('Dem Bild fehlt die Textalternative. Ohne sie ist er für Vorlesesoftware leer.');
    expect(document.activeElement).toBe(host.querySelector('[name="textalternative"]'));
  });

  it('navigiert Inspektortabs mit Pfeilen und hält den Fokus auf dem aktiven Reiter', async () => {
    await click('Neue Themenansicht');
    const tab = host.querySelector<HTMLButtonElement>('#tab-content')!;
    tab.focus();
    tab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await render();
    expect(document.activeElement).toBe(host.querySelector('#tab-data'));
    expect(host.querySelector('#tab-data')?.getAttribute('aria-selected')).toBe('true');
    host
      .querySelector('#tab-data')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await render();
    expect(document.activeElement).toBe(host.querySelector('#tab-media'));
  });

  it('schützt ungesicherte Inhalts- und Layoutänderungen beim Verlassen und öffnet andere Ansichten über die Verwaltung', async () => {
    views = [VIEW, { ...VIEW, id: 'second', question: 'Zweite Frage?' }];
    await recreate();
    await click('Bearbeiten');
    host.querySelector<HTMLButtonElement>('[aria-label="Karte nach unten"]')!.click();
    await render();
    await click('Alle Themenansichten');
    expect(host.querySelector('.workbench')).not.toBeNull();
    host.querySelector<HTMLButtonElement>('[aria-label="Dialog schließen"]')!.click();
    await render();
    await click('Alle Themenansichten');
    await click('Verwerfen');
    expect(host.querySelector('.workbench')).toBeNull();
    host
      .querySelectorAll<HTMLTableRowElement>('.existing tbody tr')[1]
      .querySelector<HTMLButtonElement>('button')!
      .click();
    await render();
    expect(host.querySelector('.editing-header h1')?.textContent).toBe('Zweite Frage?');
  });

  it('erhält Eingaben nach Speicherfehlern und erlaubt Wiederholen', async () => {
    await click('Bearbeiten');
    await click('Inhalt');
    await enter('frage', 'Neue ungespeicherte Frage?');
    save.mockRejectedValueOnce(new DOMException('Speicher voll', 'QuotaExceededError'));
    await click('Entwurf speichern');
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Speichern fehlgeschlagen');
    expect(host.querySelector<HTMLInputElement>('[name="frage"]')!.value).toContain(
      'ungespeicherte'
    );
    const leave = fixture.componentInstance.canLeave();
    await render();
    host.querySelector<HTMLButtonElement>('[aria-label="Dialog schließen"]')!.click();
    await expect(leave).resolves.toBe(false);
    await render();
    await click('Speichern erneut versuchen');
    expect(save).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.canLeave()).toBe(true);
  });

  it.each([false, true])(
    'kehrt nach erfolgreichem lokalem Speichern zur Themenverwaltung zurück, Freigabe %s',
    async (release) => {
      await click('Bearbeiten');
      document.body.append(host);
      if (release) await publish();
      else await click('Entwurf speichern');
      expect(fixture.componentInstance['draft']()).toBeNull();
      expect(host.querySelector('.existing')).not.toBeNull();
      expect(document.activeElement).toBe(host.querySelector('.header h1'));
      expect(host.querySelector('.confirmation')?.textContent).toContain(
        release ? 'veröffentlicht' : 'Entwurf gespeichert'
      );
    }
  );

  it('überschreibt neuere Eingaben nicht durch einen laufenden Speicheraufruf', async () => {
    await click('Bearbeiten');
    let finish!: () => void;
    save.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)));
    button('Entwurf speichern').click();
    fixture.detectChanges();
    await click('Inhalt');
    await enter('frage', 'Neuere Eingabe?');
    finish();
    await render();
    expect(host.querySelector<HTMLInputElement>('[name="frage"]')!.value).toBe('Neuere Eingabe?');
    expect(host.querySelector('.confirmation')?.textContent).toContain('Neuere Änderungen');
  });

  it('übernimmt Dezimalgrenzen und die vorhandenen Bewertungsrichtungen', async () => {
    await click('Bearbeiten');
    await click('2. Antwort');
    await click('Einordnung hinzufügen');
    await enter('unten', '12.5');
    await enter('oben', '25.7');
    host.querySelector<HTMLInputElement>('[name="guenstig"][value="low"]')!.click();
    await render();
    await click('Entwurf speichern');
    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({
        thresholds: expect.objectContaining({
          lowerBound: 12.5,
          upperBound: 25.7,
          favourable: 'low',
        }),
      })
    );
  });

  it('shows inactive boundaries without values and preserves saved assessments', async () => {
    await click('Bearbeiten');
    await click('2. Antwort');
    const section = () =>
      host.querySelector<HTMLElement>('[aria-labelledby="value-assessment-heading"]')!;
    expect(section().textContent).toContain('Keine eigene Einordnung');
    for (const name of ['unten', 'oben']) {
      const field = section().querySelector<HTMLInputElement>(`[name="${name}"]`)!;
      expect(field.disabled).toBe(true);
      expect(field.value).toBe('');
    }
    expect(fixture.componentInstance['draft']()?.thresholds).toBeUndefined();
    views = [{ ...VIEW, thresholds: { lowerBound: 12.5, upperBound: 25.7, favourable: 'high' } }];
    await recreate();
    await click('Bearbeiten');
    await click('2. Antwort');
    expect(section().textContent).toContain('Eigene Einordnung aktiv');
    expect(section().textContent).toContain('12,5');
    expect(section().textContent).toContain('25,7');
    expect(section().querySelector<HTMLInputElement>('[name="unten"]')!.value).toBe('12.5');
    expect(section().querySelector<HTMLInputElement>('[name="guenstig"]:checked')!.value).toBe(
      'high'
    );
    await click('Einordnung entfernen');
    expect(section().querySelector<HTMLInputElement>('[name="unten"]')!.disabled).toBe(true);
    expect(section().querySelector<HTMLInputElement>('[name="unten"]')!.value).toBe('');
    expect(fixture.componentInstance['draft']()?.thresholds).toBeUndefined();
  });

  it('explains the existing zero start values without showing a fictitious range', async () => {
    await click('Bearbeiten');
    await click('2. Antwort');
    await click('Einordnung hinzufügen');
    const section = host.querySelector<HTMLElement>(
      '[aria-labelledby="value-assessment-heading"]'
    )!;
    expect(section.textContent).toContain(
      'Die Startwerte 0 und 0 sind keine fachliche Empfehlung.'
    );
    expect(section.querySelector('.assessment-range')).toBeNull();
    expect(section.querySelector<HTMLInputElement>('[name="unten"]')!.value).toBe('0');
    await enter('unten', '12.5');
    await enter('oben', '25.7');
    expect(section.querySelector('.assessment-range')?.textContent).toContain('Niedrig bis 12,5');
    expect(section.querySelector('.assessment-range')?.textContent).toContain('hoch ab 25,7');
    await enter('unten', '12.5001');
    expect(section.querySelector('.assessment-range')?.textContent).toContain(
      'Niedrig bis 12,5001'
    );
  });

  it('cancels an unchanged first step directly through the existing close action', async () => {
    await click('Bearbeiten');
    expect(host.querySelector('.step-actions')?.textContent).toContain('Abbrechen');
    await click('Abbrechen');
    expect(fixture.componentInstance['draft']()).toBeNull();
    expect(host.querySelector('app-unsaved-changes-dialog')).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });

  it.each(['Speichern', 'Verwerfen'])(
    'uses the existing leave dialog on cancellation with %s',
    async (choice) => {
      await click('Bearbeiten');
      await enter('frage', '');
      await click('Abbrechen');
      expect(host.querySelector('app-unsaved-changes-dialog')).not.toBeNull();
      await click(choice);
      expect(fixture.componentInstance['draft']()).toBeNull();
      if (choice === 'Speichern')
        expect(save).toHaveBeenCalledWith(
          expect.objectContaining({ question: '', published: false })
        );
      else expect(save).not.toHaveBeenCalled();
    }
  );

  it('erhält Lebenslagen, Altersgruppen und freie Themenfelder über Tabs und Speichern', async () => {
    views = [
      { ...VIEW, lifeSituations: ['Pflege'], ageCohorts: ['Ab 65'], topicField: 'Eigenes Thema' },
    ];
    await recreate();
    await click('Bearbeiten');
    await click('Inhalt');
    const chosen = (id: string) =>
      [...host.querySelectorAll(`app-tag-search:has(#${id}) .chosen li > span`)].map((item) =>
        item.textContent?.trim()
      );
    expect(chosen('lebenslagen')).toEqual(['Pflege']);
    expect(chosen('alterskohorten')).toEqual(['Ab 65']);
    await click('Daten');
    await click('Inhalt');
    await click('Entwurf speichern');
    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({
        lifeSituations: ['Pflege'],
        ageCohorts: ['Ab 65'],
        topicField: 'Eigenes Thema',
      })
    );
  });

  it('erhält die ausstehende Bildauswahl beim Wechsel der Schritte', async () => {
    await click('Bearbeiten');
    await click('Medien und Hinweise');
    await click('Bild');
    await enter('quelle', '/medium.png');
    await enter('bildunterschrift', 'Fachliche Erläuterung');
    await enter('textalternative', 'Beschreibung');
    await click('Daten');
    await click('Medien und Hinweise');
    expect(host.querySelector<HTMLInputElement>('[name="quelle"]')!.value).toBe('/medium.png');
    expect(fixture.componentInstance['draft']()?.media).toBeUndefined();
    await click('Hinzufügen');
    await click('Entwurf speichern');
    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({
        media: expect.objectContaining({
          kind: 'image',
          source: '/medium.png',
          caption: 'Fachliche Erläuterung',
          altText: 'Beschreibung',
        }),
      })
    );
  });

  it('veröffentlicht vollständige Angaben lokal und kehrt zur Verwaltung zurück', async () => {
    await click('Bearbeiten');
    await publish();
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ id: VIEW.id, published: true }));
    expect(host.querySelector('.workbench')).toBeNull();
    expect(document.activeElement).toBe(host.querySelector('.header h1'));
    expect(fixture.componentInstance.canLeave()).toBe(true);
  });
  it('keeps save and preview primary while status and final publication have separate places', async () => {
    await click('Bearbeiten');
    const header = host.querySelector('.editing-header')!;
    expect(
      [...header.querySelectorAll('.editing-actions button')].map((button) =>
        button.textContent?.trim()
      )
    ).toEqual(['Entwurf speichern', 'Lokale Vorschau']);
    expect(header.querySelector('button.haupt')?.textContent).toContain('Entwurf speichern');
    expect(host.querySelector('.editing-status button')).toBeNull();
    expect(host.querySelector('[aria-label="Geprüfte Ansicht bereitstellen"]')).toBeNull();
    await click('5. Prüfen und veröffentlichen');
    expect(host.querySelector('[aria-label="Geprüfte Ansicht bereitstellen"]')).not.toBeNull();
    expect(button('Veröffentlichen').closest('.editing-header')).toBeNull();
  });
});
