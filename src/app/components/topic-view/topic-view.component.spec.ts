import type { PreviewChartData } from 'app/util/preview-chart-data';
import essenTopics from 'app/util/essen-topics.fixture.json';
import { Auth } from 'app/services/auth/auth.service';
import { TestBed } from '@angular/core/testing';
import { NgTemplateOutlet } from '@angular/common';
import { TopicView } from './topic-view.component';
import { VIEWS } from './topic-views.data';
import { InstallationDefaults } from 'app/services/installation-defaults/installation-defaults.service';
import { EnvConfig } from 'app/services/env-config/env-config.service';
import type { Dataset, Indicator, Measurement } from 'app/models/domain.models';
import { Component, Directive, input, NO_ERRORS_SCHEMA, signal } from '@angular/core';
import type { TopicView as TopicViewModel } from 'app/models/topic-view.models';
import type { DataManagement } from 'app/services/data-management/data-management.service';
import { DataBasis } from 'app/components/data-basis/data-basis.component';
import { MapChoices } from 'app/components/map-choices/map-choices.component';
import { normalizeBlockLayout, type PreviewBlock } from 'app/util/preview-block-layout';
import { TopicMedia } from 'app/components/topic-media/topic-media.component';
import { MetricTile } from 'app/components/metric-tile/metric-tile.component';
import {
  MapStructurePreview,
  RankingStructurePreview,
  SeriesStructurePreview,
} from './data-structure-preview.component';

/** Consume dataset bindings without starting Leaflet or charts in this integration test. */
// eslint-disable-next-line @angular-eslint/directive-selector -- Test double for existing component selectors.
@Directive({ selector: 'app-map, app-ranking, app-timeseries' })
class DatasetViewStub {
  readonly dataset = input<Dataset>();
}

@Component({
  imports: [TopicView],
  template: `
    <app-topic-view [view]="view()" [data]="data()">
      <a topicNavigation href="/">Back to topics</a>
      <a topicEditAction href="/redaktion">Edit topic</a>
    </app-topic-view>
  `,
})
class TopicToolbarHost {
  readonly view = input.required<TopicViewModel>();
  readonly data = input.required<DataManagement>();
}

afterEach(() => localStorage.removeItem('kommonitor-kompakt.spatial-level'));

