import type { PreviewChartData } from 'app/util/preview-chart-data';
import { Ranking } from 'app/components/ranking/ranking.component';
import { Series } from 'app/components/timeseries/timeseries.component';
import { Component, computed, input, inject } from '@angular/core';
import type { Dataset } from 'app/models/domain.models';
import { isCategorical, ranking, valueFor } from 'app/models/domain.models';
import type { TopicView } from 'app/models/topic-view.models';
import type { PreviewBlockId } from 'app/util/preview-block-layout';
import { resolveClassification, classOf } from 'app/util/classification';
import { EnvConfig } from 'app/services/env-config/env-config.service';
import { factsFrom } from 'app/util/facts';
import { glanceFigures } from 'app/util/glance';
import { format } from 'app/util/thresholds';
import { mediaUrl } from 'app/util/media-url';
import { CentralImage } from 'app/components/topic-media/central-image.component';
import { MapView } from 'app/components/map/map.component';
import { MetricTile } from 'app/components/metric-tile/metric-tile.component';
import { InfoHint } from 'app/components/info-hint/info-hint.component';

/** Reuses loaded data. Canvas maps use the native map, overview maps stay lightweight. */
@Component({
  selector: 'app-editor-block-preview',
  imports: [CentralImage, MetricTile, MapView, Ranking, Series, InfoHint],
  template: `
    @switch (block()) {
      @case ('interpretation') {
        <p>{{ view().interpretation || 'Noch keine Einordnung.' }}</p>
        @if (view().caveat) {
          <p class="muted">{{ view().caveat }}</p>
        }
      }
      @case ('media') {
        @if (view().media?.media; as reference) {
          <app-central-image
            [reference]="reference"
            [viewId]="view().id"
            [altText]="view().media?.altText || ''"
          />
        } @else if (image(); as src) {
          <img [src]="src" [alt]="view().media?.altText || ''" />
        }
        <p>{{ view().media?.caption || 'Noch kein Medieninhalt.' }}</p>
      }
      @default {
        @if (
          dataset() ||
            (nativeCharts() && (block() === 'comparison' || block() === 'trend')
              ? charts()?.comparison
              : null);
          as data
        ) {
          @switch (block()) {
            @case ('map') {
              @if (fullMap()) {
                <app-map [dataset]="data" [year]="year()" [showExport]="false">
                  <app-info-hint [indicator]="data.indicator" [inlineDetails]="true" />
                </app-map>
              } @else {
                @if (mapPaths().length) {
                  <svg
                    viewBox="0 0 240 140"
                    role="img"
                    [attr.aria-label]="
                      'Kurzvorschau der räumlichen Verteilung. ' +
                      (mapClassification()?.description || '')
                    "
                  >
                    @for (path of mapPaths(); track path.id) {
                      <path [attr.d]="path.d" [attr.fill]="path.fill">
                        <title>{{ path.label }}</title>
                      </path>
                    }
                  </svg>
                } @else {
                  <p>Keine Geometrie für die Kurzvorschau.</p>
                }
                <div class="indicator-heading">
                  <small>{{ data.spatialLevel.name }}, {{ year() }}</small>
                  <app-info-hint [indicator]="data.indicator" [inlineDetails]="true" />
                </div>
                @if (mapClassification(); as classification) {
                  @if (classification.fallbackNotice) {
                    <small data-classification-fallback>{{ classification.fallbackNotice }}</small>
                  }
                }
              }
            }
            @case ('glance') {
              <div class="tiles">
                @for (figure of figures(); track figure.label) {
                  <app-metric-tile
                    [label]="figure.label"
                    [value]="figure.value"
                    [unit]="figure.unit"
                    [decimals]="figure.decimals"
                    [kind]="figure.kind"
                    [spatialLevel]="figure.spatialLevel"
                    [year]="figure.year"
                    [thresholds]="figure.thresholds"
                    [glance]="true"
                  >
                    <app-info-hint [indicator]="data.indicator" [inlineDetails]="true" />
                  </app-metric-tile>
                }
              </div>
              @if (!figures().length) {
                <p>Keine numerische Kennzahl für diesen Indikator.</p>
              }
              @if (view().companionIndicators?.length) {
                <small>{{ view().companionIndicators!.length }} weitere Indikatoren</small>
              }
            }
            @case ('comparison') {
              @if (nativeCharts()) {
                @if (charts()?.comparison; as comparison) {
                  <app-ranking [dataset]="comparison" [year]="charts()!.year" [showExport]="false">
                    <app-info-hint [indicator]="comparison.indicator" [inlineDetails]="true" />
                  </app-ranking>
                } @else {
                  <p role="status">{{ charts()?.status || 'Gebietsvergleich wird geladen.' }}</p>
                }
              } @else {
                @if (categorical()) {
                  <p>{{ categorySummary() }}</p>
                } @else {
                  <ol>
                    @for (row of top(); track row.area.id) {
                      <li>
                        {{ row.area.name }}
                        <strong>{{ number(row.value) }} {{ data.indicator.unit }}</strong>
                      </li>
                    }
                  </ol>
                }
              }
            }
            @case ('trend') {
              @if (nativeCharts()) {
                @if (charts()?.trend; as source) {
                  @if (source.label) {
                    <p>{{ source.label }}</p>
                  }
                  @if (source.dataset && source.areaId && source.dataset.rows[0]?.values?.length) {
                    <app-timeseries
                      [dataset]="source.dataset"
                      [areaId]="source.areaId"
                      [showExport]="false"
                    >
                      <app-info-hint
                        [indicator]="source.dataset.indicator"
                        [inlineDetails]="true"
                      />
                    </app-timeseries>
                  } @else {
                    <p role="status">{{ source.message || 'Keine Zeitreihe verfügbar.' }}</p>
                  }
                } @else {
                  <p role="status">Zeitreihe wird geladen.</p>
                }
              } @else {
                @if (trendPoints(); as points) {
                  <svg viewBox="0 0 240 80" role="img" [attr.aria-label]="trendLabel()">
                    <polyline [attr.points]="points" />
                  </svg>
                  <p>{{ trendLabel() }}</p>
                } @else {
                  <p>Keine belastbare Zeitreihe verfügbar.</p>
                }
              }
            }
          }
        } @else {
          <p class="muted">{{ status() }}</p>
        }
      }
    }
  `,
  styles: [
    `
      :host {
        display: block;
        font-size: 14px;
        line-height: 1.5;
        overflow-wrap: anywhere;
      }
      p {
        margin: 0 0 8px;
        white-space: pre-line;
      }
      small {
        display: block;
        color: var(--text-muted);
        font-size: 14px;
      }
      img {
        width: 100%;
        height: 100px;
        object-fit: contain;
      }
      svg {
        display: block;
        width: 100%;
        height: 160px;
      }
      path {
        stroke: white;
        stroke-width: 0.5;
      }
      polyline {
        fill: none;
        stroke: var(--kommonitor-text);
        stroke-width: 2;
      }
      ol {
        padding-left: 20px;
        margin: 0;
      }
      li {
        margin-bottom: 4px;
      }
      .muted {
        color: var(--text-muted);
      }
    `,
  ],
})
export class EditorBlockPreview {
  private readonly env = inject(EnvConfig);
  readonly block = input.required<PreviewBlockId>();
  readonly view = input.required<TopicView>();
  readonly dataset = input<Dataset | null>(null);
  readonly year = input(0);
  readonly centeredMap = input(false);
  readonly fullMap = input(false);
  readonly nativeCharts = input(false);
  readonly charts = input<PreviewChartData | null>(null);
  readonly status = input('');
  protected readonly image = computed(() =>
    (this.view().media?.kind ?? 'image') === 'image' ? mediaUrl(this.view().media?.source) : null
  );
  protected readonly categorical = computed(
    () => !!this.dataset() && isCategorical(this.dataset()!.indicator)
  );
  protected readonly top = computed(() =>
    this.dataset() ? ranking(this.dataset()!, this.year(), 3) : []
  );
  protected readonly figures = computed(() =>
    this.dataset()
      ? glanceFigures(
          this.dataset()!,
          factsFrom(this.dataset()!, this.year()),
          this.view().thresholds
        )
      : []
  );
  protected readonly categorySummary = computed(() =>
    this.dataset()
      ? factsFrom(this.dataset()!, this.year())
          .steps.map((s) => `${s.label} (${s.count})`)
          .join(', ')
      : ''
  );
  protected number(value: number | null) {
    return format(value, this.dataset()?.indicator.decimals ?? 1);
  }
  private readonly trend = computed(() => {
    const data = this.dataset();
    if (!data || isCategorical(data.indicator)) return null;
    const area = ranking(data, this.year(), 1)[0]?.area;
    const row = data.rows.find((r) => r.area.id === area?.id);
    if (!row) return null;
    // A gap is never bridged by an invented line.
    const points = data.indicator.years
      .filter((y) => y <= this.year())
      .map((year) => ({ year, value: valueFor(row, year) }));
    if (points.length < 2 || points.some((p) => p.value === null)) return null;
    return { area: row.area.name, points: points as { year: number; value: number }[] };
  });
  protected readonly trendLabel = computed(() => {
    const t = this.trend();
    return t ? `${t.area}, ${t.points[0].year} bis ${t.points.at(-1)!.year}` : '';
  });
  protected readonly trendPoints = computed(() => {
    const t = this.trend();
    if (!t) return '';
    const low = Math.min(...t.points.map((p) => p.value));
    const high = Math.max(...t.points.map((p) => p.value));
    return t.points
      .map(
        (p, i) =>
          `${8 + (i * 224) / (t.points.length - 1)},${72 - ((p.value - low) * 64) / (high - low || 1)}`
      )
      .join(' ');
  });
  protected readonly mapClassification = computed(() => {
    const data = this.dataset();
    return data
      ? resolveClassification(
          data.rows.map((r) => valueFor(r, this.year())),
          data.indicator,
          this.env.design.maps
        )
      : null;
  });
  protected readonly mapPaths = computed(() => {
    const data = this.dataset();
    if (!data) return [];
    type Point = [number, number];
    const rings = (geometry: unknown): Point[][] => {
      const g = geometry as { type?: string; coordinates?: unknown } | null;
      const polygons =
        g?.type === 'Polygon'
          ? [g.coordinates]
          : g?.type === 'MultiPolygon'
            ? (g.coordinates as unknown[])
            : [];
      return (polygons as unknown[])
        .flatMap((p) => (Array.isArray(p) ? p : []))
        .filter(
          (r): r is Point[] =>
            Array.isArray(r) &&
            r.every((v) => Array.isArray(v) && Number.isFinite(v[0]) && Number.isFinite(v[1]))
        );
    };
    const rows = data.rows.map((r) => ({ row: r, rings: rings(r.area.geometry) }));
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const { rings } of rows) {
      for (const ring of rings) {
        for (const [x, y] of ring) {
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
          minY = Math.min(minY, y);
          maxY = Math.max(maxY, y);
        }
      }
    }
    if (!Number.isFinite(minX)) return [];
    const latitude = (minY + maxY) / 2;
    const factor = Math.cos((latitude * Math.PI) / 180);
    const scale = Math.min(224 / ((maxX - minX) * factor || 1), 124 / (maxY - minY || 1));
    const offsetX = this.centeredMap() ? (240 - (maxX - minX) * factor * scale) / 2 : 8;
    const offsetY = this.centeredMap() ? (140 - (maxY - minY) * scale) / 2 : 8;
    const classes = this.mapClassification()!.classes;
    return rows
      .filter((r) => r.rings.length)
      .map(({ row, rings }) => ({
        id: row.area.id,
        label: `${row.area.name}, ${
          data.indicator.categories?.length
            ? (data.indicator.categories.find((c) => c.value === valueFor(row, this.year()))
                ?.label ?? 'keine Angabe')
            : `${this.number(valueFor(row, this.year()))} ${data.indicator.unit}`
        }`,
        fill: classOf(valueFor(row, this.year()), classes)?.colour ?? 'var(--surface-muted)',
        d: rings
          .map(
            (ring) =>
              ring
                .map(
                  ([x, y], i) =>
                    `${i ? 'L' : 'M'}${offsetX + (x - minX) * factor * scale},${offsetY + (maxY - y) * scale}`
                )
                .join(' ') + ' Z'
          )
          .join(' '),
      }));
  });
}
