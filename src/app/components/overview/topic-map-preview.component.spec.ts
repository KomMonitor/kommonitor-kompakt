import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DATA_MANAGEMENT } from 'app/app.providers';
import type { Dataset } from 'app/models/domain.models';
import { Auth } from 'app/services/auth/auth.service';
import { InstallationDefaults } from 'app/services/installation-defaults/installation-defaults.service';
import { VIEWS } from '../topic-view/testing/topic-views.data';
import { TopicMapPreview } from './topic-map-preview.component';

const DATA: Dataset = {
  indicator: {
    id: 'i',
    name: 'Echte Testquelle',
    unit: '%',
    interpretation: '',
    decimals: 1,
    spatialLevels: ['Stadtteile'],
    years: [2025],
    source: 'Statistikamt',
  },
  spatialLevel: { id: 'level', name: 'Stadtteile' },
  rows: [
    {
      area: {
        id: 'area',
        name: 'Gebiet',
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [7, 51],
              [7.1, 51],
              [7.1, 51.1],
              [7, 51],
            ],
          ],
        },
      },
      values: [{ year: 2025, value: 17 }],
    },
  ],
};

describe('Public data-based tile map', () => {
  const epoch = signal(0);
  function mount(dataset = jest.fn().mockResolvedValue(DATA)) {
    epoch.set(0);
    const data = {
      indicators: jest.fn().mockResolvedValue([DATA.indicator]),
      spatialLevels: jest.fn().mockResolvedValue([DATA.spatialLevel]),
      dataset,
    };
    TestBed.configureTestingModule({
      imports: [TopicMapPreview],
      providers: [
        { provide: DATA_MANAGEMENT, useValue: data },
        { provide: Auth, useValue: { accessEpoch: epoch } },
        { provide: InstallationDefaults, useValue: { spatialLevel: async () => null } },
      ],
    });
    const fixture = TestBed.createComponent(TopicMapPreview);
    fixture.componentRef.setInput('view', {
      ...VIEWS[0],
      leadIndicator: DATA.indicator.name,
      leadIndicatorId: 'i',
      year: 2025,
      spatialLevel: 'Stadtteile',
    });
    fixture.detectChanges();
    return { fixture, data };
  }
  async function settle() {
    for (let i = 0; i < 10; i++) await Promise.resolve();
  }

  it('explains replacement of an unavailable saved spatial level', async () => {
    const { fixture, data } = mount();
    fixture.componentRef.setInput('view', {
      ...VIEWS[0],
      leadIndicator: DATA.indicator.name,
      leadIndicatorId: 'i',
      year: 2025,
      spatialLevel: 'Entfallen',
    });
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
    expect(data.dataset).toHaveBeenCalledWith('i', 'level', 2025, true);
    expect(fixture.nativeElement.querySelector('.level-notice')?.textContent).toContain(
      'Stadtteile'
    );
  });

  it('renders available geometry and shows the year, spatial level and source', async () => {
    const { fixture, data } = mount();
    await settle();
    fixture.detectChanges();
    expect(data.dataset).toHaveBeenCalledWith('i', 'level', 2025, true);
    expect(fixture.nativeElement.querySelector('svg path')).not.toBeNull();
    expect(
      fixture.nativeElement.querySelector('app-info-hint .trigger')?.getAttribute('aria-label')
    ).toBe('Metadaten zu Echte Testquelle');
    expect(fixture.nativeElement.querySelector('app-info-hint dd')?.textContent).toBe(
      'Statistikamt'
    );
    expect(data.dataset).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.textContent).toContain('Statistikamt');
    expect(fixture.nativeElement.textContent).toContain('Stadtteile, 2025');
  });

  it('shows the shimmer only during the real data request', async () => {
    let resolve!: (data: Dataset) => void;
    const { fixture } = mount(
      jest.fn().mockImplementation(
        () =>
          new Promise<Dataset>((done) => {
            resolve = done;
          })
      )
    );
    await settle();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.shimmer')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[role="status"]').getAttribute('aria-busy')).toBe(
      'true'
    );
    expect(fixture.nativeElement.querySelector('svg')).toBeNull();
    resolve(DATA);
    await settle();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.shimmer')).toBeNull();
    expect(fixture.nativeElement.querySelector('svg path')).not.toBeNull();
  });

  it('centers the geometry on both axes of the tile map', async () => {
    const { fixture } = mount();
    await settle();
    fixture.detectChanges();
    const path = fixture.nativeElement.querySelector('svg path').getAttribute('d') as string;
    const points = [...path.matchAll(/[ML]([\d.-]+),([\d.-]+)/g)].map((match) => [
      Number(match[1]),
      Number(match[2]),
    ]);
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(120);
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(70);
  });

  it('ends the shimmer for empty data and names the empty state', async () => {
    const { fixture } = mount(jest.fn().mockResolvedValue({ ...DATA, rows: [] }));
    await settle();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.shimmer')).toBeNull();
    expect(fixture.nativeElement.querySelector('svg')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Keine Daten');
  });

  it('also ends the shimmer for data without usable geometry', async () => {
    const { fixture } = mount(
      jest.fn().mockResolvedValue({
        ...DATA,
        rows: [{ ...DATA.rows[0], area: { ...DATA.rows[0].area, geometry: null } }],
      })
    );
    await settle();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.shimmer')).toBeNull();
    expect(fixture.nativeElement.querySelector('svg')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Keine Geometrie');
  });

  it('shows a concise status without fabricated map imagery on data errors', async () => {
    const { fixture } = mount(jest.fn().mockRejectedValue(new Error('403')));
    await settle();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('svg')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('derzeit nicht verfügbar');
    expect(fixture.nativeElement.querySelector('.shimmer')).toBeNull();
  });

  it('discards late private responses after a session change', async () => {
    let resolve!: (data: Dataset) => void;
    const loader = jest
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<Dataset>((done) => {
            resolve = done;
          })
      )
      .mockRejectedValue(new Error('403'));
    const { fixture } = mount(loader);
    await settle();
    epoch.set(1);
    fixture.detectChanges();
    resolve(DATA);
    await settle();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('svg')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Statistikamt');
  });

  it('discards an old view after changing the lead indicator', async () => {
    let resolve!: (data: Dataset) => void;
    const { fixture } = mount(
      jest.fn().mockImplementation(
        () =>
          new Promise<Dataset>((done) => {
            resolve = done;
          })
      )
    );
    await settle();
    fixture.componentRef.setInput('view', {
      ...VIEWS[0],
      leadIndicator: '',
      leadIndicatorId: undefined,
    });
    fixture.detectChanges();
    resolve(DATA);
    await settle();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('svg')).toBeNull();
  });
});
