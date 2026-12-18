import { By } from '@angular/platform-browser';
import { Ranking } from 'app/components/ranking/ranking.component';
import { Series } from 'app/components/timeseries/timeseries.component';
import { TestBed } from '@angular/core/testing';
import type { Dataset } from 'app/models/domain.models';
import { VIEWS } from 'app/components/topic-view/testing/topic-views.data';
import { EditorBlockPreview } from './editor-block-preview.component';
import { EnvConfig } from 'app/services/env-config/env-config.service';
import { installationDesign } from 'app/services/env-config/installation-design';

describe('Data-capable block preview', () => {
  it('shows up to five real native metric tiles and no invented numbers', () => {
    TestBed.configureTestingModule({ imports: [EditorBlockPreview] });
    const fixture = TestBed.createComponent(EditorBlockPreview);
    fixture.componentRef.setInput('block', 'glance');
    fixture.componentRef.setInput('view', VIEWS[0]);
    fixture.componentRef.setInput('year', 2025);
    const data: Dataset = {
      indicator: {
        id: 'lead',
        name: 'Testindikator',
        source: 'Quelle der Kennzahlen',
        decimals: 1,
        unit: '%',
        interpretation: '',
        spatialLevels: ['Stadtteile'],
        years: [2020, 2025],
      },
      spatialLevel: { id: 'level', name: 'Stadtteile' },
      rows: [10, 20, 30].map((value, index) => ({
        area: { id: String(index), name: `Testgebiet ${index + 1}` },
        values: [
          { year: 2020, value: value - 2 },
          { year: 2025, value },
        ],
      })),
    };
    fixture.componentRef.setInput('dataset', data);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelectorAll('app-metric-tile')).toHaveLength(5);
    const hints = Array.from(host.querySelectorAll('app-metric-tile .trigger'));
    expect(hints).toHaveLength(5);
    expect(new Set(hints.map((hint) => hint.getAttribute('popovertarget'))).size).toBe(5);
    expect(host.querySelector('app-metric-tile [popover] dd')?.textContent).toBe(
      'Quelle der Kennzahlen'
    );
    expect([...host.querySelectorAll('.number-big')].map((e) => e.textContent?.trim())).toEqual([
      '30,0',
      '10,0',
      '20,0',
      '1',
      '2,0',
    ]);
    expect(host.textContent).toContain('Ungewichteter Mittelwert');
    fixture.componentRef.setInput('dataset', {
      ...data,
      indicator: { ...data.indicator, categories: [{ value: 1, label: 'Stufe' }] },
    });
    fixture.detectChanges();
    expect(host.querySelectorAll('app-metric-tile')).toHaveLength(0);
  });
  it('uses the original map and legend for the canvas and only the status for missing data', () => {
    TestBed.configureTestingModule({ imports: [EditorBlockPreview] });
    const fixture = TestBed.createComponent(EditorBlockPreview);
    fixture.componentRef.setInput('block', 'map');
    fixture.componentRef.setInput('view', VIEWS[0]);
    fixture.componentRef.setInput('fullMap', true);
    fixture.componentRef.setInput('year', 2025);
    fixture.componentRef.setInput('status', 'Daten werden geladen.');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Daten werden geladen.');
    expect(fixture.nativeElement.querySelector('app-map')).toBeNull();
    fixture.componentRef.setInput('dataset', {
      indicator: {
        id: 'i',
        name: 'Originalkarte',
        method: 'Berechnung der Flächen',
        unit: '%',
        decimals: 1,
        years: [2025],
        spatialLevels: [],
        interpretation: '',
      },
      spatialLevel: { id: 'l', name: 'Testebene' },
      rows: [{ area: { id: 'a', name: 'Gebiet' }, values: [{ year: 2025, value: 10 }] }],
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-map .leaflet-container')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('app-map [popover] dd')?.textContent).toBe(
      'Berechnung der Flächen'
    );
    expect(fixture.nativeElement.querySelector('app-image-export')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-map .legend h4')?.textContent).toContain(
      'Legende'
    );
    expect(fixture.nativeElement.querySelector('app-map .reference')?.textContent).toContain(
      'Testebene, 2025'
    );
    expect(fixture.nativeElement.querySelector('svg[viewBox="0 0 240 140"]')).toBeNull();
    fixture.destroy();
  });

  it('renders the complete native comparison and resolved time series without a peak-area heuristic or export', () => {
    TestBed.configureTestingModule({ imports: [EditorBlockPreview] });
    const fixture = TestBed.createComponent(EditorBlockPreview);
    const data: Dataset = {
      indicator: {
        id: 'lead',
        name: 'Indikator',
        source: 'Quelle des Gebietsvergleichs',
        unit: '%',
        decimals: 1,
        years: [2020, 2025],
        spatialLevels: [],
        interpretation: '',
      },
      spatialLevel: { id: 'level', name: 'Gebiete' },
      rows: [10, 20, 30, 40].map((value, index) => ({
        area: { id: String(index), name: `Gebiet ${index}` },
        values: [
          { year: 2020, value: value - 2 },
          { year: 2025, value },
        ],
      })),
    };
    const source = {
      ...data,
      indicator: {
        ...data.indicator,
        id: 'trend',
        name: 'Zeitreihenindikator',
        source: 'Quelle der Zeitreihe',
      },
      rows: [data.rows[0]],
    };
    const charts = {
      view: VIEWS[0],
      comparison: data,
      year: 2025,
      status: '',
      trend: { dataset: source, areaId: '0', label: 'Bewusst gewählte Quelle' },
    };
    fixture.componentRef.setInput('view', VIEWS[0]);
    fixture.componentRef.setInput('dataset', data);
    fixture.componentRef.setInput('nativeCharts', true);
    fixture.componentRef.setInput('charts', charts);
    fixture.componentRef.setInput('block', 'comparison');
    fixture.detectChanges();
    const ranking = fixture.debugElement.query(By.directive(Ranking)).componentInstance as Ranking;
    expect(ranking.dataset()).toBe(data);
    expect(fixture.nativeElement.querySelector('app-ranking [popover] dd')?.textContent).toBe(
      'Quelle des Gebietsvergleichs'
    );
    expect(fixture.nativeElement.querySelectorAll('app-ranking .bar .row')).toHaveLength(4);
    expect(fixture.nativeElement.querySelector('app-image-export')).toBeNull();
    expect(fixture.nativeElement.querySelector('summary')?.textContent).toBe('Daten');
    fixture.componentRef.setInput('dataset', null);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-ranking')).not.toBeNull();
    fixture.componentRef.setInput('block', 'trend');
    fixture.detectChanges();
    const series = fixture.debugElement.query(By.directive(Series)).componentInstance as Series;
    expect(series.dataset()).toBe(source);
    expect(fixture.nativeElement.querySelector('app-timeseries [popover] dd')?.textContent).toBe(
      'Quelle der Zeitreihe'
    );
    expect(series.areaId()).toBe('0');
    expect(series.dataset().rows[0].values.map((value) => value.value)).toEqual([8, 10]);
    expect(fixture.nativeElement.textContent).toContain('Bewusst gewählte Quelle');
    expect(fixture.nativeElement.querySelector('app-image-export')).toBeNull();
    expect(fixture.nativeElement.querySelector('summary')?.textContent).toBe('Daten');
    fixture.componentRef.setInput('charts', {
      ...charts,
      trend: { label: '', message: 'Keine eindeutige Quelle zugeordnet.' },
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-timeseries')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Keine eindeutige Quelle zugeordnet.');
    fixture.componentRef.setInput('block', 'comparison');
    fixture.componentRef.setInput('charts', {
      ...charts,
      comparison: {
        ...data,
        indicator: { ...data.indicator, categories: [{ value: 10, label: 'Benannte Stufe' }] },
      },
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-ranking')?.textContent).toContain(
      'Benannte Stufe'
    );
  });

  it('explains effective overrides and keeps category names in the short preview', () => {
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
      imports: [EditorBlockPreview],
      providers: [{ provide: EnvConfig, useValue: { design } }],
    });
    const fixture = TestBed.createComponent(EditorBlockPreview);
    fixture.componentRef.setInput('block', 'map');
    fixture.componentRef.setInput('view', VIEWS[0]);
    fixture.componentRef.setInput('year', 2025);
    fixture.componentRef.setInput('dataset', {
      indicator: {
        id: 'i',
        name: 'Stufen',
        decimals: 1,
        unit: '',
        interpretation: '',
        spatialLevels: [],
        years: [2025],
        categories: [{ value: 1, label: 'Erste Stufe' }],
        defaultClassificationMapping: { colorBrewerSchemeName: 'OrRd' },
      },
      spatialLevel: { id: 'level', name: 'Stadtteile' },
      rows: [
        {
          area: {
            id: 'a',
            name: 'Gebiet',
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
          values: [{ year: 2025, value: 1 }],
        },
      ],
    } satisfies Dataset);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('path')!.getAttribute('fill')).toBe('#3182bd');
    expect(host.querySelector('title')!.textContent).toContain('Erste Stufe');
    expect(host.querySelector('svg')!.getAttribute('aria-label')).toContain('Installationsvorgabe');
    expect(host.querySelector('svg')!.getAttribute('aria-label')).toContain('Benannte Stufen');
    expect(host.textContent).not.toContain('Installationsvorgabe');
    fixture.destroy();
  });
  it.each(['Polygon', 'MultiPolygon'])(
    'renders large %s geometries without an argument limit',
    (type) => {
      const ring = Array.from({ length: 200_001 }, (_, index) => {
        const angle = (index * Math.PI * 2) / 200_000;
        return [7 + Math.cos(angle), 51 + Math.sin(angle)];
      });
      const dataset: Dataset = {
        indicator: {
          id: 'lead',
          name: 'Anteil',
          unit: '%',
          interpretation: '',
          decimals: 1,
          spatialLevels: ['Stadtteile'],
          years: [2025],
        },
        spatialLevel: { id: 'districts', name: 'Stadtteile' },
        rows: [
          {
            area: {
              id: 'large',
              name: 'Großes Gebiet',
              geometry: { type, coordinates: type === 'Polygon' ? [ring] : [[ring]] },
            },
            values: [{ year: 2025, value: 12 }],
          },
        ],
      };
      TestBed.configureTestingModule({ imports: [EditorBlockPreview] });
      const fixture = TestBed.createComponent(EditorBlockPreview);
      fixture.componentRef.setInput('block', 'map');
      fixture.componentRef.setInput('view', VIEWS[0]);
      fixture.componentRef.setInput('dataset', dataset);
      fixture.componentRef.setInput('year', 2025);

      expect(() => fixture.detectChanges()).not.toThrow();
      const path = (fixture.nativeElement as HTMLElement).querySelector('svg path');
      expect(path).not.toBeNull();
      const coordinates = path!.getAttribute('d')!;
      expect(coordinates.match(/L/g)).toHaveLength(200_000);
      expect(coordinates).not.toMatch(/NaN|Infinity/);
      expect(path!.textContent).toContain('Großes Gebiet');
    }
  );
});
