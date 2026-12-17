import { TestBed } from '@angular/core/testing';
import { Directive, input, NO_ERRORS_SCHEMA } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import type { Dataset, Indicator, Georesource } from 'app/models/domain.models';
import { EnvConfig } from 'app/services/env-config/env-config.service';
import { InstallationDefaults } from 'app/services/installation-defaults/installation-defaults.service';
import { TopicView } from './topic-view.component';
import { VIEWS } from './topic-views.data';
import { MapChoices } from 'app/components/map-choices/map-choices.component';

// eslint-disable-next-line @angular-eslint/directive-selector -- Existing component test doubles.
@Directive({ selector: 'app-map, app-ranking, app-timeseries' })
class DatasetStub {
  readonly dataset = input<Dataset>();
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}
const indicators: Indicator[] = ['lead', 'companion'].map((id) => ({
  id,
  name: id,
  unit: '%',
  interpretation: '',
  decimals: 0,
  years: [2025],
  spatialLevels: ['Ebene A', 'Ebene B'],
}));
const levels = [
  { id: 'a', name: 'Ebene A' },
  { id: 'b', name: 'Ebene B' },
];
const dataset = (id = 'lead', level = 'a'): Dataset => ({
  indicator: indicators.find((item) => item.id === id)!,
  spatialLevel: levels.find((item) => item.id === level)!,
  rows: [{ area: { id: 'area', name: 'Gebiet' }, values: [{ year: 2025, value: 42 }] }],
});
const view = {
  ...VIEWS[0],
  id: 'loading-test',
  leadIndicator: 'lead',
  leadIndicatorId: 'lead',
  companionIndicators: [],
  companionIndicatorIds: [],
  georesources: [],
  spatialLevel: 'Ebene A',
  year: 2025,
};

afterEach(() => localStorage.removeItem('kommonitor-kompakt.spatial-level'));

