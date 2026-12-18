import { TestBed } from '@angular/core/testing';
import { MapView } from 'app/components/map/map.component';
import type { Dataset, Georesource } from 'app/models/domain.models';
import * as L from 'leaflet';
import { By } from '@angular/platform-browser';
import { ImageExport } from 'app/components/image-export/image-export.component';
import { Component, signal } from '@angular/core';
import { EnvConfig } from 'app/services/env-config/env-config.service';
import { installationDesign } from 'app/services/env-config/installation-design';
import * as imageExport from 'app/util/image-export';

const DATASET: Dataset = {
  indicator: {
    id: 'i1',
    name: 'Testindikator',
    unit: 'Prozent',
    interpretation: '',
    decimals: 1,
    spatialLevels: ['Test'],
    years: [2025],
  },
  spatialLevel: { id: 'r1', name: 'Test' },
  rows: [
    { area: { id: 'g1', name: 'Alpha' }, values: [{ year: 2025, value: 10 }] },
    { area: { id: 'g2', name: 'Beta' }, values: [{ year: 2025, value: 20 }] },
  ],
};

const ORT = (id: string, name: string): Georesource => ({
  id,
  name,
  description: '',
  places: [{ id: `${id}-1`, name: `${name} 1`, longitude: 7, latitude: 51.45, details: {} }],
});

@Component({
  imports: [MapView],
  template: `
    <app-map [dataset]="dataset" [year]="2025" [selectedAreaId]="selected() ? 'g1' : null">
      <button mapIndicatorChoice>Indikator wechseln</button>
      @if (selected()) {
        <section mapAreaDetails class="map-area-panel">
          <h3>Ausgewähltes Gebiet</h3>
          <button (click)="selected.set(false)">Gebietsauswahl zurücksetzen</button>
        </section>
      }
    </app-map>
  `,
})
class SelectedAreaHost {
  readonly dataset = DATASET;
  readonly selected = signal(false);
}

/**
 * Places can be toggled individually.
 *
 * Check georesource controls and the screen reader description. Leaflet handles map
 * rendering outside the scope of this test.
 */
