import { InstallationDefaults } from 'app/services/installation-defaults/installation-defaults.service';
import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { Editorial } from './editorial.component';
import { TopicView } from 'app/components/topic-view/topic-view.component';
import { VIEWS } from 'app/components/topic-view/topic-views.data';
import type { TopicView as View } from 'app/models/topic-view.models';
import { DATA_MANAGEMENT, EDITORIAL_VIEW_STORE, TAG_CATALOG, VIEW_STORE } from 'app/app.providers';
import { toIndicator, toTopic } from 'app/services/data-management/data-management.mapper';
import { LocalViewStore } from 'app/services/view-store/view-store.service';
import type { DataManagement } from 'app/services/data-management/data-management.service';
import { normalizeTopicView } from 'app/models/topic-view.contract';

// The preview receives the real editor model; its own rendering is covered separately.
@Component({ selector: 'app-topic-view', template: '{{ view().leadIndicator }}' })
class Preview {
  readonly preview = input(false);
  readonly previewExport = input(false);
  readonly pdfExportContext = () => null;
  readonly authorizeExport = input<() => Promise<void>>(async () => {});
  readonly blockLayout = input<unknown>();
  readonly view = input.required<View>();
  readonly data = input.required<DataManagement>();
  readonly displayRevision = input(0);
  readonly designOrganization = input<string>();
  readonly discardUnavailableData = jest.fn();
}

const indicators = ['Bevölkerung', 'Straßenlänge', 'Schulquote'].map((name, index) =>
  toIndicator({
    indicatorId: String(index),
    datasetName: name,
    unit: '%',
    topicReference: 'school',
    applicableDates: ['2025-01-01'],
    applicableSpatialUnits: [{ spatialUnitName: 'Stadtteile Essen' }],
  })
);
const saved: View = {
  ...VIEWS[0]!,
  id: 'saved',
  leadIndicator: 'Bevölkerung',
  companionIndicators: ['Straßenlänge', 'Schulquote'],
  spatialLevel: 'Stadtteile Essen',
  year: 2025,
};

