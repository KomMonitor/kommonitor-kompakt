import { TestBed } from '@angular/core/testing';
import { NgTemplateOutlet } from '@angular/common';
import { Directive, input, NO_ERRORS_SCHEMA } from '@angular/core';
import type { Dataset } from 'app/models/domain.models';
import { InstallationDefaults } from 'app/services/installation-defaults/installation-defaults.service';
import { EnvConfig } from 'app/services/env-config/env-config.service';
import { Series } from 'app/components/timeseries/timeseries.component';
import { TopicView } from './topic-view.component';
import { VIEWS } from './topic-views.data';
import { MapChoices } from 'app/components/map-choices/map-choices.component';

// eslint-disable-next-line @angular-eslint/directive-selector -- Existing component test double.
@Directive({ selector: 'app-map, app-ranking' })
class DatasetStub {
  readonly dataset = input<Dataset>();
}

describe('Gespeicherte Zeitreihenquelle S5', () => {
  const regionalReferenceValues = [
    { referenceDate: '2025-01-01', regionalSum: 120, regionalAverage: 12 },
    { referenceDate: '2025-07-01', regionalSum: 140, regionalAverage: 14 },
  ];
  const regional = {
    kind: 'regional-reference',
    indicatorId: 'i',
    field: 'regionalAverage',
    label: 'Gesamtstadt Essen',
  };
  const area = {
    kind: 'area',
    indicatorId: 'i',
    spatialLevelId: 'l',
    areaId: 'chosen',
    label: 'Nord',
  };
  const dataset = (level: string): Dataset => ({
    indicator: {
      id: 'i',
      name: 'Quote',
      unit: '%',
      interpretation: '',
      decimals: 1,
      years: [2024, 2025],
      spatialLevels: ['Stadtteile', 'Quartiere'],
      ...{ regionalReferenceValues },
    },
    spatialLevel: { id: level, name: level === 'l' ? 'Stadtteile' : 'Quartiere' },
    rows: [
      { area: { id: 'leader', name: 'Spitzengebiet' }, values: [{ year: 2025, value: 99 }] },
      {
        area: { id: 'chosen', name: 'Nord' },
        values: [{ year: 2025, date: '2025-01-01', value: 23 }],
      },
    ],
  });
  async function setup(
    source?: unknown,
    load = async (_id: string, level: string) => dataset(level)
  ) {
    TestBed.configureTestingModule({
      imports: [TopicView],
      providers: [
        { provide: InstallationDefaults, useValue: { spatialLevel: async () => null } },
        { provide: EnvConfig, useValue: { dataSource: 'Testdaten' } },
      ],
    }).overrideComponent(TopicView, {
      set: {
        imports: [NgTemplateOutlet, MapChoices, Series, DatasetStub],
        schemas: [NO_ERRORS_SCHEMA],
      },
    });
    const fixture = TestBed.createComponent(TopicView);
    const view = {
      ...VIEWS[0],
      id: 'source',
      leadIndicator: 'Quote',
      leadIndicatorId: 'i',
      companionIndicators: [],
      georesources: [],
      spatialLevel: 'Stadtteile',
      year: 2025,
      timeSeriesSource: source,
    };
    fixture.componentRef.setInput('view', view);
    fixture.componentRef.setInput('data', {
      indicators: async () => [dataset('l').indicator],
      spatialLevels: async () => [
        { id: 'l', name: 'Stadtteile' },
        { id: 'q', name: 'Quartiere' },
      ],
      dataset: load,
      georesources: async () => [],
    });
    fixture.detectChanges();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    return { fixture, view };
  }
  it('zeigt ohne Quelle einen klaren Leerzustand in der Zeitreihenkachel', async () => {
    const { fixture } = await setup();
    const block = fixture.nativeElement.querySelector('[data-content-block="trend"]');
    expect(block.textContent).toContain('keine eindeutige Quelle');
    expect(block.querySelector('app-timeseries')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-layout-cell="trend"]')).not.toBeNull();
  });
  it('verwendet nur das gewählte Referenzwertfeld und erhält die Stichtage', async () => {
    const { fixture } = await setup(regional);
    const block: HTMLElement = fixture.nativeElement.querySelector('[data-content-block="trend"]');
    expect(block.textContent).toContain('Gesamtstadt Essen');
    expect([...block.querySelectorAll('tbody tr')].map((r) => r.textContent?.trim())).toEqual([
      expect.stringContaining('01.01.2025'),
      expect.stringContaining('01.07.2025'),
    ]);
    expect(block.textContent).toContain('12,0');
    expect(block.textContent).toContain('14,0');
    expect(block.textContent).not.toContain('99,0');
    expect(block.textContent).not.toContain('120,0');
  });
  it('hält die bewusst beschriftete Gebietsquelle bei Raumebenen- und Zeitwechsel fest', async () => {
    const load = jest.fn(async (_id: string, level: string) => dataset(level));
    const { fixture, view } = await setup(area, load);
    fixture.componentRef.setInput('view', { ...view, spatialLevel: 'Quartiere', year: 2024 });
    fixture.detectChanges();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    const block: HTMLElement = fixture.nativeElement.querySelector('[data-content-block="trend"]');
    expect(block.textContent).toContain('Redaktionell gewähltes Gebiet');
    expect(block.textContent).toContain('Nord');
    expect(block.textContent).toContain('23,0');
    expect(block.textContent).not.toContain('Spitzengebiet');
    expect(load).toHaveBeenCalledWith('i', 'l', 2024);
  });
  it('behält die Quellenwahl beim erneuten Öffnen und beim Jahreswechsel', async () => {
    const { fixture, view } = await setup(regional);
    fixture.componentRef.setInput('view', { ...view, id: 'reopened', year: 2024 });
    fixture.detectChanges();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    const block: HTMLElement = fixture.nativeElement.querySelector('[data-content-block="trend"]');
    expect(block.textContent).toContain('Gesamtstadt Essen');
    expect(block.textContent).toContain('01.07.2025');
    expect(block.textContent).not.toContain('Spitzengebiet');
  });
  it('verwendet eine ausdrücklich gewählte Summe einschließlich numerischer Null', async () => {
    const { fixture } = await setup({ ...regional, field: 'regionalSum' }, async (_id, level) => ({
      ...dataset(level),
      indicator: {
        ...dataset(level).indicator,
        regionalReferenceValues: [
          { referenceDate: '2025-01-01', regionalSum: 0, regionalAverage: 12 },
        ],
      },
    }));
    const block: HTMLElement = fixture.nativeElement.querySelector('[data-content-block="trend"]');
    expect(block.querySelector('tbody')?.textContent).toContain('0,0');
    expect(block.querySelector('tbody')?.textContent).not.toContain('12,0');
  });
  it('ersetzt ein fehlendes gewähltes Feld weder durch Summe noch durch Gebietswerte', async () => {
    const { fixture } = await setup(regional, async (_id, level) => ({
      ...dataset(level),
      indicator: {
        ...dataset(level).indicator,
        regionalReferenceValues: [
          { referenceDate: '2025-01-01', regionalSum: 120, spatiallyUnassignable: 7 },
        ],
      },
    }));
    const block: HTMLElement = fixture.nativeElement.querySelector('[data-content-block="trend"]');
    expect(block.textContent).toContain('Wert fehlt');
    expect(block.querySelector('svg')).toBeNull();
    expect(block.textContent).not.toContain('120,0');
    expect(block.textContent).not.toContain('99,0');
  });
  it.each([
    ['fehlende Referenzwerte', [], 'Gesamtstadtwerte fehlen'],
    [
      'doppelte Stichtage',
      [...regionalReferenceValues, regionalReferenceValues[0]],
      'mehrdeutige Werte',
    ],
    [
      'ungültige Stichtage',
      [{ referenceDate: '2025-02-30', regionalAverage: 2 }],
      'ungültigen Stichtag',
    ],
  ])('meldet %s ohne Ersatzwerte', async (_case, references, message) => {
    const { fixture } = await setup(regional, async (_id, level) => ({
      ...dataset(level),
      indicator: {
        ...dataset(level).indicator,
        regionalReferenceValues: references as typeof regionalReferenceValues,
      },
    }));
    const block: HTMLElement = fixture.nativeElement.querySelector('[data-content-block="trend"]');
    expect(block.textContent).toContain(message);
    expect(block.querySelector('app-timeseries')).toBeNull();
  });
  it('zeigt qualitative Daten als eigenen Zustand', async () => {
    const { fixture } = await setup(regional, async (_id, level) => ({
      ...dataset(level),
      indicator: { ...dataset(level).indicator, categories: [{ value: 1, label: 'Stufe' }] },
    }));
    const block: HTMLElement = fixture.nativeElement.querySelector('[data-content-block="trend"]');
    expect(block.textContent).toContain('Für Stufen ist kein Zahlenverlauf verfügbar');
    expect(block.querySelector('app-timeseries')).toBeNull();
  });
  it.each([
    { ...area, areaId: 'missing' },
    { ...area, indicatorId: 'other' },
  ])(
    'ersetzt eine nicht verfügbare explizite Gebietsquelle niemals durch das Spitzengebiet %#',
    async (source) => {
      const { fixture } = await setup(source);
      const block: HTMLElement = fixture.nativeElement.querySelector(
        '[data-content-block="trend"]'
      );
      expect(block.querySelector('app-timeseries')).toBeNull();
      expect(block.textContent).not.toContain('99,0');
      expect(block.querySelector('[role="status"]')?.textContent?.length).toBeGreaterThan(0);
    }
  );
  it('verwirft eine verspätete Gebietsquelle nach neuer Quellenwahl', async () => {
    let finish!: (data: Dataset) => void;
    const pending = new Promise<Dataset>((resolve) => {
      finish = resolve;
    });
    const { fixture, view } = await setup({ ...area, spatialLevelId: 'q' }, async (_id, level) =>
      level === 'q' ? pending : dataset(level)
    );
    fixture.componentRef.setInput('view', { ...view, timeSeriesSource: regional });
    fixture.detectChanges();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    finish(dataset('q'));
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    const block: HTMLElement = fixture.nativeElement.querySelector('[data-content-block="trend"]');
    expect(block.textContent).toContain('Gesamtstadt Essen');
    expect(block.textContent).toContain('14,0');
    expect(block.textContent).not.toContain('Nord');
    expect(block.textContent).not.toContain('Spitzengebiet');
  });
});