describe('Map place visibility', () => {
  let viewport: { width: number; height: number };
  let width: jest.SpyInstance;
  let height: jest.SpyInstance;
  beforeEach(() => {
    viewport = { width: 640, height: 320 };
    width = jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (
      this: HTMLElement
    ) {
      return this.classList.contains('surface') ? viewport.width : 0;
    });
    height = jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (
      this: HTMLElement
    ) {
      return this.classList.contains('surface') ? viewport.height : 0;
    });
  });
  afterEach(() => {
    width.mockRestore();
    height.mockRestore();
  });

  it('places the indicator control after the map surface directly before the export', () => {
    const fixture = TestBed.createComponent(SelectedAreaHost);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const tools = root.querySelector('.map-data-tools')!;
    const choice = root.querySelector('[mapIndicatorChoice]')!;
    expect(tools.contains(choice)).toBe(true);
    expect(choice.nextElementSibling?.tagName.toLowerCase()).toBe('app-image-export');
    expect(
      root.querySelector('.surface')!.compareDocumentPosition(choice) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('fits initially hidden maps only once the surface is visible', () => {
    jest.useFakeTimers();
    let notify!: ResizeObserverCallback;
    const original = globalThis.ResizeObserver;
    globalThis.ResizeObserver = jest.fn().mockImplementation((callback) => {
      notify = callback;
      return { observe: jest.fn(), disconnect: jest.fn() };
    });
    const bounds = L.latLngBounds([51.3, 6.8], [51.6, 7.2]);
    const boundsSpy = jest.spyOn(L.GeoJSON.prototype, 'getBounds').mockReturnValue(bounds);
    const fit = jest.spyOn(L.Map.prototype, 'fitBounds');
    try {
      viewport = { width: 0, height: 0 };
      const fixture = karte([]);
      jest.advanceTimersByTime(400);
      expect(fit).not.toHaveBeenCalled();
      viewport = { width: 320, height: 280 };
      notify([], {} as ResizeObserver);
      jest.advanceTimersByTime(20);
      const map = fixture.componentInstance['leaflet']!;
      expect(fit).toHaveBeenCalledTimes(1);
      expect(map.getBounds().contains(bounds)).toBe(true);
      expect(map.getZoom()).toBe(map.getBoundsZoom(bounds, false, L.point(24, 24)));
      fixture.destroy();
    } finally {
      boundsSpy.mockRestore();
      fit.mockRestore();
      globalThis.ResizeObserver = original;
      jest.useRealTimers();
    }
  });

  it('preserves the geographic center and user zoom across repeated width changes', () => {
    jest.useFakeTimers();
    let notify!: ResizeObserverCallback;
    const original = globalThis.ResizeObserver;
    globalThis.ResizeObserver = jest.fn().mockImplementation((callback) => {
      notify = callback;
      return { observe: jest.fn(), disconnect: jest.fn() };
    });
    try {
      const fixture = karte([]);
      jest.advanceTimersByTime(400);
      const map = fixture.componentInstance['leaflet']!;
      const center = L.latLng(51.46, 7.1);
      map.setView(center, 13, { animate: false });
      for (const nextWidth of [272, 640, 480, 960, 272, 640]) {
        viewport = { width: nextWidth, height: 280 };
        notify([], {} as ResizeObserver);
        jest.advanceTimersByTime(20);
        expect(map.getZoom()).toBe(13);
        expect(map.project(map.getCenter()).distanceTo(map.project(center))).toBeLessThanOrEqual(1);
      }
      fixture.destroy();
    } finally {
      globalThis.ResizeObserver = original;
      jest.useRealTimers();
    }
  });

  it('uses runtime overrides for the polygon, legend and PNG with the correct source', async () => {
    const svg = jest.replaceProperty(L.Browser, 'svg', true);
    const canvas = document.createElement('canvas');
    const mapImage = jest.spyOn(imageExport, 'mapImage').mockResolvedValue(canvas);
    const caption = jest.spyOn(imageExport, 'captionedImage').mockReturnValue(canvas);
    try {
      const design = installationDesign({
        maps: {
          override: {
            colorBrewerSchemeName: 'Blues',
            classificationMethod: 'EQUAL_INTERVAL',
            numClasses: 5,
          },
        },
      });
      TestBed.configureTestingModule({
        imports: [MapView],
        providers: [{ provide: EnvConfig, useValue: { design } }],
      });
      const fixture = TestBed.createComponent(MapView);
      fixture.componentRef.setInput('dataset', {
        ...DATASET,
        indicator: {
          ...DATASET.indicator,
          defaultClassificationMapping: {
            colorBrewerSchemeName: 'OrRd',
            classificationMethod: 'QUANTILE',
            numClasses: 3,
          },
        },
        rows: [0, 1, 2, 3, 20].map((value, index) => ({
          area: {
            id: String(index),
            name: 'Gebiet ' + index,
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [7, 51],
                  [7.1, 51],
                  [7, 51.1],
                  [7, 51],
                ],
              ],
            },
          },
          values: [{ year: 2025, value }],
        })),
      } satisfies Dataset);
      fixture.componentRef.setInput('year', 2025);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      expect(host.querySelector('path.leaflet-interactive')!.getAttribute('fill')).toBe('#eff3ff');
      expect(
        Array.from(host.querySelectorAll('.legend-rows .count')).map((e) => e.textContent?.trim())
      ).toEqual(['4 Gebiete', '0 Gebiete', '0 Gebiete', '0 Gebiete', '1 Gebiete']);
      expect(host.textContent).toContain('Installationsvorgabe');
      expect(host.querySelector('[data-classification-fallback]')).toBeNull();
      const exporter = fixture.debugElement.query(By.directive(ImageExport))
        .componentInstance as ImageExport;
      await exporter.capture()(() => true);
      expect(caption).toHaveBeenCalledWith(
        canvas,
        expect.objectContaining({
          context: expect.stringContaining('Installationsvorgabe'),
          legend: expect.arrayContaining([
            { text: '0,0 bis unter 4,0 (4 Gebiete)', colour: '#eff3ff' },
            { text: '16,0 bis 20,0 (1 Gebiete)', colour: '#08519c' },
          ]),
        }),
        expect.objectContaining({
          maps: expect.objectContaining({ override: expect.objectContaining({ numClasses: 5 }) }),
        }),
        undefined
      );
      fixture.destroy();
    } finally {
      svg.restore();
      mapImage.mockRestore();
      caption.mockRestore();
    }
  });
  it('keeps the export as the last content after the optional area panel', () => {
    const fixture = TestBed.createComponent(SelectedAreaHost);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const map = host.querySelector('.map')!;
    const tools = host.querySelector('.map-data-tools')!;
    const exporter = fixture.debugElement.query(By.directive(ImageExport)).componentInstance;
    expect(map.lastElementChild).toBe(tools);
    expect(host.querySelector('.map-area-panel')).toBeNull();
    fixture.componentInstance.selected.set(true);
    fixture.detectChanges();
    expect(tools.previousElementSibling).toBe(host.querySelector('.map-area-panel'));
    expect(map.lastElementChild).toBe(tools);
    expect(host.querySelectorAll('app-image-export')).toHaveLength(1);
    expect(fixture.debugElement.query(By.directive(ImageExport)).componentInstance).toBe(exporter);
    host.querySelector<HTMLButtonElement>('.map-area-panel button')!.click();
    fixture.detectChanges();
    expect(host.querySelector('.map-area-panel')).toBeNull();
    expect(map.lastElementChild).toBe(tools);
    expect(fixture.debugElement.query(By.directive(ImageExport)).componentInstance).toBe(exporter);
    fixture.destroy();
  });
  it('groups legend rows and usable data access separately', () => {
    const fixture = karte([]);
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('.map-legend-group .legend-rows .field')).not.toBeNull();
    expect(host.querySelector('.map-legend-group .legend-rows .spread')).not.toBeNull();
    expect(host.querySelector('.map-legend-group .legend-rows .count')).not.toBeNull();
    const tools = host.querySelector<HTMLElement>('.map-data-tools')!;
    expect(tools.tagName).toBe('DIV');
    expect(tools.querySelector('summary')).toBeNull();
    expect(tools.querySelector('details')).toBeNull();
    expect(host.querySelector('table')).toBeNull();
    expect(tools.querySelector('.caveat')).not.toBeNull();
    expect(host.querySelector('.map-data-tools app-image-export')).not.toBeNull();
    fixture.destroy();
  });
  it('discards the PNG export state when the selected polygon outline changes', () => {
    const fixture = karte([]);
    const exporter = fixture.debugElement.query(By.directive(ImageExport))
      .componentInstance as ImageExport;
    const before = exporter.state()();
    const current = () => exporter.state()() === before;
    expect(current()).toBe(true);
    fixture.componentRef.setInput('selectedAreaId', 'g1');
    fixture.detectChanges();
    expect(current()).toBe(false);
    fixture.destroy();
  });

  it('selects real area IDs by mouse and keyboard without rebuilding the layer', () => {
    const svg = jest.replaceProperty(L.Browser, 'svg', true);
    try {
      const fixture = karte([]);
      const geometry: GeoJSON.Polygon = {
        type: 'Polygon',
        coordinates: [
          [
            [6.9, 51.4],
            [7.1, 51.4],
            [7, 51.6],
            [6.9, 51.4],
          ],
        ],
      };
      fixture.componentRef.setInput('dataset', {
        ...DATASET,
        rows: [{ ...DATASET.rows[0], area: { id: 'echtes-gebiet', name: 'Alpha', geometry } }],
      });
      const selected = jest.fn();
      fixture.componentInstance.areaSelected.subscribe(selected);
      fixture.detectChanges();
      const path: SVGPathElement = fixture.nativeElement.querySelector('path.leaflet-interactive');
      expect(path).not.toBeNull();
      expect(path.getAttribute('tabindex')).toBe('0');
      expect(path.getAttribute('role')).toBe('button');
      expect(path.getAttribute('aria-label')).toContain('Alpha');
      path.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      for (const key of ['Enter', ' ']) {
        const event = new KeyboardEvent('keydown', { key, cancelable: true });
        path.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
      }
      expect(selected.mock.calls).toEqual([
        ['echtes-gebiet'],
        ['echtes-gebiet'],
        ['echtes-gebiet'],
      ]);
      expect(geometry.coordinates[0]).toHaveLength(4);
      fixture.componentRef.setInput('selectedAreaId', 'echtes-gebiet');
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('path.leaflet-interactive')).toBe(path);
      expect(path.getAttribute('aria-pressed')).toBe('true');
      expect(path.getAttribute('stroke-width')).toBe('3');
      fixture.componentRef.setInput('selectedAreaId', null);
      fixture.detectChanges();
      expect(path.getAttribute('aria-pressed')).toBe('false');
      expect(path.getAttribute('stroke-width')).toBe('1');
      fixture.destroy();
    } finally {
      svg.restore();
    }
  });

  it('opens the actual area bounds directly without a fixed intermediate view', () => {
    const bounds = L.latLngBounds([51.3, 6.8], [51.6, 7.2]);
    const boundsSpy = jest.spyOn(L.GeoJSON.prototype, 'getBounds').mockReturnValue(bounds);
    const viewSpy = jest.spyOn(L.Map.prototype, 'setView');
    const fitSpy = jest.spyOn(L.Map.prototype, 'fitBounds');
    try {
      const fixture = karte([]);
      expect(fitSpy).toHaveBeenCalledTimes(1);
      expect(fitSpy).toHaveBeenCalledWith(bounds, { padding: [12, 12], animate: false });
      expect(
        viewSpy.mock.calls.some(
          ([center]) => Array.isArray(center) && center[0] === 51.45 && center[1] === 7
        )
      ).toBe(false);
      fixture.destroy();
    } finally {
      boundsSpy.mockRestore();
      viewSpy.mockRestore();
      fitSpy.mockRestore();
    }
  });

  it('observes width changes without resetting zoom and cleans up the observer and scheduled frame', () => {
    jest.useFakeTimers();
    let notify!: ResizeObserverCallback;
    const observe = jest.fn();
    const disconnect = jest.fn();
    const original = globalThis.ResizeObserver;
    globalThis.ResizeObserver = jest.fn().mockImplementation((callback) => {
      notify = callback;
      return { observe, disconnect };
    });
    const resize = jest.spyOn(L.Map.prototype, 'invalidateSize');
    const fit = jest.spyOn(L.Map.prototype, 'fitBounds');
    try {
      const fixture = karte([]);
      jest.advanceTimersByTime(400);
      resize.mockClear();
      fit.mockClear();
      expect(observe).toHaveBeenCalledWith(fixture.nativeElement.querySelector('.surface'));
      notify([], {} as ResizeObserver);
      notify([], {} as ResizeObserver);
      jest.advanceTimersByTime(20);
      expect(resize).toHaveBeenCalledTimes(1);
      expect(resize).toHaveBeenLastCalledWith({ pan: true, animate: false });
      expect(fit).not.toHaveBeenCalled();
      notify([], {} as ResizeObserver);
      fixture.destroy();
      resize.mockClear();
      jest.advanceTimersByTime(400);
      expect(disconnect).toHaveBeenCalledTimes(1);
      expect(resize).not.toHaveBeenCalled();
    } finally {
      globalThis.ResizeObserver = original;
      resize.mockRestore();
      fit.mockRestore();
      jest.useRealTimers();
    }
  });

  it('does not reset the view when measuring the size later', () => {
    jest.useFakeTimers();
    const boundsSpy = jest
      .spyOn(L.GeoJSON.prototype, 'getBounds')
      .mockReturnValue(L.latLngBounds([51.3, 6.8], [51.6, 7.2]));
    const fitSpy = jest.spyOn(L.Map.prototype, 'fitBounds');
    const resizeSpy = jest.spyOn(L.Map.prototype, 'invalidateSize');
    try {
      const fixture = karte([]);
      jest.advanceTimersByTime(400);
      expect(fitSpy).toHaveBeenCalledTimes(1);
      expect(resizeSpy).toHaveBeenCalledWith({ pan: true, animate: false });
      fixture.componentRef.setInput('year', 2024);
      fixture.detectChanges();
      jest.advanceTimersByTime(400);
      expect(fitSpy).toHaveBeenCalledTimes(1);
      fixture.destroy();
    } finally {
      boundsSpy.mockRestore();
      fitSpy.mockRestore();
      resizeSpy.mockRestore();
      jest.useRealTimers();
    }
  });

  it('renders real coordinates as pin markers and treats place text as text', () => {
    const resource = ORT('a', '<img src=x onerror=alert(1)>');
    resource.places[0].details = { Adresse: '<script>unsafe</script>', anzahl_plaetze: '20' };
    const fixture = karte([resource]);
    const host: HTMLElement = fixture.nativeElement;
    host.querySelector<HTMLInputElement>('.place-switch input')!.click();
    fixture.detectChanges();
    const marker = host.querySelector<HTMLElement>('.leaflet-marker-icon');
    expect(marker).not.toBeNull();
    expect(marker!.querySelector('svg path')).not.toBeNull();
    expect(marker!.getAttribute('role')).toBe('button');
    marker!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    const tooltip = host.querySelector('.leaflet-tooltip');
    expect(tooltip?.textContent).toContain('<script>unsafe</script>');
    expect(tooltip?.querySelector('script, img')).toBeNull();
    expect(tooltip?.textContent).toContain('Anzahl Plätze: 20');
    marker!.click();
    const popup = host.querySelector('.leaflet-popup-content');
    expect(popup?.textContent).toContain('Anzahl Plätze: 20');
    expect(popup?.querySelector('script, img')).toBeNull();
    expect(host.querySelector('.place-details')?.textContent).toContain('Anzahl Plätze');
    expect(host.querySelector('.place-switch svg')).not.toBeNull();
  });
  function karte(orte: Georesource[]) {
    TestBed.configureTestingModule({ imports: [MapView] });
    const fixture = TestBed.createComponent(MapView);
    fixture.componentRef.setInput('dataset', DATASET);
    fixture.componentRef.setInput('year', 2025);
    fixture.componentRef.setInput('places', orte);
    fixture.detectChanges();
    return fixture;
  }

  it('shows no place initially', () => {
    const fixture = karte([ORT('a', 'Familienzentren'), ORT('b', 'Beratungsstellen')]);
    const kaesten: HTMLInputElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('.place-switch input')
    );
    expect(kaesten).toHaveLength(2);
    expect(kaesten.every((k) => !k.checked)).toBe(true);
    const tile: HTMLImageElement = fixture.nativeElement.querySelector('.leaflet-tile');
    expect(tile.crossOrigin).toBe('anonymous');
  });

  it('does not duplicate the area value table for measurements or categories', () => {
    const fixture = karte([]);
    expect(fixture.nativeElement.querySelector('table')).toBeNull();
    fixture.componentRef.setInput('dataset', {
      ...DATASET,
      indicator: { ...DATASET.indicator, categories: [{ value: 1, label: 'Hoher Bedarf' }] },
      rows: [
        { area: { id: 'a', name: 'Alpha' }, values: [{ year: 2025, value: 1 }] },
        { area: { id: 'b', name: 'Beta' }, values: [] },
      ],
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('table')).toBeNull();
    expect(fixture.nativeElement.querySelector('.caveat').textContent).toContain(
      'Dieser Indikator misst nicht, er sortiert.'
    );
    expect(fixture.nativeElement.querySelector('app-image-export')).not.toBeNull();
  });

  it('preserves list semantics and provides enabled place details without a tooltip', () => {
    const resource = ORT('a', 'Familienzentren');
    resource.places[0].details = { Adresse: 'Hauptstraße 1', Kapazität: '20 Plätze' };
    const fixture = karte([resource]);
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('.places')?.getAttribute('role')).not.toBe('group');
    expect(host.querySelector('.place-details')).toBeNull();
    host.querySelector<HTMLInputElement>('.place-switch input')!.click();
    fixture.detectChanges();
    expect(host.querySelector('.place-details')?.textContent).toContain('Hauptstraße 1');
    expect(host.querySelector('.place-details')?.textContent).toContain('20 Plätze');
  });

  it('shows and hides a place when clicked', () => {
    const fixture = karte([ORT('a', 'Familienzentren')]);
    const kasten: HTMLInputElement = fixture.nativeElement.querySelector('.place-switch input');

    kasten.click();
    fixture.detectChanges();
    expect(kasten.checked).toBe(true);

    kasten.click();
    fixture.detectChanges();
    expect(kasten.checked).toBe(false);
  });

  it('mentions only visible places in the description', () => {
    const fixture = karte([ORT('a', 'Familienzentren'), ORT('b', 'Beratungsstellen')]);
    const flaeche = () =>
      fixture.nativeElement.querySelector('.surface').getAttribute('aria-label');

    expect(flaeche()).not.toContain('Familienzentren');

    fixture.nativeElement.querySelector('.place-switch input').click();
    fixture.detectChanges();

    expect(flaeche()).toContain('Familienzentren');
    expect(flaeche()).not.toContain('Beratungsstellen');
  });
});