describe('Indikatorauswahl im Editor', () => {
  async function setup(
    topics = Promise.resolve([
      toTopic({ topicId: 'school', topicName: 'Bildung', topicResource: 'indicator' }),
    ]),
    catalog = indicators,
    initial = saved,
    options: { levels?: { id: string; name: string }[]; defaultLevel?: Promise<string | null> } = {}
  ) {
    const save = jest.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      imports: [Editorial],
      providers: [
        provideRouter([]),
        {
          provide: InstallationDefaults,
          useValue: { spatialLevel: () => options.defaultLevel ?? Promise.resolve(null) },
        },
        { provide: VIEW_STORE, useValue: { all: async () => [initial], save } },
        // Indicator interactions use the explicit local test fixture, without HTTP storage.
        { provide: EDITORIAL_VIEW_STORE, useValue: null },
        {
          provide: TAG_CATALOG,
          useValue: { all: async () => ({ ageCohorts: [], lifeSituations: [], topicFields: [] }) },
        },
        {
          provide: DATA_MANAGEMENT,
          useValue: {
            dataset: async (id: string, levelId: string) => ({
              indicator: catalog.find((entry) => entry.id === id),
              spatialLevel: (options.levels ?? [{ id: 'level', name: 'Stadtteile Essen' }]).find(
                (entry) => entry.id === levelId
              ),
              rows: [],
            }),
            indicators: async () => catalog,
            spatialLevels: async () =>
              options.levels ?? [{ id: 'level', name: 'Stadtteile Essen' }],
            georesources: async () => [],
            topics: () => topics,
          },
        },
      ],
    }).overrideComponent(Editorial, {
      remove: { imports: [TopicView] },
      add: { imports: [Preview] },
    });
    const fixture = TestBed.createComponent(Editorial);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const buttons = (): HTMLButtonElement[] =>
      Array.from(fixture.nativeElement.querySelectorAll('button'));
    const goToStep = async (name: string) => {
      buttons()
        .find((button) => button.textContent?.trim() === name)!
        .click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    buttons()
      .find((button) => button.textContent?.trim() === 'Bearbeiten')!
      .click();
    fixture.detectChanges();
    await fixture.whenStable();
    await goToStep('Daten');
    const field = (id: string): HTMLInputElement => fixture.nativeElement.querySelector('#' + id);
    const search = (id: string, value: string) => {
      const input = field(id);
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const choose = (id: string, index = 0) => {
      const input = field(id);
      for (let n = 0; n <= index; n++)
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      fixture.detectChanges();
    };
    const preview = () =>
      fixture.debugElement.query(By.directive(Preview)).componentInstance as Preview;
    const openCompanions = async () => {
      const summary = Array.from(
        fixture.nativeElement.querySelectorAll('summary') as NodeListOf<HTMLElement>
      ).find((element) => element.textContent?.trim() === 'Standorte und Einordnung')!;
      if (!(summary.parentElement as HTMLDetailsElement).open) summary.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    const add = () => goToStep('+ Indikator hinzufügen');
    return {
      fixture,
      field,
      search,
      choose,
      preview,
      save,
      buttons,
      goToStep,
      openCompanions,
      add,
    };
  }

  it('fügt Klick- und Tastaturtreffer sofort hinzu und setzt Suche samt Fokus zurück', async () => {
    const { fixture, field, search, choose, preview } = await setup(undefined, indicators, {
      ...saved,
      leadIndicator: '',
      companionIndicators: [],
    });
    expect(
      fixture.nativeElement.querySelectorAll('app-indicator-search [role="combobox"]')
    ).toHaveLength(1);
    const originalSearch = field('leit');
    const spatialField = fixture.nativeElement.querySelector('[name="raumebene"]');
    expect(
      originalSearch.compareDocumentPosition(spatialField) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    search('leit', 'Be');
    expect(fixture.nativeElement.querySelectorAll('button[role="option"]')).toHaveLength(1);
    search('leit', 'Bev');
    fixture.nativeElement.querySelector('button[role="option"]').click();
    fixture.detectChanges();
    expect(preview().view().leadIndicatorId).toBe('0');
    expect(field('leit')).toBe(originalSearch);
    expect(
      originalSearch.compareDocumentPosition(spatialField) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(field('leit').value).toBe('');
    expect(document.activeElement).toBe(field('leit'));
    expect(fixture.nativeElement.querySelectorAll('button[role="option"]')).toHaveLength(0);
    search('leit', 'Stra');
    choose('leit');
    expect(preview().view().companionIndicatorIds).toEqual(['1']);
    expect(field('leit')).toBe(originalSearch);
    expect(field('leit').value).toBe('');
    expect(document.activeElement).toBe(field('leit'));
    expect(fixture.nativeElement.querySelectorAll('button[role="option"]')).toHaveLength(0);
    expect(fixture.nativeElement.querySelectorAll('.selected-indicators li')).toHaveLength(2);
    expect(fixture.nativeElement.textContent).toContain('Hauptindikator');
    search('leit', 'Bildung');
    expect(fixture.nativeElement.querySelectorAll('button[role="option"]')).toHaveLength(1);
    choose('leit');
    expect(preview().view().companionIndicatorIds).toEqual(['1', '2']);
    search('leit', 'Bildung');
    expect(fixture.nativeElement.querySelectorAll('button[role="option"]')).toHaveLength(0);
  });

  it('ergänzt mit Enter nur aktive oder eindeutige aktuelle Treffer ohne Plusknopf', async () => {
    const { fixture, search, field, preview } = await setup(undefined, indicators, {
      ...saved,
      leadIndicator: '',
      companionIndicators: [],
    });
    const enter = () => {
      field('leit').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      fixture.detectChanges();
    };
    expect(fixture.nativeElement.querySelector('.add-indicator')).toBeNull();
    search('leit', 'Bildung');
    enter();
    expect(preview().view().leadIndicator).toBe('');
    field('leit').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    fixture.detectChanges();
    enter();
    expect(preview().view().leadIndicatorId).toBe('0');
    search('leit', 'Stra');
    search('leit', 'unbekannt');
    enter();
    expect(preview().view().companionIndicators).toEqual([]);
    search('leit', 'Stra');
    enter();
    expect(preview().view().companionIndicatorIds).toEqual(['1']);
    expect(field('leit').value).toBe('');
  });

  it('entfernt Mitte, Ende und Hauptindikator ohne Verlust und berechnet abhängige Werte neu', async () => {
    const { fixture, field, preview, goToStep, save } = await setup();
    const remove = async (name: string) => {
      fixture.nativeElement.querySelector('[aria-label="' + name + ' entfernen"]').click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(document.activeElement).toBe(field('leit'));
    };
    await remove('Straßenlänge');
    expect(preview().view().companionIndicators).toEqual(['Schulquote']);
    await remove('Bevölkerung');
    expect(preview().view().leadIndicator).toBe('Schulquote');
    expect(preview().view().leadIndicatorId).toBeUndefined();
    expect(preview().view().spatialLevel).toBe('Stadtteile Essen');
    expect(preview().view().year).toBe(2025);
    await goToStep('Entwurf speichern');
    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({ leadIndicator: 'Schulquote', companionIndicators: [] })
    );
    expect(fixture.componentInstance['draft']()).toBeNull();
    await fixture.componentInstance['edit'](save.mock.calls.at(-1)![0]);
    fixture.detectChanges();
    await fixture.whenStable();
    await goToStep('Daten');
    await remove('Schulquote');
    expect(preview().view().leadIndicator).toBe('');
    expect(fixture.nativeElement.querySelectorAll('.selected-indicators li')).toHaveLength(0);
  });

  it('erhält Altbestände unverändert und speichert Reihenfolge und stabile Kennungen auch bei gleichen Namen', async () => {
    const catalog = [...indicators, { ...indicators[0], id: 'other' }];
    const { fixture, preview, field, search, choose, goToStep, save } = await setup(
      undefined,
      catalog,
      { ...saved, leadIndicatorId: '0' }
    );
    expect(preview().view()).toEqual(normalizeTopicView({ ...saved, leadIndicatorId: '0' }));
    expect(field('leit').value).toBe('');
    expect(
      fixture.nativeElement.querySelectorAll('app-indicator-search [role="combobox"]')
    ).toHaveLength(1);
    search('leit', 'Bev');
    choose('leit');
    expect(preview().view().companionIndicatorIds).toEqual(['', '', 'other']);
    await goToStep('Medien und Hinweise');
    await goToStep('Daten');
    expect(preview().view().companionIndicators).toEqual([
      'Straßenlänge',
      'Schulquote',
      'Bevölkerung',
    ]);
    await goToStep('Entwurf speichern');
    const stored = save.mock.calls[0][0];
    const store = new LocalViewStore([]);
    localStorage.clear();
    await store.save(stored);
    expect((await new LocalViewStore([]).all())[0]).toEqual(JSON.parse(JSON.stringify(stored)));
    localStorage.clear();
  });

  it('erhält unbekannte und hierarchische Altbestände bei Befürderung zur Korrektur', async () => {
    const { fixture, preview } = await setup(
      undefined,
      [{ ...indicators[0], isHeadlineIndicator: true }],
      {
        ...saved,
        companionIndicators: ['Unbekannte Altgröße', 'Bevölkerung'],
        companionIndicatorIds: ['legacy', '0'],
      }
    );
    fixture.nativeElement.querySelector('[aria-label="Bevölkerung entfernen"]').click();
    fixture.detectChanges();
    expect(preview().view().leadIndicator).toBe('Unbekannte Altgröße');
    expect(preview().view().leadIndicatorId).toBe('legacy');
    expect(preview().view().companionIndicatorIds).toEqual(['0']);
    fixture.nativeElement.querySelector('[aria-label="Unbekannte Altgröße entfernen"]').click();
    fixture.detectChanges();
    expect(preview().view().leadIndicatorId).toBe('0');
    expect(preview().view().companionIndicators).toEqual([]);
  });

  it('retains an unlimited ordered list and DOM identity after middle and last removal', async () => {
    const catalog = Array.from({ length: 11 }, (_, index) => ({
      ...indicators[0],
      id: 'id-' + index,
      name: 'Measure ' + index,
    }));
    const { fixture, search, choose, preview, goToStep, save } = await setup(undefined, catalog, {
      ...saved,
      leadIndicator: '',
      companionIndicators: [],
    });
    for (const indicator of catalog) {
      search('leit', indicator.name);
      choose('leit');
    }
    expect(preview().view().companionIndicatorIds).toHaveLength(10);
    const rows = fixture.nativeElement.querySelectorAll('.selected-indicators li');
    const following = rows[3];
    rows[2].querySelector('button').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.selected-indicators li')[2]).toBe(following);
    fixture.nativeElement.querySelector('[aria-label="Measure 10 entfernen"]').click();
    fixture.detectChanges();
    expect(preview().view().companionIndicatorIds).toEqual([
      'id-1',
      'id-3',
      'id-4',
      'id-5',
      'id-6',
      'id-7',
      'id-8',
      'id-9',
    ]);
    await goToStep('Entwurf speichern');
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        leadIndicatorId: 'id-0',
        companionIndicatorIds: ['id-1', 'id-3', 'id-4', 'id-5', 'id-6', 'id-7', 'id-8', 'id-9'],
      })
    );
  });

  it('schließt Metadatenhierarchien aus und erhält die Namenssuche bei Themenfehlern', async () => {
    const catalog = [
      ...indicators,
      { ...indicators[0], id: 'hierarchy', name: 'Schulindex', isHeadlineIndicator: true },
    ];
    const { fixture, search, choose, preview } = await setup(
      Promise.reject(new Error('offline')),
      catalog,
      { ...saved, leadIndicator: '', companionIndicators: [] }
    );
    expect(fixture.nativeElement.textContent).toContain('Themen konnten nicht geladen werden');
    search('leit', 'Schul');
    expect(fixture.nativeElement.querySelectorAll('button[role="option"]')).toHaveLength(1);
    choose('leit');
    expect(preview().view().leadIndicatorId).toBe('2');
  });
  it('adds a missing lead without promoting or deleting retained legacy companions', async () => {
    const { fixture, search, choose, preview, field } = await setup(undefined, indicators, {
      ...saved,
      leadIndicator: '',
      leadIndicatorId: undefined,
      companionIndicators: [indicators[1]!.name],
      companionIndicatorIds: ['1'],
    });
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('label[for="leit"]')?.textContent).toContain(
      'Hauptindikator auswählen'
    );
    expect(host.querySelector('[aria-label="Hauptindikator"]')).toBeNull();
    expect(host.querySelector('[aria-label="Ergänzender Indikator"]')?.textContent).toContain(
      indicators[1]!.name
    );
    search('leit', 'Bev');
    expect(host.querySelector('button[role="option"]')?.getAttribute('aria-disabled')).not.toBe(
      'true'
    );
    choose('leit');
    expect(preview().view().leadIndicatorId).toBe('0');
    expect(preview().view().companionIndicatorIds).toEqual(['1']);
    expect(host.querySelector('[aria-label="Hauptindikator"]')?.textContent).toContain(
      indicators[0]!.name
    );
    expect(host.querySelector('[aria-label="Ergänzender Indikator"]')?.textContent).toContain(
      indicators[1]!.name
    );
    expect(document.activeElement).toBe(field('leit'));
  });

  it('filters step-one theme descendants and preserves picks when the theme changes', async () => {
    const roots = [
      toTopic({
        topicId: 'root',
        topicName: 'Bildung',
        topicResource: 'indicator',
        subTopics: [{ topicId: 'school', topicName: 'Unterthema', topicResource: 'indicator' }],
      }),
      toTopic({ topicId: 'other', topicName: 'Umwelt', topicResource: 'indicator' }),
    ];
    const catalog = [indicators[0]!, { ...indicators[1]!, topicId: 'other' }];
    const { fixture, search, preview } = await setup(Promise.resolve(roots), catalog, {
      ...saved,
      topicField: 'Bildung',
      leadIndicatorId: '0',
      companionIndicators: [],
    });
    search('leit', '');
    expect(fixture.nativeElement.querySelectorAll('button[role="option"]')).toHaveLength(0);
    const all = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>
    ).find((button) => button.textContent?.trim() === 'Alle Themenfelder durchsuchen')!;
    all.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('button[role="option"]')).toHaveLength(1);
    const theme = fixture.nativeElement.querySelector(
      '[name="themenfeldAuswahl"]'
    ) as HTMLSelectElement;
    theme.value = 'Umwelt';
    theme.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(preview().view().leadIndicatorId).toBe('0');
    expect(fixture.nativeElement.textContent).toContain('Außerhalb des gewählten Themenfelds');
    expect(fixture.nativeElement.textContent).toContain('Umwelt einschließlich Unterthemen');
  });

  it('keeps incompatible legacy companions visible and prevents new incompatible picks', async () => {
    const incompatible = { ...indicators[1]!, years: [2020] };
    const { fixture, preview, search, choose } = await setup(
      undefined,
      [indicators[0]!, incompatible, indicators[2]!],
      {
        ...saved,
        companionIndicators: [incompatible.name],
        companionIndicatorIds: [incompatible.id],
      }
    );
    expect(fixture.nativeElement.textContent).toContain('Für das gewählte Jahr nicht verfügbar');
    expect(preview().view().companionIndicatorIds).toEqual(['1']);
    expect(
      fixture.componentInstance['maengel']().some((problem) =>
        problem.message.includes(incompatible.name)
      )
    ).toBe(true);
    fixture.nativeElement.querySelector('[aria-label="Straßenlänge entfernen"]').click();
    fixture.detectChanges();
    search('leit', 'Stra');
    choose('leit');
    expect(preview().view().companionIndicatorIds).toEqual([]);
    expect(
      fixture.nativeElement.querySelector('button[role="option"]').getAttribute('aria-disabled')
    ).toBe('true');
  });

  it('offers only numeric regional source fields and retains an unavailable saved source', async () => {
    const { fixture, preview } = await setup(
      undefined,
      [
        {
          ...indicators[0]!,
          regionalReferenceValues: [{ referenceDate: '2025-01-01', regionalSum: 0 }],
        },
      ],
      {
        ...saved,
        leadIndicatorId: '0',
        companionIndicators: [],
        timeSeriesSource: {
          kind: 'regional-reference',
          indicatorId: '0',
          field: 'regionalAverage',
          label: 'Gespeicherter Bezug',
        },
      }
    );
    const select = fixture.nativeElement.querySelector(
      '[name="zeitreihenquelle"]'
    ) as HTMLSelectElement;
    expect(Array.from(select.options).map((option) => option.value)).toEqual([
      '',
      'regionalSum',
      'regionalAverage',
      'area',
    ]);
    expect(select.selectedOptions[0]!.textContent).toContain('keine verfügbaren Zahlen');
    fixture.componentInstance['validationVisible'].set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('#zeitreihenquelle-error')).toHaveLength(1);
    expect(select.getAttribute('aria-describedby')).toContain('zeitreihenquelle-error');
    expect(preview().view().timeSeriesSource?.label).toBe('Gespeicherter Bezug');
    expect(
      fixture.componentInstance['maengel']().some((problem) => problem.field === 'zeitreihenquelle')
    ).toBe(true);
  });
  it('removes a stale time-series source on promotion and keeps the draft saveable', async () => {
    const { fixture, preview, save } = await setup(undefined, indicators, {
      ...saved,
      leadIndicatorId: '0',
      companionIndicators: [indicators[1]!.name],
      companionIndicatorIds: ['1'],
      timeSeriesSource: {
        kind: 'area',
        indicatorId: '0',
        spatialLevelId: 'level',
        areaId: 'north',
        label: 'Nord',
      },
    });
    fixture.nativeElement.querySelector('[aria-label="Bevölkerung entfernen"]').click();
    fixture.detectChanges();
    expect(preview().view().leadIndicatorId).toBe('1');
    expect(preview().view().timeSeriesSource).toBeUndefined();
    expect(fixture.nativeElement.textContent).toContain('Zeitreihenquelle wurde entfernt');
    expect(
      fixture.componentInstance['maengel']().some((problem) => problem.field === 'zeitreihenquelle')
    ).toBe(false);
    expect(() => normalizeTopicView(preview().view())).not.toThrow();
    await fixture.componentInstance['save'](false);
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ leadIndicatorId: '1' }));
  });

  it('preserves automatic year selection through companion edits and saving', async () => {
    const { fixture, save } = await setup(undefined, indicators, {
      ...saved,
      leadIndicatorId: '0',
      companionIndicators: [],
      companionIndicatorIds: [],
      year: undefined,
    });
    const editor = fixture.componentInstance;
    editor['addSelection'](indicators[1]!);
    expect(editor['draft']()?.year).toBeUndefined();
    editor['removeIndicator'](1);
    expect(editor['draft']()?.year).toBeUndefined();
    await editor['save'](false);
    expect(save).toHaveBeenCalled();
    expect(save.mock.calls[0][0].year).toBeUndefined();
  });

  it('reveals an empty source label before trying to save a draft', async () => {
    const { fixture, save } = await setup(undefined, indicators, {
      ...saved,
      leadIndicatorId: '0',
      timeSeriesSource: {
        kind: 'regional-reference',
        indicatorId: '0',
        field: 'regionalSum',
        label: 'Summe',
      },
    });
    const editor = fixture.componentInstance;
    editor['setSourceLabel'](' ');
    await editor['save'](false);
    expect(save).not.toHaveBeenCalled();
    expect(editor['fieldProblem']('zeitreihenbeschriftung')).toContain('Beschriftung');
    expect(editor['saveError']()).toBeNull();
    expect(editor['draft']()).not.toBeNull();
  });
  const levels = [
    { id: 'level', name: 'Stadtteile Essen' },
    { id: 'district', name: 'Bezirke' },
  ];
  const both = {
    ...indicators[0]!,
    spatialLevels: levels.map((level) => level.name),
    years: [2024, 2025],
  };
  const empty = {
    ...saved,
    leadIndicator: '',
    leadIndicatorId: undefined,
    companionIndicators: [],
    spatialLevel: undefined,
    year: undefined,
  };

  it.each(['Bezirke', 'Unbekannt', null])(
    'prefills a real first level with installation default %s',
    async (defaultLevel) => {
      const { fixture } = await setup(undefined, [both], empty, {
        levels,
        defaultLevel: Promise.resolve(defaultLevel),
      });
      const editor = fixture.componentInstance;
      editor['addSelection'](both);
      expect(editor['draft']()?.spatialLevel).toBe(
        defaultLevel === 'Bezirke' ? 'Bezirke' : 'Stadtteile Essen'
      );
      expect(editor['draft']()?.year).toBeUndefined();
    }
  );

  it('refines the automatic fallback when the default arrives late', async () => {
    let resolve!: (level: string) => void;
    const defaultLevel = new Promise<string>((done) => {
      resolve = done;
    });
    const { fixture } = await setup(undefined, [both], empty, { levels, defaultLevel });
    const editor = fixture.componentInstance;
    editor['addSelection'](both);
    expect(editor['draft']()?.spatialLevel).toBe('Stadtteile Essen');
    resolve('Bezirke');
    await defaultLevel;
    await Promise.resolve();
    expect(editor['draft']()?.spatialLevel).toBe('Bezirke');
  });

  it('protects an explicit choice even when it equals the automatic fallback', async () => {
    let resolve!: (level: string) => void;
    const defaultLevel = new Promise<string>((done) => {
      resolve = done;
    });
    const { fixture } = await setup(undefined, [both], empty, { levels, defaultLevel });
    const editor = fixture.componentInstance;
    editor['addSelection'](both);
    editor['set']('spatialLevel', 'Stadtteile Essen');
    resolve('Bezirke');
    await defaultLevel;
    await Promise.resolve();
    expect(editor['draft']()?.spatialLevel).toBe('Stadtteile Essen');
  });

  it('does not apply a delayed first-selection default to another draft', async () => {
    let resolve!: (level: string) => void;
    const defaultLevel = new Promise<string>((done) => {
      resolve = done;
    });
    const { fixture } = await setup(undefined, [both], empty, { levels, defaultLevel });
    const editor = fixture.componentInstance;
    editor['addSelection'](both);
    editor['changed'].set(false);
    await editor['edit']({
      ...saved,
      id: 'other',
      companionIndicators: [],
      spatialLevel: 'Stadtteile Essen',
    });
    resolve('Bezirke');
    await defaultLevel;
    await Promise.resolve();
    expect(editor['draft']()?.id).toBe('other');
    expect(editor['draft']()?.spatialLevel).toBe('Stadtteile Essen');
  });

  it('preserves a valid manual level on first selection and replacement', async () => {
    const { fixture } = await setup(
      undefined,
      [both, indicators[1]!],
      { ...empty, spatialLevel: 'Stadtteile Essen', year: 2024 },
      { levels, defaultLevel: Promise.resolve('Bezirke') }
    );
    const editor = fixture.componentInstance;
    editor['addSelection'](both);
    expect(editor['draft']()?.spatialLevel).toBe('Stadtteile Essen');
    expect(editor['draft']()?.year).toBe(2024);
    editor['setLead'](indicators[1]!);
    expect(editor['draft']()?.spatialLevel).toBe('Stadtteile Essen');
    expect(editor['draft']()?.year).toBe(2025);
  });

  it('normalizes promotion against all remaining indicators and removes the old source', async () => {
    const districtOnly = { ...indicators[2]!, spatialLevels: ['Bezirke'], years: [2024] };
    const { fixture } = await setup(
      undefined,
      [indicators[0]!, { ...both, id: '1', name: indicators[1]!.name }, districtOnly],
      {
        ...saved,
        leadIndicatorId: '0',
        companionIndicatorIds: ['1', '2'],
        timeSeriesSource: {
          kind: 'area',
          indicatorId: '0',
          spatialLevelId: 'level',
          areaId: 'north',
          label: 'Nord',
        },
      },
      { levels }
    );
    const editor = fixture.componentInstance;
    // Merely opening an old snapshot never migrates its persisted context.
    expect(editor['draft']()?.spatialLevel).toBe('Stadtteile Essen');
    expect(editor['draft']()?.year).toBe(2025);
    expect(editor['availableLevels']().map((level) => level.name)).toEqual([]);
    editor['removeIndicator'](0);
    expect(editor['draft']()?.leadIndicatorId).toBe('1');
    expect(editor['draft']()?.companionIndicatorIds).toEqual(['2']);
    expect(editor['draft']()?.spatialLevel).toBe('Bezirke');
    expect(editor['draft']()?.year).toBe(2024);
    expect(editor['availableLevels']().map((level) => level.name)).toEqual(['Bezirke']);
    expect(editor['moeglicheJahre']()).toEqual([2024]);
    expect(editor['draft']()?.timeSeriesSource).toBeUndefined();
    expect(editor['sourceCompatibilityIssue']()).toBeNull();
  });

  it('keeps all selections and permits draft saving when no common context exists', async () => {
    const incompatible = { ...indicators[2]!, spatialLevels: ['Bezirke'], years: [2024] };
    const { fixture, save } = await setup(
      undefined,
      [both, indicators[1]!, incompatible],
      { ...saved, leadIndicatorId: '0', companionIndicatorIds: ['1', '2'] },
      { levels }
    );
    const editor = fixture.componentInstance;
    editor['removeIndicator'](0);
    expect(editor['selectedIndicators']().map((indicator) => indicator.id)).toEqual(['1', '2']);
    expect(editor['draft']()?.spatialLevel).toBeUndefined();
    expect(editor['draft']()?.year).toBeUndefined();
    expect(editor['message']()).toContain('gemeinsame');
    expect(editor['maengel']().some((problem) => problem.message.includes('gemeinsame'))).toBe(
      true
    );
    await editor['save'](true);
    expect(save).not.toHaveBeenCalled();
    await editor['save'](false);
    expect(save).toHaveBeenCalled();
  });

  it('clears context and source when the last indicator is removed', async () => {
    const { fixture } = await setup(
      undefined,
      [both],
      {
        ...saved,
        leadIndicatorId: '0',
        companionIndicators: [],
        timeSeriesSource: {
          kind: 'area',
          indicatorId: '0',
          spatialLevelId: 'level',
          areaId: 'north',
          label: 'Nord',
        },
      },
      { levels }
    );
    const editor = fixture.componentInstance;
    editor['removeIndicator'](0);
    expect(editor['draft']()?.spatialLevel).toBeUndefined();
    expect(editor['draft']()?.year).toBeUndefined();
    expect(editor['draft']()?.timeSeriesSource).toBeUndefined();
    expect(editor['sourceMode']()).toBe('');
  });

  it('narrows additions to common choices and preserves the current valid context', async () => {
    const { fixture } = await setup(
      undefined,
      [both, indicators[1]!],
      {
        ...saved,
        leadIndicatorId: '0',
        companionIndicators: [],
      },
      { levels }
    );
    const editor = fixture.componentInstance;
    editor['addSelection'](indicators[1]!);
    expect(editor['draft']()?.companionIndicatorIds).toEqual(['1']);
    expect(editor['availableLevels']().map((level) => level.name)).toEqual(['Stadtteile Essen']);
    expect(editor['moeglicheJahre']()).toEqual([2025]);
    expect(editor['draft']()?.spatialLevel).toBe('Stadtteile Essen');
    expect(editor['draft']()?.year).toBe(2025);
    editor['removeIndicator'](1);
    expect(editor['availableLevels']()).toEqual(levels);
    expect(editor['draft']()?.spatialLevel).toBe('Stadtteile Essen');
    expect(editor['draft']()?.year).toBe(2025);
  });

  it.each(['level', 'year'])(
    'blocks an old snapshot lacking only a common %s without migrating it',
    async (missing) => {
      const incompatible = {
        ...indicators[1]!,
        spatialLevels: [missing === 'level' ? 'Bezirke' : 'Stadtteile Essen'],
        years: [missing === 'year' ? 2024 : 2025],
      };
      const { fixture } = await setup(
        undefined,
        [indicators[0]!, incompatible],
        {
          ...saved,
          leadIndicatorId: '0',
          companionIndicators: [incompatible.name],
          companionIndicatorIds: ['1'],
        },
        { levels }
      );
      const editor = fixture.componentInstance;
      expect(editor['draft']()?.spatialLevel).toBe('Stadtteile Essen');
      expect(editor['draft']()?.year).toBe(2025);
      expect(editor['commonContextIssue']()).toContain('gemeinsame');
      expect(editor['maengel']().some((problem) => problem.message.includes('gemeinsame'))).toBe(
        true
      );
      expect(editor['previewDataset']()).toBeNull();
    }
  );
});