describe('Ruhige echte Ladezustände der Themenansicht', () => {
  async function flush() {
    await new Promise<void>((done) => setTimeout(done, 0));
  }
  function mount(
    loader: (id: string, level: string, year: number, geometry?: boolean) => Promise<Dataset>,
    optional: {
      georesources?: () => Promise<Georesource[]>;
      georesource?: (id: string) => Promise<Georesource>;
    } = {},
    catalog: Indicator[] = indicators
  ) {
    TestBed.configureTestingModule({
      imports: [TopicView],
      providers: [
        { provide: InstallationDefaults, useValue: { spatialLevel: async () => null } },
        { provide: EnvConfig, useValue: { dataSource: 'Testdaten' } },
      ],
    }).overrideComponent(TopicView, {
      set: { imports: [NgTemplateOutlet, MapChoices, DatasetStub], schemas: [NO_ERRORS_SCHEMA] },
    });
    const fixture = TestBed.createComponent(TopicView);
    const data = {
      indicators: jest.fn(async () => catalog),
      spatialLevels: async () => levels,
      dataset: jest.fn(loader),
      georesources: async () => [],
      ...optional,
    };
    fixture.componentRef.setInput('view', view);
    fixture.componentRef.setInput('data', data);
    fixture.detectChanges();
    return { fixture, data, root: fixture.nativeElement as HTMLElement };
  }

  it('lädt die gemerkte Ebene in Leseransichten und die Vorgabe in der Redaktionsvorschau', async () => {
    localStorage.setItem('kommonitor-kompakt.spatial-level', 'Ebene B');
    const { fixture, root, data } = mount(async (id, level) => dataset(id, level));
    await flush();
    fixture.detectChanges();
    expect(data.dataset).toHaveBeenCalledWith('lead', 'b', 2025, true);
    expect(root.querySelector('.level-notice')).toBeNull();

    fixture.componentRef.setInput('preview', true);
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
    expect(data.dataset).toHaveBeenLastCalledWith('lead', 'a', 2025, true);
    root
      .querySelector<HTMLInputElement>('input[value="Ebene A"]')!
      .dispatchEvent(new Event('change'));
    expect(localStorage.getItem('kommonitor-kompakt.spatial-level')).toBe('Ebene B');
  });

  it('never requests a catalog level that the lead indicator no longer supports', async () => {
    const { fixture, data, root } = mount(
      async (id, level) => dataset(id, level),
      {},
      indicators.map((item) => ({ ...item, spatialLevels: ['Ebene B'] }))
    );
    await flush();
    fixture.detectChanges();
    expect(data.dataset).toHaveBeenCalledWith('lead', 'b', 2025, true);
    expect(data.dataset).not.toHaveBeenCalledWith('lead', 'a', 2025, true);
    expect(root.querySelector('.level-notice')?.textContent).toContain('Ebene B');
  });

  it('reserviert das gespeicherte Raster während der echten Anfrage und entfernt Shimmer nach Erfolg', async () => {
    const pending = deferred<Dataset>();
    const { fixture, data, root } = mount(() => pending.promise);
    fixture.componentRef.setInput('blockLayout', [
      { id: 'map', visible: true, width: 8 },
      { id: 'glance', visible: true, width: 4 },
      ...(['comparison', 'trend', 'interpretation', 'media'] as const).map((id) => ({
        id,
        visible: false,
        width: 12 as const,
      })),
    ]);
    fixture.detectChanges();
    await flush();
    expect(root.querySelector('article')?.getAttribute('aria-busy')).toBe('true');
    expect(root.querySelector('.loading-layout')).not.toBeNull();
    expect(root.querySelectorAll('.loading-layout [data-loading-block]')).toHaveLength(2);
    expect(root.querySelector('app-map')).toBeNull();
    expect(data.dataset).toHaveBeenCalledTimes(1);
    pending.resolve(dataset());
    await flush();
    fixture.detectChanges();
    expect(root.querySelector('.loading-layout')).toBeNull();
    expect(root.querySelector('app-map')).not.toBeNull();
    expect(root.querySelector('article')?.getAttribute('aria-busy')).toBe('false');
    expect(data.dataset).toHaveBeenCalledTimes(1);
  });

  it('reserviert auch leere Medien und Einordnung im vollständigen gespeicherten Laderaster', async () => {
    const pending = deferred<Dataset>();
    const { fixture, root } = mount(() => pending.promise);
    fixture.componentRef.setInput('view', {
      ...view,
      media: undefined,
      interpretation: '',
      caveat: '',
    });
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
    expect(
      [...root.querySelectorAll('[data-loading-block]')].map((cell) =>
        cell.getAttribute('data-loading-block')
      )
    ).toEqual(['map', 'glance', 'comparison', 'trend', 'interpretation', 'media']);
    pending.resolve(dataset());
    await flush();
    fixture.detectChanges();
    expect(root.querySelector('.loading-layout')).toBeNull();
    expect(root.querySelectorAll('[data-content-block]')).toHaveLength(6);
  });

  it('erhält beim Raumebenenwechsel die Karte und eine feste Statuszeile bis zur atomaren Übernahme', async () => {
    const pending = deferred<Dataset>();
    const { fixture, root } = mount(async (id, level) =>
      level === 'b' ? pending.promise : dataset(id, level)
    );
    await flush();
    fixture.detectChanges();
    const map = root.querySelector('app-map');
    const status = root.querySelector('.spatial-refresh-status');
    expect(status).not.toBeNull();
    root
      .querySelector<HTMLInputElement>('input[value="Ebene B"]')!
      .dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
    expect(root.querySelector('app-map')).toBe(map);
    expect(root.querySelector('.spatial-refresh-status')).toBe(status);
    expect(status?.textContent).toContain('Neue Raumebene');
    expect(root.querySelector('.loading-layout')).toBeNull();
    pending.resolve(dataset('lead', 'b'));
    await flush();
    fixture.detectChanges();
    expect(root.querySelector('app-map')).toBe(map);
    expect(status?.textContent?.trim()).toBe('');
  });

  it('zeigt bei Themenwechsel keine alten Daten und beendet Shimmer bei Fehlern', async () => {
    const pending = deferred<Dataset>();
    let next = false;
    const { fixture, root } = mount(async () => (next ? pending.promise : dataset()));
    await flush();
    fixture.detectChanges();
    expect(root.querySelector('app-map')).not.toBeNull();
    next = true;
    fixture.componentRef.setInput('view', { ...view, id: 'anderes-thema', question: 'Neue Frage' });
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
    expect(root.querySelector('app-map')).toBeNull();
    expect(root.querySelector('.loading-layout')).not.toBeNull();
    pending.reject(new Error('Kein Zugriff'));
    await flush();
    fixture.detectChanges();
    expect(root.querySelector('.loading-layout')).toBeNull();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('Kein Zugriff');
  });

  it('beendet den Karten-Shimmer bei fehlgeschlagener Begleitergeometrie', async () => {
    const pending = deferred<Dataset>();
    const { fixture, root } = mount(async (id, level, _year, geometry) =>
      id === 'companion' && geometry ? pending.promise : dataset(id, level)
    );
    fixture.componentRef.setInput('view', {
      ...view,
      companionIndicators: ['companion'],
      companionIndicatorIds: ['companion'],
    });
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
    const choose = root.querySelectorAll<HTMLInputElement>('input[name="indikator"]')[1];
    choose.dispatchEvent(new Event('change'));
    await flush();
    fixture.detectChanges();
    expect(root.querySelector('.map-loading')).not.toBeNull();
    pending.reject(new Error('Keine Geometrie'));
    await flush();
    fixture.detectChanges();
    expect(root.querySelector('.map-loading')).toBeNull();
    expect(root.querySelector('.map-unavailable')?.textContent).toContain('nicht verfügbar');
    expect(root.querySelector('app-ranking')).not.toBeNull();
    root
      .querySelector<HTMLInputElement>('input[name="indikator"]')!
      .dispatchEvent(new Event('change'));
    await flush();
    fixture.detectChanges();
    expect(root.querySelector('app-map')).not.toBeNull();
    expect(root.querySelector('.map-unavailable')).toBeNull();
  });
  it('beendet den Shimmer auch bei Geometriefehlern des gewählten Begleiters nach Raumebenenwechsel', async () => {
    const pending = deferred<Dataset>();
    const { fixture, root } = mount(async (id, level, _year, geometry) =>
      id === 'companion' && level === 'b' && geometry ? pending.promise : dataset(id, level)
    );
    fixture.componentRef.setInput('view', {
      ...view,
      companionIndicators: ['companion'],
      companionIndicatorIds: ['companion'],
    });
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
    root
      .querySelectorAll<HTMLInputElement>('input[name="indikator"]')[1]
      .dispatchEvent(new Event('change'));
    await flush();
    fixture.detectChanges();
    const previousMap = root.querySelector('app-map');
    expect(previousMap).not.toBeNull();
    root
      .querySelector<HTMLInputElement>('input[value="Ebene B"]')!
      .dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
    expect(root.querySelector('app-map')).toBe(previousMap);
    expect(root.querySelector('article')?.getAttribute('aria-busy')).toBe('true');
    pending.reject(new Error('Neue Geometrie fehlt'));
    await flush();
    fixture.detectChanges();
    expect(root.querySelector('article')?.getAttribute('aria-busy')).toBe('false');
    expect(root.querySelector('.map-loading')).toBeNull();
    expect(root.querySelector('.map-unavailable')?.textContent).toContain('nicht verfügbar');
    expect(root.querySelector('app-ranking')).not.toBeNull();
  });
  it.each(['detail', 'list'])(
    'F09 erhält Hauptdaten bei Standortfehler %s und zeigt einen Hinweis',
    async (failure) => {
      const place: Georesource = {
        id: 'ok',
        name: 'Gesunder Standort',
        description: '',
        places: [],
      };
      const { fixture, root } = mount(async () => dataset(), {
        georesources: async () => {
          if (failure === 'list') throw new Error('Internes Detail');
          return [place, { ...place, id: 'bad', name: 'Defekter Standort' }];
        },
        georesource: async (id) => {
          if (id === 'bad') throw new Error('Internes Detail');
          return place;
        },
      });
      fixture.componentRef.setInput('view', {
        ...view,
        georesources: ['Defekter Standort', 'Gesunder Standort'],
      });
      fixture.detectChanges();
      await flush();
      fixture.detectChanges();
      expect(root.querySelector('app-map')).not.toBeNull();
      expect(root.querySelector('app-ranking')).not.toBeNull();
      expect(root.querySelector('.places-unavailable')?.textContent).toContain('Standorte');
      expect(root.querySelector('.places-unavailable')?.textContent).toContain('Defekter Standort');
      expect(root.textContent).not.toContain('Internes Detail');
      if (failure === 'detail')
        expect(
          (fixture.componentInstance as unknown as { places: () => Georesource[] }).places()
        ).toEqual([place]);
      fixture.componentRef.setInput('view', { ...view, georesources: [] });
      fixture.detectChanges();
      await flush();
      fixture.detectChanges();
      expect(root.querySelector('.places-unavailable')).toBeNull();
      expect(root.querySelector('app-map')).not.toBeNull();
    }
  );
});