describe('Geordnete Vorschau mit unveränderlichen Rahmensektionen', () => {
  async function setup(
    overrides: Partial<TopicViewModel> = {},
    value: number | null = 20,
    sourceValues?: Measurement[]
  ) {
    const indicator: Indicator = {
      id: 'lead',
      topicId: essenTopics[0]!.children[0]!.id,
      name: 'Anteil',
      unit: '%',
      interpretation: '',
      decimals: 1,
      years: [2024, 2025],
      spatialLevels: ['Stadtteile'],
      method: 'A geteilt durch B',
      regionalReferenceValues: [{ referenceDate: '2025-01-01', regionalAverage: 20 }],
    };
    TestBed.configureTestingModule({
      imports: [TopicView, TopicToolbarHost],
      providers: [
        { provide: InstallationDefaults, useValue: { spatialLevel: async () => null } },
        { provide: EnvConfig, useValue: { dataSource: 'Testdaten' } },
      ],
    })
      .overrideComponent(TopicView, {
        set: {
          imports: [
            NgTemplateOutlet,
            DatasetViewStub,
            TopicMedia,
            DataBasis,
            MapChoices,
            MetricTile,
            MapStructurePreview,
            RankingStructurePreview,
            SeriesStructurePreview,
          ],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .overrideComponent(DataBasis, {
        set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
      });
    const fixture = TestBed.createComponent(TopicView);
    fixture.componentRef.setInput('view', {
      ...VIEWS[0],
      leadIndicator: indicator.name,
      leadIndicatorId: 'lead',
      companionIndicators: [],
      georesources: [],
      spatialLevel: 'Stadtteile',
      year: 2025,
      media: { source: 'https://example.org/image.jpg', altText: 'Bild', caption: 'Hintergrund' },
      timeSeriesSource: {
        kind: 'regional-reference',
        indicatorId: 'lead',
        field: 'regionalAverage',
        label: 'Gesamtstadt',
      },
      ...overrides,
    });
    fixture.componentRef.setInput('data', {
      topics: async () => essenTopics,
      indicators: async () => [indicator],
      spatialLevels: async () => [{ id: 'level', name: 'Stadtteile' }],
      dataset: async () => ({
        indicator,
        spatialLevel: { id: 'level', name: 'Stadtteile' },
        rows: [
          {
            area: { id: 'a', name: 'Gebiet A' },
            sourceValues,
            values: [
              { year: 2024, value: 10 },
              { year: 2025, value },
            ],
          },
        ],
      }),
      georesources: async () => [],
    });
    fixture.detectChanges();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('binds the data basis year to the actual request despite later measurements', async () => {
    const fixture = await setup({ year: 2024 }, null);
    const rows = (
      fixture.componentInstance as unknown as { dataBasis(): { year: number; areas: string }[] }
    ).dataBasis();
    expect(rows[0]).toMatchObject({ year: 2024, areas: '1 von 1' });
  });

  it('uses the visible indicator count in the accessible data basis button name', async () => {
    const fixture = await setup();
    const host: HTMLElement = fixture.nativeElement;
    const button = host.querySelector<HTMLButtonElement>('button.info')!;
    const visibleLabel = button.querySelector('span:not([aria-hidden])')!.textContent!.trim();

    expect(visibleLabel).toBe('1 Indikator');
    expect(button.getAttribute('aria-label') ?? visibleLabel).toContain(visibleLabel);
  });

  it('explains replacement of an unavailable saved spatial level', async () => {
    const fixture = await setup({ spatialLevel: 'Entfallen' });
    expect(fixture.nativeElement.querySelector('.level-notice')?.textContent).toContain(
      'Stadtteile'
    );
  });

  it('uses the API field for legacy views and respects a valid explicit field', async () => {
    const fixture = await setup({ topicField: 'Legacy free text' });
    expect(fixture.nativeElement.querySelector('.field')?.textContent).toBe('Bevölkerung');
    fixture.componentRef.setInput('view', {
      ...fixture.componentInstance.view(),
      topicField: 'Bildung',
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.field')?.textContent).toBe('Bildung');
  });

  it('übergibt die Gebietsdetails an den Inhaltsplatz vor dem Kartenexport', async () => {
    const fixture = await setup();
    const component = fixture.componentInstance as unknown as {
      selectArea(id: string | null): Promise<void>;
    };
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('.map-area-panel')).toBeNull();
    await component.selectArea('a');
    fixture.detectChanges();
    expect(host.querySelector('app-map > [mapAreaDetails] .label')?.textContent).toBe('Gebiet A');
    expect(host.querySelectorAll('.map-area-panel')).toHaveLength(1);
    host.querySelector<HTMLButtonElement>('.map-area-panel button')!.click();
    fixture.detectChanges();
    expect(host.querySelector('.map-area-panel')).toBeNull();
  });

  it('shows a selected API field without indicator and marks an unassigned preview field as placeholder', async () => {
    const fixture = await setup({
      topicField: 'Bildung',
      leadIndicator: '',
      leadIndicatorId: undefined,
    });
    fixture.componentRef.setInput('preview', true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.field')?.textContent).toBe('Bildung');
    fixture.componentRef.setInput('view', { ...fixture.componentInstance.view(), topicField: '' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.field.placeholder')?.textContent).toBe(
      'Hier erscheint das Themenfeld'
    );
  });

  it('updates header fields without hiding existing data from the preview', async () => {
    const fixture = await setup();
    const host: HTMLElement = fixture.nativeElement;
    fixture.componentRef.setInput('preview', true);
    fixture.componentRef.setInput('view', {
      ...fixture.componentInstance.view(),
      question: '',
      teaser: '',
      lifeSituations: [],
      ageCohorts: [],
    });
    fixture.detectChanges();
    expect(host.querySelector('h1')?.textContent).toContain('Hier erscheint Ihre Frage');
    expect(host.querySelector('.teaser')?.textContent).toContain(
      'Hier erscheint die Kurzbeschreibung'
    );
    expect(host.querySelector('app-map, app-ranking')).not.toBeNull();
    expect(host.querySelector('.shimmer')).toBeNull();
    fixture.componentRef.setInput('view', {
      ...fixture.componentInstance.view(),
      question: 'Neue Frage',
      teaser: 'Neue Beschreibung',
      lifeSituations: ['Pflege'],
      ageCohorts: ['Senioren'],
    });
    fixture.detectChanges();
    expect(host.querySelector('h1')?.textContent).toBe('Neue Frage');
    expect(host.querySelector('.teaser')?.textContent).toBe('Neue Beschreibung');
    expect([...host.querySelectorAll('.tags li')].map((node) => node.textContent)).toEqual([
      'Pflege',
      'Senioren',
    ]);
    fixture.detectChanges();
    expect(host.querySelector('app-map')).not.toBeNull();
  });

  it('shows a preview header with placeholders and updates text and tags without indicator data', async () => {
    const fixture = await setup({
      topicField: '',
      leadIndicator: '',
      leadIndicatorId: undefined,
      question: '',
      teaser: '',
      lifeSituations: [],
      ageCohorts: [],
      keyStatement: '',
      interpretation: '',
      caveat: '',
      media: undefined,
      timeSeriesSource: undefined,
    });
    fixture.componentRef.setInput('preview', true);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('article.preview .topic-header')).not.toBeNull();
    expect(host.querySelector('.field.placeholder')?.textContent).toBe(
      'Hier erscheint das Themenfeld'
    );
    expect(host.querySelector('h1.placeholder')?.textContent).toBe('Hier erscheint Ihre Frage');
    expect(host.querySelector('.teaser.placeholder')?.textContent).toContain(
      'Hier erscheint die Kurzbeschreibung'
    );
    expect(host.querySelector('.tags')).toBeNull();
    fixture.componentRef.setInput('view', {
      ...fixture.componentInstance.view(),
      topicField: 'Bildung',
      question: 'Welche Bildungsangebote gibt es?',
      teaser: 'Ein Überblick über die Bildungsangebote.',
      lifeSituations: ['Aufwachsen'],
      ageCohorts: ['Kinder'],
    });
    fixture.detectChanges();
    expect(host.querySelector('.field')?.textContent).toBe('Bildung');
    expect(host.querySelector('h1')?.textContent).toBe('Welche Bildungsangebote gibt es?');
    expect(host.querySelector('.teaser')?.textContent).toBe(
      'Ein Überblick über die Bildungsangebote.'
    );
    expect([...host.querySelectorAll('.tags li')].map((node) => node.textContent)).toEqual([
      'Aufwachsen',
      'Kinder',
    ]);
    expect(host.querySelector('.topic-header .placeholder')).toBeNull();
    expect(host.querySelector('.shimmer, app-data-basis')).toBeNull();
    expect(
      [...host.querySelectorAll('[data-preview-block]')].map((node) =>
        node.getAttribute('data-preview-block')
      )
    ).toEqual(['map', 'glance', 'comparison', 'trend']);
    expect(host.textContent).not.toContain('Wählen Sie einen Hauptindikator');
  });

  it('replaces draft structure with actual data blocks as soon as data is selected', async () => {
    const fixture = await setup({
      leadIndicator: '',
      leadIndicatorId: undefined,
      question: '',
      teaser: '',
      keyStatement: '',
      interpretation: '',
      caveat: '',
      media: undefined,
      timeSeriesSource: undefined,
    });
    fixture.componentRef.setInput('preview', true);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('.shimmer, app-data-basis')).toBeNull();
    expect(host.querySelector('[data-preview-block="map"]')).not.toBeNull();
    expect(host.querySelector('.key-statement .placeholder')?.textContent).toContain(
      'Hier erscheint die Kernaussage'
    );
    expect(host.querySelector('[data-preview-block="map"] h2')?.textContent).toBe(
      'Räumliche Verteilung'
    );
    expect(host.querySelector('app-map-structure .level-single')).not.toBeNull();
    expect(host.querySelector('app-map-structure .indicator-choice')).not.toBeNull();
    expect(host.querySelectorAll('app-map-structure .legend li')).toHaveLength(5);
    expect(host.querySelector('app-map-structure .surface')?.textContent).toContain(
      'Hier erscheint die räumliche Verteilung.'
    );
    expect(host.querySelector('app-map-structure .preview-disclosure')?.textContent).toBe(
      'Karte als PNG speichern, sobald Daten vorliegen.'
    );
    expect(host.querySelectorAll('app-map-structure .preview-disclosure')).toHaveLength(1);
    expect(host.querySelector('app-map-structure .map-area-panel')).toBeNull();
    expect(
      host.querySelector(
        'app-map-structure button, app-map-structure input, app-map-structure summary'
      )
    ).toBeNull();
    const tiles = [...host.querySelectorAll('[data-preview-block="glance"] app-metric-tile')];
    expect(tiles).toHaveLength(5);
    expect(tiles.map((tile) => tile.querySelector('.label')?.textContent)).toEqual([
      'Höchster Wert',
      'Niedrigster Wert',
      'Gebietsmittelwert',
      'Deutlich über dem Mittel',
      'Veränderung',
    ]);
    expect(tiles.map((tile) => tile.querySelector('.number-big')?.textContent)).toEqual([
      '—',
      '—',
      '—',
      '—',
      '—',
    ]);
    expect(tiles.map((tile) => tile.querySelector('.kind')?.textContent)).toEqual([
      'Gebiet mit höchstem Wert',
      'Gebiet mit niedrigstem Wert',
      'Ungewichteter Mittelwert der Gebiete',
      'Gebiete über dem Mittelwert',
      'Früherer Datenstand',
    ]);
    expect(host.querySelectorAll('[data-preview-block="glance"] .rating')).toHaveLength(1);
    expect(host.querySelector('[data-preview-block="glance"] .note')?.textContent).toContain(
      'mindestens ein Viertel'
    );
    expect(host.querySelector('[data-preview-block="glance"] .secondary')).toBeNull();
    expect(
      tiles.every(
        (tile) => tile.querySelector('.level-neutral.glance') && tile.querySelector('.kind')
      )
    ).toBe(true);
    expect(
      host.querySelector('[data-preview-block="glance"] .metrics-reference')?.textContent
    ).toContain('Raumebene und Datenstand');
    expect(
      host.querySelector(
        '[data-preview-block] .level-name, [data-preview-block] .series, [data-preview-block] .fill'
      )
    ).toBeNull();
    expect(host.querySelectorAll('app-ranking-structure .row')).toHaveLength(15);
    expect(host.querySelector('app-series-structure svg')?.getAttribute('viewBox')).toBe(
      '0 0 640 220'
    );
    expect(host.querySelector('h1')?.textContent).toContain('Hier erscheint Ihre Frage');
    expect(host.querySelector('.teaser')?.textContent).toContain(
      'Hier erscheint die Kurzbeschreibung'
    );
    fixture.componentRef.setInput('view', {
      ...fixture.componentInstance.view(),
      leadIndicator: 'Anteil',
      leadIndicatorId: 'lead',
    });
    fixture.detectChanges();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(host.querySelector('app-map')).not.toBeNull();
    expect(host.querySelector('.map-area-panel')).toBeNull();
    expect(host.querySelector('[data-content-block="map"] .metadata-link')).toBeNull();
    expect(host.querySelector('app-data-basis')).not.toBeNull();
    expect(host.querySelector('[data-preview-block]')).toBeNull();
    expect(host.querySelector('[data-content-block="glance"]')).not.toBeNull();
    expect(host.querySelector('[data-content-block="comparison"]')).not.toBeNull();
    fixture.componentRef.setInput('view', {
      ...fixture.componentInstance.view(),
      question: 'Zurück zur Frage',
    });
    fixture.detectChanges();
    expect(host.querySelector('app-map')).not.toBeNull();
  });

  it('shows only actually preselected companion sources as supporting empty tiles', async () => {
    const fixture = await setup({
      leadIndicator: '',
      leadIndicatorId: undefined,
      companionIndicators: ['Zusatzquelle'],
      companionIndicatorIds: ['unavailable'],
      keyStatement: '',
      interpretation: '',
      caveat: '',
      media: undefined,
      timeSeriesSource: undefined,
    });
    fixture.componentRef.setInput('preview', true);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const companions = host.querySelectorAll(
      '[data-preview-block="glance"] .secondary app-metric-tile'
    );
    expect(companions).toHaveLength(1);
    expect(companions[0]?.querySelector('.label')?.textContent).toBe('Zusatzquelle');
    expect(companions[0]?.querySelector('.number-big')?.textContent).toBe('—');
    expect(companions[0]?.querySelector('.rating')).toBeNull();
    fixture.componentRef.setInput('view', {
      ...fixture.componentInstance.view(),
      companionIndicators: [],
      companionIndicatorIds: [],
    });
    fixture.detectChanges();
    expect(host.querySelector('.secondary, .further')).toBeNull();
    fixture.componentRef.setInput('preview', false);
    fixture.detectChanges();
    expect(host.querySelector('.key-statement, [data-preview-block]')).toBeNull();
  });

  it('uses draft layout order and visibility without duplicating real text or media', async () => {
    const fixture = await setup({
      leadIndicator: '',
      leadIndicatorId: undefined,
      keyStatement: '',
      interpretation: 'Bereits vorhandene Einordnung',
      caveat: '',
      timeSeriesSource: undefined,
      layout: [
        { id: 'trend', visible: true, width: 12 },
        { id: 'map', visible: false },
        { id: 'glance', visible: true },
        { id: 'comparison', visible: false },
        { id: 'interpretation', visible: true },
        { id: 'media', visible: true },
      ],
    });
    fixture.componentRef.setInput('preview', true);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    expect(
      [...host.querySelectorAll('[data-layout-cell]')].map((node) =>
        node.getAttribute('data-layout-cell')
      )
    ).toEqual(['trend', 'glance', 'interpretation', 'media']);
    expect(host.querySelectorAll('[data-content-block="interpretation"]')).toHaveLength(1);
    expect(host.querySelectorAll('[data-content-block="media"]')).toHaveLength(1);
    expect(host.textContent).toContain('Bereits vorhandene Einordnung');
    expect(host.querySelector('[data-preview-block="map"], .shimmer')).toBeNull();
    fixture.componentRef.setInput('preview', false);
    fixture.detectChanges();
    expect(host.querySelector('[data-preview-block], .structure-note')).toBeNull();
    expect(host.querySelectorAll('[data-content-block="interpretation"]')).toHaveLength(1);
    expect(host.querySelectorAll('[data-content-block="media"]')).toHaveLength(1);
  });

  it('keeps blank cards with clear empty states and retains meaningful zero values', async () => {
    const fixture = await setup(
      {
        keyStatement: ' ',
        interpretation: ' ',
        caveat: ' ',
        media: { source: '', caption: '', altText: '' },
        timeSeriesSource: undefined,
      },
      0
    );
    const host: HTMLElement = fixture.nativeElement;
    expect(
      [...host.querySelectorAll('[data-layout-cell]')].map((node) =>
        node.getAttribute('data-layout-cell')
      )
    ).toEqual(['map', 'glance', 'comparison', 'trend', 'interpretation', 'media']);
    expect(host.querySelector('.key-statement')).toBeNull();
    expect(host.querySelector('app-metric-tile')).not.toBeNull();
    expect(host.querySelector('[data-content-block="interpretation"]')?.textContent).toContain(
      'keine redaktionelle Einordnung'
    );
    expect(host.querySelector('[data-content-block="media"]')?.textContent).toContain(
      'keine Hintergrundmedien'
    );
    expect(host.querySelector('[data-content-block="trend"]')?.textContent).toContain(
      'keine eindeutige Quelle'
    );
    expect(host.querySelector('app-topic-media')).toBeNull();
  });

  it('keeps data cards as empty states when the selected year has no values and keeps independent text', async () => {
    const fixture = await setup(
      {
        keyStatement: ' ',
        interpretation: 'Redaktioneller Text',
        caveat: '',
        media: undefined,
        timeSeriesSource: undefined,
      },
      null
    );
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('app-map, app-ranking, app-timeseries, app-metric-tile')).toBeNull();
    expect(host.querySelector('.data-selection app-map-choices')).not.toBeNull();
    expect(host.querySelector('.data-selection .metadata-link')).not.toBeNull();
    expect(
      [...host.querySelectorAll('[data-layout-cell]')].map((node) =>
        node.getAttribute('data-layout-cell')
      )
    ).toEqual(['map', 'glance', 'comparison', 'trend', 'interpretation', 'media']);
    expect(host.textContent).toContain('Redaktioneller Text');
  });

  it.each([
    { preview: false, noLead: false },
    { preview: true, noLead: false },
    { preview: false, noLead: true },
    { preview: true, noLead: true },
  ])(
    'retains all configured empty cards with preview=$preview and noLead=$noLead',
    async ({ preview, noLead }) => {
      const layout = normalizeBlockLayout()
        .reverse()
        .map((block, index) => ({
          ...block,
          width: ([4, 8, 6, 6, 4, 8] as const)[index]!,
        }));
      const fixture = await setup(
        {
          ...(noLead ? { leadIndicator: '', leadIndicatorId: undefined } : {}),
          interpretation: '',
          caveat: '',
          media: undefined,
          timeSeriesSource: undefined,
          companionIndicators: [],
          layout,
        },
        null
      );
      fixture.componentRef.setInput('preview', preview);
      fixture.detectChanges();
      const host: HTMLElement = fixture.nativeElement;
      const before = JSON.stringify(fixture.componentInstance.view());
      const cells = [...host.querySelectorAll<HTMLElement>('[data-layout-cell]')];
      expect(cells.map((cell) => cell.dataset['layoutCell'])).toEqual(
        layout.map((block) => block.id)
      );
      expect(cells.map((cell) => cell.style.getPropertyValue('--block-span'))).toEqual(
        layout.map((block) => String(block.width))
      );
      expect(cells.every((cell) => !!cell.querySelector('section h2'))).toBe(true);
      expect(cells.every((cell) => !!cell.querySelector('section')?.textContent?.trim())).toBe(
        true
      );
      expect(
        host.querySelector(
          'app-map, app-ranking, app-timeseries, img:not([data-organization-logo]), video'
        )
      ).toBeNull();
      expect(host.querySelector('.map-loading, .loading-layout')).toBeNull();
      expect(host.querySelector('[data-content-block="interpretation"]')?.textContent).toContain(
        'keine redaktionelle Einordnung'
      );
      expect(host.querySelector('[data-content-block="media"]')?.textContent).toContain(
        'keine Hintergrundmedien'
      );
      if (!preview || !noLead) {
        expect(host.querySelector('app-metric-tile')).toBeNull();
        expect(host.querySelector('[data-content-block="map"]')?.textContent).toContain(
          'keine Gebietswerte'
        );
        expect(host.querySelector('[data-content-block="glance"]')?.textContent).toContain(
          'keine Kennzahlen'
        );
        expect(host.querySelector('[data-content-block="comparison"]')?.textContent).toContain(
          'keine Werte'
        );
        expect(host.querySelector('[data-content-block="trend"]')?.textContent).toMatch(
          /keine (Zeitreihe|eindeutige Quelle)/
        );
      }
      fixture.detectChanges();
      expect(JSON.stringify(fixture.componentInstance.view())).toBe(before);
      fixture.componentRef.setInput(
        'blockLayout',
        layout.map((block) => ({ ...block, visible: false }))
      );
      fixture.detectChanges();
      expect(
        host.querySelector('[data-layout-cell], [data-content-block], [data-preview-block]')
      ).toBeNull();
    }
  );

  it('groups header actions separately from the title and provenance', async () => {
    const fixture = await setup();
    const host: HTMLElement = fixture.nativeElement;
    const header = host.querySelector('article > header')!;
    expect(header.querySelector('h1')?.textContent).toContain(
      fixture.componentInstance.view().question
    );
    expect(header.querySelector('.topic-context')?.textContent).toContain(
      'Stadtteile / Datenstand 2025 / %'
    );
    expect(header.querySelector('.byline')).toBeNull();
    expect(host.querySelector('.provenance')?.textContent).toContain(
      fixture.componentInstance.view().owner
    );
    const toolbar = host.querySelector('.topic-toolbar')!;
    expect(toolbar.nextElementSibling).toBe(host.querySelector('article'));
    expect(host.querySelector('article .topic-toolbar')).toBeNull();
    const actions = toolbar.querySelector('[role="group"]')!;
    expect(actions.getAttribute('aria-label')).toBe('Aktionen zur Themenansicht');
    expect(actions.querySelector('.teilen')).not.toBeNull();
    expect(actions.querySelector('app-pdf-export')).not.toBeNull();
    expect(
      actions.querySelector<HTMLElement & { source: HTMLElement }>('app-pdf-export')?.source
    ).toBe(host.querySelector('article'));
    expect(actions.querySelector('.info')).not.toBeNull();
    expect(toolbar.querySelector('.share-status')?.getAttribute('role')).toBe('status');
    expect(toolbar.querySelector('.topic-navigation')?.textContent?.trim()).toBe('');
    expect(host.querySelector('.key-statement')?.parentElement?.tagName).toBe('ARTICLE');
  });

  it('opens the indicator information and moves keyboard focus from the header action', async () => {
    const fixture = await setup();
    const host: HTMLElement = fixture.nativeElement;
    const details = host.querySelector<HTMLDetailsElement>('.data-basis details')!;
    details.scrollIntoView = jest.fn();
    expect(details.open).toBe(false);
    host.querySelector<HTMLButtonElement>('.topic-actions .info')!.click();
    fixture.detectChanges();
    expect(details.open).toBe(true);
    expect(document.activeElement).toBe(details.querySelector('summary'));
    expect(details.scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
  });

  it('projects route navigation and editing into the toolbar without including them in the PDF source', async () => {
    const plain = await setup();
    const fixture = TestBed.createComponent(TopicToolbarHost);
    fixture.componentRef.setInput('view', plain.componentInstance.view());
    fixture.componentRef.setInput('data', plain.componentInstance.data());
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('.topic-navigation [topicNavigation]')).not.toBeNull();
    expect(host.querySelector('.topic-actions [topicEditAction]')).not.toBeNull();
    expect(host.querySelector('article [topicNavigation], article [topicEditAction]')).toBeNull();
  });

  it('bietet die Kennzahlen als einen benannten Fokusbereich ohne einzelne Tabstopps an', async () => {
    const fixture = await setup();
    const host: HTMLElement = fixture.nativeElement;
    const region = host.querySelector<HTMLElement>('[data-content-block="glance"]')!;
    expect(region.getAttribute('tabindex')).toBe('0');
    expect(region.getAttribute('role')).toBe('region');
    expect(region.getAttribute('aria-label')).toBe('Auf einen Blick');
    region.focus();
    expect(document.activeElement).toBe(region);
    expect(region.querySelectorAll('[tabindex="0"], button, a[href], input')).toHaveLength(0);
  });

  it('rendert Standardreihenfolge und verschiebt vorhandene DOM-Knoten statt CSS-Reihenfolge', async () => {
    const fixture = await setup();
    const host: HTMLElement = fixture.nativeElement;
    const order = () =>
      [...host.querySelectorAll<HTMLElement>('[data-content-block]')].map(
        (node) => node.dataset['contentBlock']
      );
    const defaults = normalizeBlockLayout();
    expect(order()).toEqual(defaults.map((block) => block.id));
    const map = host.querySelector('app-map');
    const moved = [defaults[5], ...defaults.slice(0, 5)];
    fixture.componentRef.setInput('blockLayout', moved);
    fixture.detectChanges();
    expect(order()).toEqual(moved.map((block) => block.id));
    expect(host.querySelector('app-map')).toBe(map);
    const sections = [
      ...host.querySelectorAll('article > section, article > app-data-basis > section'),
    ];
    expect(sections[0].classList.contains('key-statement')).toBe(true);
    expect(sections.at(-1)?.classList.contains('data-basis')).toBe(true);
    expect(sections.at(-2)?.classList.contains('method')).toBe(true);
  });

  it('erhält geladene Daten bei fehlgeschlagenem Linkkopieren und meldet den Fehler separat', async () => {
    const fixture = await setup();
    const host: HTMLElement = fixture.nativeElement;
    const oldClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: jest.fn().mockRejectedValue(new Error('Kein Zugriff')) },
    });
    try {
      const status = host.querySelector('.share-status');
      host.querySelector<HTMLButtonElement>('.teilen')!.click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(host.querySelector('app-map')).not.toBeNull();
      expect(host.querySelector('.share-status')?.textContent).toContain('konnte nicht kopiert');
      expect(host.querySelector('.share-status')).toBe(status);
      expect(host.querySelector('.error')).toBeNull();
    } finally {
      if (oldClipboard) Object.defineProperty(navigator, 'clipboard', oldClipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('entfernt versteckte Inhalte einschließlich Medienquellen aus dem DOM und erhält Rahmen und Metadaten', async () => {
    const fixture = await setup();
    const host: HTMLElement = fixture.nativeElement;
    fixture.componentRef.setInput(
      'blockLayout',
      normalizeBlockLayout().map((block) => ({ ...block, visible: false }))
    );
    fixture.detectChanges();
    expect(host.querySelectorAll('[data-content-block]')).toHaveLength(0);
    expect(host.querySelector('img:not([data-organization-logo]),video,source,iframe')).toBeNull();
    expect(host.querySelector('.organization-brand [data-organization-logo]')).not.toBeNull();
    expect(host.querySelector('a[href="https://example.org/image.jpg"]')).toBeNull();
    expect(host.querySelector('app-map,app-ranking,app-timeseries')).toBeNull();
    expect(host.querySelector('h1')).not.toBeNull();
    expect(host.querySelector('.key-statement')).not.toBeNull();
    expect(host.querySelector('.data-basis')).not.toBeNull();
    expect(host.querySelector('.method')?.textContent).toContain('A geteilt durch B');
    fixture.componentRef.setInput('blockLayout', normalizeBlockLayout());
    fixture.detectChanges();
    expect(host.querySelectorAll('[data-content-block]')).toHaveLength(6);
    expect(host.querySelector('app-topic-media img')?.getAttribute('src')).toBe(
      'https://example.org/image.jpg'
    );
  });

  it('nutzt den breiten Vergleichsstandard ohne Zeitreihe', async () => {
    const fixture = await setup({ timeSeriesSource: undefined, layout: undefined });
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('[data-layout-cell="trend"]')).not.toBeNull();
    expect(
      host
        .querySelector<HTMLElement>('[data-layout-cell="comparison"]')
        ?.style.getPropertyValue('--block-span')
    ).toBe('12');
  });
  it('behält ein bewusstes halbes Vergleichs- und Zeitverlaufpaar mit Inhalt', async () => {
    const fixture = await setup({
      timeSeriesSource: {
        kind: 'area',
        indicatorId: 'lead',
        spatialLevelId: 'level',
        areaId: 'a',
        label: 'Gebiet A',
      },
      layout: [
        { id: 'comparison', visible: true, width: 6 },
        { id: 'trend', visible: true, width: 6 },
      ],
    });
    const host: HTMLElement = fixture.nativeElement;
    for (const id of ['comparison', 'trend']) {
      expect(
        host
          .querySelector<HTMLElement>(`[data-layout-cell="${id}"]`)
          ?.style.getPropertyValue('--block-span')
      ).toBe('6');
    }
    expect(host.querySelectorAll('[data-content-block="glance"] .reference')).toHaveLength(0);
    expect(
      host.querySelector('[data-content-block="glance"] .metrics-reference')?.textContent
    ).toContain('Stadtteile, Stand 2025');
  });

  it.each(['missing', 'hidden', 'empty'] as const)(
    'erweitert den Vergleich bei %s Zeitverlauf ohne gespeicherte Daten zu ändern',
    async (state) => {
      const fixture = await setup(
        {
          timeSeriesSource:
            state === 'missing'
              ? undefined
              : {
                  kind: 'area',
                  indicatorId: 'lead',
                  spatialLevelId: 'level',
                  areaId: 'a',
                  label: 'Gebiet A',
                },
          layout: [
            { id: 'comparison', visible: true, width: 6 },
            { id: 'trend', visible: state !== 'hidden', width: 6 },
          ],
        },
        20,
        state === 'empty' ? [] : undefined
      );
      const before = JSON.stringify(fixture.componentInstance.view());
      const host: HTMLElement = fixture.nativeElement;
      expect(!!host.querySelector('[data-layout-cell="trend"]')).toBe(state !== 'hidden');
      expect(
        host
          .querySelector<HTMLElement>('[data-layout-cell="comparison"]')
          ?.style.getPropertyValue('--block-span')
      ).toBe('6');
      expect(fixture.componentInstance.view().layout?.[0].width).toBe(6);
      expect(JSON.stringify(fixture.componentInstance.view())).toBe(before);
    }
  );

  it('liest gespeicherte Breiten und Reihenfolge ohne Editoroverride und lässt versteckte Blöcke aus', async () => {
    const fixture = await setup();
    const layout = normalizeBlockLayout();
    fixture.componentRef.setInput('view', {
      ...fixture.componentInstance.view(),
      layout: [
        { ...layout[4], width: 12 },
        { ...layout[0], width: 4 },
        ...layout
          .filter((b) => !['map', 'interpretation'].includes(b.id))
          .map((b) => ({ ...b, visible: false })),
      ],
    });
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    expect(
      [...host.querySelectorAll('[data-content-block]')].map((el) =>
        el.getAttribute('data-content-block')
      )
    ).toEqual(['interpretation', 'map']);
    expect(
      host
        .querySelector<HTMLElement>('[data-layout-cell="interpretation"]')!
        .style.getPropertyValue('--block-span')
    ).toBe('12');
    expect(
      host
        .querySelector<HTMLElement>('[data-layout-cell="map"]')!
        .style.getPropertyValue('--block-span')
    ).toBe('4');
    expect(
      host.querySelector('img:not([data-organization-logo]),video,app-ranking,app-timeseries')
    ).toBeNull();
    expect(host.querySelector('.key-statement')).not.toBeNull();
  });

  it.each([
    [8, 4],
    [9, 3],
  ] as const)(
    'projects the adjacent standard map and figures pair %s/%s without mutating saved layout',
    async (mapWidth, glanceWidth) => {
      const layout = normalizeBlockLayout().map((block) =>
        block.id === 'map'
          ? { ...block, width: mapWidth }
          : block.id === 'glance'
            ? { ...block, width: glanceWidth }
            : block
      );
      const serialized = JSON.stringify(layout);
      const fixture = await setup({ layout });
      const host: HTMLElement = fixture.nativeElement;
      expect(host.querySelector('.content-grid.analysis-pair')).not.toBeNull();
      expect(
        host
          .querySelector<HTMLElement>('[data-layout-cell="map"]')
          ?.style.getPropertyValue('--block-span')
      ).toBe(String(mapWidth));
      expect(JSON.stringify(layout)).toBe(serialized);
      for (const next of [
        layout.map((block) => (block.id === 'map' ? { ...block, width: 6 as const } : block)),
        [layout[1], layout[0], ...layout.slice(2)],
        layout.map((block) => (block.id === 'glance' ? { ...block, visible: false } : block)),
      ]) {
        fixture.componentRef.setInput('blockLayout', next);
        fixture.detectChanges();
        expect(host.querySelector('.content-grid.analysis-pair')).toBeNull();
      }
      expect(JSON.stringify(layout)).toBe(serialized);
    }
  );

  it('normalisiert unbekannte und doppelte Kennungen deterministisch über eine geschlossene Liste', () => {
    const supplied = [
      { id: 'media', visible: false },
      { id: 'unknown', visible: true },
      { id: 'media', visible: true },
      { id: 'map', visible: true },
    ] as unknown as PreviewBlock[];
    expect(normalizeBlockLayout(supplied)).toEqual([
      { id: 'media', visible: false, width: 3 },
      { id: 'map', visible: true, width: 9 },
      { id: 'glance', visible: true, width: 3 },
      { id: 'comparison', visible: true, width: 12 },
      { id: 'trend', visible: true, width: 12 },
      { id: 'interpretation', visible: true, width: 9 },
    ]);
  });
});

describe('Aktueller Bearbeitungsstand in der Vorschau', () => {
  it('zeigt ohne Hauptindikator einen neutralen Hinweis und verwirft verspätete Daten', async () => {
    let finish!: (value: Indicator[]) => void;
    const pending = new Promise<Indicator[]>((resolve) => (finish = resolve));
    const data = {
      indicators: jest.fn(() => pending),
      spatialLevels: jest.fn(async () => []),
      dataset: jest.fn(),
    };
    TestBed.configureTestingModule({
      imports: [TopicView],
      providers: [
        { provide: InstallationDefaults, useValue: { spatialLevel: async () => null } },
        { provide: EnvConfig, useValue: { dataSource: 'Testdaten' } },
      ],
    }).overrideComponent(TopicView, { set: { imports: [], schemas: [NO_ERRORS_SCHEMA] } });
    const fixture = TestBed.createComponent(TopicView);
    const empty = {
      ...VIEWS[0],
      leadIndicator: '',
      leadIndicatorId: undefined,
      companionIndicators: [],
    };
    fixture.componentRef.setInput('view', empty);
    fixture.componentRef.setInput('data', data);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(data.indicators).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Wählen Sie einen Hauptindikator aus');
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
    fixture.componentRef.setInput('view', { ...empty, leadIndicator: 'Alter Indikator' });
    fixture.detectChanges();
    expect(data.indicators).toHaveBeenCalledTimes(1);
    fixture.componentRef.setInput('view', empty);
    fixture.detectChanges();
    finish([]);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(data.spatialLevels).not.toHaveBeenCalled();
    expect(data.dataset).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Wählen Sie einen Hauptindikator aus');
  });

  it('verwirft verspätete Begleitergeometrie nach einem Wechsel der Raumebene', async () => {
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
    let finish!: () => void;
    const late = new Promise<void>((resolve) => (finish = resolve));
    const load = jest.fn(async (id: string, level: string, _year: number, geometry = false) => {
      if (id === 'companion' && level === 'a' && geometry) await late;
      return {
        indicator: indicators.find((i) => i.id === id)!,
        spatialLevel: levels.find((l) => l.id === level)!,
        rows: [],
      };
    });
    TestBed.configureTestingModule({
      imports: [TopicView],
      providers: [
        { provide: InstallationDefaults, useValue: { spatialLevel: async () => null } },
        { provide: EnvConfig, useValue: { dataSource: 'Testdaten' } },
      ],
    }).overrideComponent(TopicView, {
      set: {
        imports: [],
        template:
          '<button (click)="chooseIndicator(\'companion\')">Wählen</button><p class="shown">{{ shown()?.spatialLevel?.name }}</p>',
      },
    });
    const fixture = TestBed.createComponent(TopicView);
    const view = {
      ...VIEWS[0],
      leadIndicator: 'lead',
      companionIndicators: ['companion'],
      spatialLevel: 'Ebene A',
      year: 2025,
    };
    fixture.componentRef.setInput('view', view);
    fixture.componentRef.setInput('data', {
      indicators: async () => indicators,
      spatialLevels: async () => levels,
      dataset: load,
      georesources: async () => [],
    });
    fixture.detectChanges();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    fixture.nativeElement.querySelector('button').click();
    fixture.componentRef.setInput('view', { ...view, spatialLevel: 'Ebene B' });
    fixture.detectChanges();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.shown').textContent).toBe('Ebene B');
    finish();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.shown').textContent).toBe('Ebene B');
  });
  it.each(['lead', 'companion', 'error'])(
    'ignoriert verspätete %s-Antworten eines älteren Entwurfs',
    async (delayed) => {
      const indicators: Indicator[] = Array.from({ length: 11 }, (_, index) => ({
        id: `id-${index}`,
        name: `Indikator ${index}`,
        unit: '%',
        interpretation: '',
        decimals: 0,
        years: [2025],
        spatialLevels: ['Stadtteile'],
      }));
      const dataset = (id: string): Dataset => ({
        indicator: indicators.find((i) => i.id === id)!,
        spatialLevel: { id: 'level', name: 'Stadtteile' },
        rows: [],
      });
      let finish!: () => void;
      const late = new Promise<void>((resolve) => (finish = resolve));
      const load = jest.fn(async (id: string) => {
        if (id === (delayed === 'companion' ? 'id-1' : 'id-0')) {
          await late;
          if (delayed === 'error') throw new Error('Alter Fehler');
        }
        return dataset(id);
      });
      TestBed.configureTestingModule({
        imports: [TopicView],
        providers: [
          { provide: InstallationDefaults, useValue: { spatialLevel: async () => null } },
          { provide: EnvConfig, useValue: { dataSource: 'Testdaten' } },
        ],
      }).overrideComponent(TopicView, {
        set: {
          imports: [],
          template:
            '<p class="error">{{ error() }}</p><p class="lead">{{ lead()?.indicator?.id }}</p>@for (item of companions(); track item.indicator.id) {<p class="companion">{{ item.indicator.id }}</p>}',
        },
      });
      const fixture = TestBed.createComponent(TopicView);
      const view = {
        ...VIEWS[0],
        leadIndicator: indicators[0].name,
        leadIndicatorId: indicators[0].id,
        companionIndicators: [indicators[1].name],
        companionIndicatorIds: [indicators[1].id],
        spatialLevel: 'Stadtteile',
        year: 2025,
      };
      fixture.componentRef.setInput('view', view);
      fixture.componentRef.setInput('data', {
        indicators: async () => indicators,
        spatialLevels: async () => [{ id: 'level', name: 'Stadtteile' }],
        dataset: load,
        georesources: async () => [],
      });
      fixture.detectChanges();
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      fixture.componentRef.setInput('view', {
        ...view,
        leadIndicator: indicators[2].name,
        leadIndicatorId: indicators[2].id,
        companionIndicators: indicators.slice(3).map((i) => i.name),
        companionIndicatorIds: indicators.slice(3).map((i) => i.id),
      });
      fixture.detectChanges();
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelectorAll('.companion')).toHaveLength(8);
      finish();
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.error').textContent).toBe('');
      expect(fixture.nativeElement.querySelector('.lead').textContent).toBe('id-2');
      expect(
        [...fixture.nativeElement.querySelectorAll('.companion')].map(
          (e: unknown) => (e as HTMLElement).textContent
        )
      ).toEqual(indicators.slice(3).map((i) => i.id));
    }
  );
});

/** Exercises the real asynchronous loader with a failing companion and a later valid one. */
describe('Viewer mit teilweise fehlenden Begleitindikatoren', () => {
  it.each([false, true])(
    'behält Leitdaten und spätere Begleiter, wenn eine Begleitanfrage fehlschlägt (Kennungen %s)',
    async (withIds) => {
      const indicator = (id: string): Indicator => ({
        id,
        name: withIds ? 'Gleicher Name' : id,
        unit: '%',
        interpretation: '',
        decimals: 1,
        years: [2025],
        spatialLevels: ['Stadtteile'],
      });
      const dataset = (id: string): Dataset => ({
        indicator: indicator(id),
        spatialLevel: { id: 'level', name: 'Stadtteile' },
        rows: [],
      });
      const load = jest.fn(async (id: string) => {
        if (id === 'fehlt') throw new Error('Begleitdaten nicht verfügbar');
        return dataset(id);
      });
      TestBed.configureTestingModule({
        imports: [TopicView],
        providers: [
          { provide: InstallationDefaults, useValue: { spatialLevel: async () => null } },
          { provide: EnvConfig, useValue: { dataSource: 'Testdaten' } },
        ],
      }).overrideComponent(TopicView, {
        set: {
          imports: [],
          template:
            '<p class="error">{{ error() }}</p><p class="lead">{{ lead()?.indicator?.name }}</p>@for (item of companions(); track item.indicator.id) {<p class="companion">{{ item.indicator.name }}</p>}',
        },
      });
      const fixture = TestBed.createComponent(TopicView);
      fixture.componentRef.setInput('view', {
        ...VIEWS[0],
        leadIndicator: 'leit',
        companionIndicators: withIds ? ['Gleicher Name', 'Gleicher Name'] : ['fehlt', 'gut'],
        leadIndicatorId: withIds ? 'leit' : undefined,
        companionIndicatorIds: withIds ? ['fehlt', 'gut'] : undefined,
        spatialLevel: 'Stadtteile',
        year: 2025,
      });
      fixture.componentRef.setInput('data', {
        indicators: async () => ['leit', 'fehlt', 'gut'].map(indicator),
        spatialLevels: async () => [{ id: 'level', name: 'Stadtteile' }],
        dataset: load,
        georesources: async () => [],
      });
      fixture.detectChanges();
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();
      const host: HTMLElement = fixture.nativeElement;
      expect(host.querySelector('.error')?.textContent).toBe('');
      expect(host.querySelector('.lead')?.textContent).toBe(withIds ? 'Gleicher Name' : 'leit');
      expect(host.querySelector('.companion')?.textContent).toBe(withIds ? 'Gleicher Name' : 'gut');
      expect(load).toHaveBeenCalledWith('leit', 'level', 2025, true);
      expect(load).toHaveBeenCalledWith('fehlt', 'level', 2025);
      expect(load).toHaveBeenCalledWith('gut', 'level', 2025);
    }
  );
});

describe('Metadatensprung in der Themenansicht', () => {
  it.each([
    [
      '<b>Berechnung gem&auml;&szlig; Formel<br/>$ A + B $<br/><br/><b>Legende zur Formel</b><br/>$A$: Altenquotient<br/>$B$: Jugendquotient',
      'Berechnung gemäß Formel\nA + B\n\nLegende zur Formel\nA = Altenquotient\nB = Jugendquotient',
    ],
    [
      '$$ \\frac{A}{C} \\times 100 $$\nLegende zur Formel\n$A$: Anteil\n$B$: Bevölkerung',
      '$$ \\frac{A}{C} \\times 100 $$\nLegende zur Formel\n$A$: Anteil\n$B$: Bevölkerung',
    ],
    ...['65 Jahre oder älter', '0 bis unter 18 Jahre', '80 Jahre oder älter'].map((age) => [
      '<b>Berechnung gem&auml;&szlig; Formel<br/>$$ \\frac{ A}{ I_{ref}} \\times 100 $$<br/><br/>' +
        `<b>Legende zur Formel</b><br/>$A$: Bevölkerung ${age} [Zahl der Personen]<br/>` +
        '$ I_{ref} $: Bevölkerung [Zahl der Personen]<br/>',
      `Berechnung gemäß Formel\n(A / B) × 100\n\nLegende zur Formel\nA = Bevölkerung ${age} [Zahl der Personen]\nB = Bevölkerung [Zahl der Personen]`,
    ]),
  ])(
    'öffnet die gewählten Metadaten und zeigt beide Berechnungen als Klartext (%#)',
    async (method, expected) => {
      const makeIndicator = (id: string): Indicator => ({
        id,
        name: 'Gleicher Name',
        unit: '%',
        interpretation: '',
        decimals: 1,
        years: [2025],
        spatialLevels: ['Stadtteile'],
        method,
        metadata: { description: `Beschreibung ${id}`, method },
      });
      const indicators = ['lead', 'companion'].map(makeIndicator);
      TestBed.configureTestingModule({
        imports: [TopicView],
        providers: [
          { provide: InstallationDefaults, useValue: { spatialLevel: async () => null } },
          { provide: EnvConfig, useValue: { dataSource: 'Testdaten' } },
        ],
      }).overrideComponent(TopicView, {
        set: {
          imports: [NgTemplateOutlet, DataBasis, MapChoices, DatasetViewStub],
          schemas: [NO_ERRORS_SCHEMA],
        },
      });
      const fixture = TestBed.createComponent(TopicView);
      fixture.componentRef.setInput('view', {
        ...VIEWS[0],
        leadIndicator: 'Gleicher Name',
        leadIndicatorId: 'lead',
        companionIndicators: ['Gleicher Name'],
        companionIndicatorIds: ['companion'],
        spatialLevel: 'Stadtteile',
        year: 2025,
      });
      fixture.componentRef.setInput('data', {
        indicators: async () => indicators,
        spatialLevels: async () => [{ id: 'level', name: 'Stadtteile' }],
        dataset: async (id: string) => ({
          indicator: indicators.find((i) => i.id === id)!,
          spatialLevel: { id: 'level', name: 'Stadtteile' },
          rows: [],
        }),
        georesources: async () => [],
      });
      fixture.detectChanges();
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();
      const host: HTMLElement = fixture.nativeElement;
      document.body.append(host);
      host.querySelectorAll('details').forEach((element) => {
        element.scrollIntoView = jest.fn();
      });
      const radios = host.querySelectorAll<HTMLInputElement>('input[name="indikator"]');
      radios[1].dispatchEvent(new Event('change'));
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();
      const button = [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
        b.textContent?.includes('Metadaten zum gewählten Indikator')
      )!;
      button.click();
      const outer = host.querySelector<HTMLDetailsElement>('.data-basis > details')!;
      const companion = host.querySelector<HTMLDetailsElement>('[data-indicator-id="companion"]')!;
      expect(outer.open).toBe(true);
      expect(companion.open).toBe(true);
      expect(document.activeElement).toBe(companion.querySelector('summary'));
      expect(companion.textContent).toContain('Beschreibung companion');
      expect(host.querySelectorAll('app-indicator-metadata details')).toHaveLength(2);
      const calculation = host.querySelector('.method blockquote p')!.textContent;
      expect(calculation).toBe(expected);
      expect(host.querySelector('[data-indicator-id="lead"] dd:nth-of-type(2)')!.textContent).toBe(
        calculation
      );
      expect(indicators[0].method).toBe(method);
      expect(indicators[0].metadata?.method).toBe(method);
      fixture.destroy();
    }
  );
});

describe('Stabiler Wechsel der räumlichen Verteilung', () => {
  it('erhält die alte vollständige Auswahl bis zum Commit und löscht sofort beim Sitzungswechsel', async () => {
    const epoch = signal(0);
    const indicator: Indicator = {
      id: 'lead',
      name: 'lead',
      unit: '%',
      interpretation: '',
      decimals: 0,
      years: [2025],
      spatialLevels: ['A', 'B'],
    };
    const levels = [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' },
    ];
    let finish!: (value: Dataset) => void;
    let delayed = true;
    const dataset = jest.fn(async (_id: string, level: string) => {
      if (level === 'b' && delayed)
        return new Promise<Dataset>((done) => {
          finish = done;
        });
      return { indicator, spatialLevel: levels.find((entry) => entry.id === level)!, rows: [] };
    });
    TestBed.configureTestingModule({
      imports: [TopicView],
      providers: [
        { provide: Auth, useValue: { accessEpoch: epoch } },
        { provide: InstallationDefaults, useValue: { spatialLevel: async () => null } },
        { provide: EnvConfig, useValue: { dataSource: 'Testdaten' } },
      ],
    }).overrideComponent(TopicView, {
      set: {
        imports: [],
        template:
          '@if (lead(); as dataset) { <p class="selection">{{ dataset.spatialLevel.name }}</p> }',
      },
    });
    const fixture = TestBed.createComponent(TopicView);
    fixture.componentRef.setInput('view', {
      ...VIEWS[0],
      leadIndicator: 'lead',
      companionIndicators: [],
      spatialLevel: 'A',
      leadIndicatorId: undefined,
      timeSeriesSource: undefined,
      georesources: [],
      year: 2025,
    });
    fixture.componentRef.setInput('data', {
      indicators: async () => [indicator],
      spatialLevels: async () => levels,
      dataset,
    });
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    const selection = fixture.nativeElement.querySelector('.selection');
    (fixture.componentInstance as unknown as { chooseLevel(name: string): void }).chooseLevel('B');
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.selection')).toBe(selection);
    expect(selection.textContent).toBe('A');
    delayed = false;
    finish({ indicator, spatialLevel: levels[1], rows: [] });
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.selection')).toBe(selection);
    expect(selection.textContent).toBe('B');
    delayed = true;
    epoch.set(1);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.selection')).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 0));
    finish({ indicator, spatialLevel: levels[1], rows: [] });
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  });
});

describe('Ausdrücklich gewähltes Kartengebiet', () => {
  async function setup(duplicate = false) {
    const epoch = signal(0);
    const indicator: Indicator = {
      id: 'lead',
      name: 'Anteil',
      unit: '%',
      interpretation: '',
      decimals: 1,
      years: [2024, 2025],
      spatialLevels: ['Stadtteile'],
    };
    const dataset: Dataset = {
      indicator,
      spatialLevel: { id: 'level', name: 'Stadtteile' },
      rows: [
        {
          area: { id: 'a', name: 'Gleicher Name' },
          values: [
            { year: 2024, value: 10 },
            { year: 2025, value: 12 },
          ],
        },
        {
          area: { id: 'a-extra', name: 'Gleicher Name' },
          values: [{ year: 2025, value: 30 }],
          sourceValues: [
            { year: 2019, value: 20 },
            { year: 2025, value: 30 },
          ],
        },
        ...(duplicate
          ? [{ area: { id: 'a-extra', name: 'Duplikat' }, values: [{ year: 2025, value: 99 }] }]
          : []),
      ],
    };
    TestBed.configureTestingModule({
      imports: [TopicView],
      providers: [
        { provide: Auth, useValue: { accessEpoch: epoch } },
        { provide: InstallationDefaults, useValue: { spatialLevel: async () => null } },
        { provide: EnvConfig, useValue: { dataSource: 'Testdaten' } },
      ],
    }).overrideComponent(TopicView, {
      set: {
        imports: [],
        template:
          '<p class="detail">{{ selectedArea()?.row?.area?.id }} {{ selectedArea()?.value }}</p><p class="trend">{{ trend().label }}</p>',
      },
    });
    const fixture = TestBed.createComponent(TopicView);
    fixture.componentRef.setInput('view', {
      ...VIEWS[0],
      leadIndicator: 'Anteil',
      leadIndicatorId: 'lead',
      companionIndicators: [],
      georesources: [],
      year: 2025,
      spatialLevel: 'Stadtteile',
      timeSeriesSource: {
        kind: 'area',
        indicatorId: 'lead',
        spatialLevelId: 'level',
        areaId: 'a',
        label: 'Redaktionelle Quelle',
      },
    });
    fixture.componentRef.setInput('data', {
      indicators: async () => [indicator],
      spatialLevels: async () => [dataset.spatialLevel],
      dataset: async () => dataset,
    });
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    const component = fixture.componentInstance as unknown as {
      selectArea(id: string | null): Promise<void>;
      selectedArea(): { row: Dataset['rows'][number]; value: number | null } | null;
      trend(): { dataset?: Dataset; areaId?: string; label: string };
      pdfState(): unknown;
      chooseLevel(name: string): void;
      chooseIndicator(id: string | null): Promise<void>;
    };
    return { fixture, component, epoch, dataset };
  }

  it('teilt dem Canvas genau die aufgelöste redaktionelle und danach interaktive Zeitreihenquelle mit', async () => {
    const { fixture, component, dataset } = await setup();
    const snapshots: PreviewChartData[] = [];
    fixture.componentInstance.chartPreviewChanged.subscribe((snapshot) => snapshots.push(snapshot));
    fixture.componentRef.setInput('preview', true);
    fixture.detectChanges();
    expect(snapshots.at(-1)?.view).toBe(fixture.componentInstance.view());
    expect(snapshots.at(-1)?.comparison).toBe(dataset);
    expect(snapshots.at(-1)?.trend.areaId).toBe('a');
    expect(snapshots.at(-1)?.trend.dataset?.rows[0].values.map((value) => value.value)).toEqual([
      10, 12,
    ]);
    await component.selectArea('a-extra');
    fixture.detectChanges();
    expect(snapshots.at(-1)?.trend.areaId).toBe('a-extra');
    expect(snapshots.at(-1)?.trend.dataset?.rows[0].values.map((value) => value.value)).toEqual([
      20, 30,
    ]);
    await component.selectArea(null);
    fixture.detectChanges();
    expect(snapshots.at(-1)?.trend.areaId).toBe('a');
  });

  it('bindet Kennzahl und vollständige Gebietszeitreihe an die exakte ID und setzt zur redaktionellen Quelle zurück', async () => {
    const { fixture, component, dataset } = await setup();
    const original = JSON.stringify(dataset);
    expect(component.trend().label).toContain('Redaktionelle Quelle');
    const before = component.pdfState();
    await component.selectArea('a-extra');
    fixture.detectChanges();
    expect(component.selectedArea()?.row.area.id).toBe('a-extra');
    expect(component.selectedArea()?.value).toBe(30);
    expect(component.trend().areaId).toBe('a-extra');
    expect(component.trend().label).toContain('Gewählte Gebietszeitreihe');
    expect(component.trend().dataset?.rows[0].values).toEqual([
      { year: 2019, value: 20 },
      { year: 2025, value: 30 },
    ]);
    expect(component.pdfState()).not.toBe(before);
    expect(fixture.nativeElement.querySelector('.detail').textContent).toContain('a-extra 30');
    expect(JSON.stringify(dataset)).toBe(original);
    await component.selectArea(null);
    fixture.detectChanges();
    expect(component.trend().areaId).toBe('a');
    expect(component.trend().label).toContain('Redaktionelle Quelle');
    await component.selectArea('fehlt');
    expect(component.selectedArea()).toBeNull();
  });

  it('verwirft mehrdeutige IDs und Auswahl bei Indikator-, Ebenen- und Sitzungswechsel', async () => {
    const { fixture, component, epoch } = await setup(true);
    await component.selectArea('a-extra');
    expect(component.selectedArea()).toBeNull();
    await component.selectArea('a');
    await component.chooseIndicator(null);
    expect(component.selectedArea()).toBeNull();
    await component.selectArea('a');
    component.chooseLevel('Stadtteile');
    expect(component.selectedArea()).toBeNull();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await component.selectArea('a');
    epoch.set(1);
    fixture.detectChanges();
    expect(component.selectedArea()).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  });
});
