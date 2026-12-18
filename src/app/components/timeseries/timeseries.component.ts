import { DesignContext } from 'app/services/organization-design/design-context.service';
import {
  Component,
  input,
  computed,
  inject,
  ElementRef,
  effect,
  viewChild,
  signal,
} from '@angular/core';
import type { Dataset, Measurement, Series as Reihe } from 'app/models/domain.models';
import { isCategorical } from 'app/models/domain.models';
import { ImageExport } from '../image-export/image-export.component';
import { canvasFor, captionedImage, rasterSvg } from 'app/util/image-export';
import { format } from 'app/util/thresholds';
import { formatDate, isAnnualSeries } from 'app/util/date-display';
import { SERIES_GEOMETRY } from 'app/util/data-view-geometry';

// SVG units: room for a ten-character date at 16px, including the end anchor and a gap.
const MIN_YEAR_TICK_SPACING = 130;

interface Point {
  x: number;
  y: number;
  year: number;
  date?: string;
  key: string;
  value: number;
  connected: boolean;
}

/**
 * Inline chart for an area's time series.
 *
 * Drawing the line and axis labels directly avoids a chart dependency and gives full
 * control over accessibility.
 *
 * The chart describes the trend in words and lists all values in a table below.
 */
@Component({
  selector: 'app-timeseries',
  imports: [ImageExport],
  templateUrl: './timeseries.component.html',
  styleUrls: ['./timeseries.component.scss'],
  host: {
    '(document:pointerdown)': 'closeOutside($event)',
    '(document:keydown.escape)': 'closePoint()',
  },
})
export class Series {
  private readonly designs = inject(DesignContext);
  private readonly designElement = inject<ElementRef<HTMLElement>>(ElementRef);
  private static nextTooltip = 0;
  protected readonly tooltipId = `timeseries-tooltip-${Series.nextTooltip++}`;
  readonly dataset = input.required<Dataset>();
  readonly showExport = input(true);
  readonly areaId = input.required<string>();
  protected readonly categorical = computed(() => isCategorical(this.dataset().indicator));
  private readonly figure = viewChild<ElementRef<SVGSVGElement>>('figure');
  private readonly activeSelection = signal<{
    dataset: Dataset;
    areaId: string;
    key: string;
  } | null>(null);
  protected readonly activePoint = computed(() => {
    const selected = this.activeSelection();
    return selected?.dataset === this.dataset() && selected.areaId === this.areaId()
      ? (this.punkte().find((point) => point.key === selected.key) ?? null)
      : null;
  });

  protected showPoint(point: Point): void {
    this.activeSelection.set({
      dataset: this.dataset(),
      areaId: this.areaId(),
      key: point.key,
    });
  }

  protected closePoint(): void {
    this.activeSelection.set(null);
  }

  protected closeOutside(event: PointerEvent): void {
    if (!(event.target instanceof Node) || !this.figure()?.nativeElement.contains(event.target))
      this.closePoint();
  }

  protected leavePoint(event: PointerEvent): void {
    // Touch generates pointerleave immediately after lifting the finger. Keep its tapped value.
    if (event.pointerType !== 'touch') this.closePoint();
  }

  protected pointAt(event: PointerEvent): void {
    if (event.type === 'pointermove' && event.pointerType === 'touch') return;
    const rect = this.figure()?.nativeElement.getBoundingClientRect();
    if (!rect?.width || !rect.height) return;
    const x = ((event.clientX - rect.left) / rect.width) * this.width;
    const y = ((event.clientY - rect.top) / rect.height) * this.hoehe;
    if (
      x < this.achseLinks() ||
      x > this.width - this.rand.rechts ||
      y < this.rand.high ||
      y > this.axisBottom()
    ) {
      this.closePoint();
      return;
    }
    const nearest = this.punkte().reduce<Point | null>(
      (best, point) => (!best || Math.abs(point.x - x) < Math.abs(best.x - x) ? point : best),
      null
    );
    if (nearest) this.showPoint(nearest);
  }

  protected pointKey(event: KeyboardEvent, point: Point): void {
    if (event.key === 'Escape') this.closePoint();
    else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.showPoint(point);
    }
  }
  private readonly exportSelection = computed(() => ({
    dataset: this.dataset(),
    area: this.areaId(),
  }));
  protected readonly exportState = () => this.exportSelection();
  protected readonly exportImage = async (current: () => boolean) => {
    const design = this.designs.forElement(this.designElement.nativeElement);
    const logo = this.designElement.nativeElement
      .closest('app-topic-view')
      ?.querySelector<HTMLImageElement>('img[data-organization-logo]');
    if (this.categorical()) throw new Error('Für Stufen ist kein Zahlenverlauf verfügbar.');
    const svg = this.figure()?.nativeElement;
    const height = svg ? Math.round((640 * this.hoehe) / this.width) : 60;
    const body = canvasFor(640, height, design);
    const ctx = body.getContext('2d')!;
    if (svg) {
      const image = await rasterSvg(svg);
      if (!current()) throw new Error('Die Darstellung wurde geändert. Bitte erneut exportieren.');
      ctx.drawImage(image, 0, 0, 640, height);
    } else ctx.fillText('Für dieses Gebiet liegen keine Werte vor.', 16, 30);
    const d = this.dataset();
    const dates = this.measurements()
      .map((value) => value.date ?? String(value.year))
      .sort();
    const period = dates.length
      ? `${formatDate(dates[0], this.annual())} bis ${formatDate(dates.at(-1)!, this.annual())}`
      : 'nicht angegeben';
    return captionedImage(
      body,
      {
        title: d.indicator.name,
        context: `${this.series()?.area.name || 'Kein Gebiet gewählt'}, ${d.spatialLevel.name}, Einheit: ${d.indicator.unit || 'nicht angegeben'}, Zeitraum: ${period}`,
        source: d.indicator.source || d.indicator.metadata?.source || 'nicht angegeben',
        legend: [{ text: this.description() }],
      },
      design,
      logo
    );
  };

  private readonly measuredWidth = signal<number>(SERIES_GEOMETRY.width);
  protected get width(): number {
    return this.measuredWidth();
  }

  constructor() {
    effect((onCleanup) => {
      const svg = this.figure()?.nativeElement;
      if (!svg || typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(([entry]) => {
        const width = Math.round(entry.contentRect.width);
        if (width > 0) this.measuredWidth.set(Math.min(width, SERIES_GEOMETRY.width));
      });
      observer.observe(svg);
      onCleanup(() => observer.disconnect());
    });
  }
  protected readonly hoehe = SERIES_GEOMETRY.height;
  private readonly rand = SERIES_GEOMETRY.padding;

  protected readonly series = computed<Reihe | undefined>(() =>
    this.dataset().rows.find((r) => r.area.id === this.areaId())
  );

  private time(value: Measurement): number {
    return Date.parse(value.date ?? `${value.year}-01-01`);
  }

  protected readonly measurements = computed(() =>
    [...(this.series()?.values ?? [])].sort((a, b) => this.time(a) - this.time(b))
  );
  private readonly annual = computed(() =>
    isAnnualSeries(this.measurements().map((value) => value.date ?? String(value.year)))
  );
  private readonly available = computed(() =>
    this.measurements().filter(
      (m): m is Measurement & { value: number } =>
        m.value !== null && Number.isFinite(m.value) && (!m.status || m.status === 'valid')
    )
  );

  protected readonly spread = computed(() => {
    const w = this.available().map((m) => m.value);
    if (w.length === 0) return { min: 0, max: 1 };
    const min = Math.min(...w);
    const max = Math.max(...w);
    const luft = (max - min) * 0.15 || 1;
    return { min: min >= 0 ? Math.max(0, min - luft) : min - luft, max: max + luft };
  });

  protected readonly punkte = computed<Point[]>(() => {
    const values = this.available();
    if (values.length === 0) return [];
    const { min, max } = this.spread();
    const innerWidth = this.width - this.achseLinks() - this.rand.rechts;
    const innerHeight = this.hoehe - this.rand.high - this.rand.low;
    const measurements = this.measurements();
    const start = this.time(measurements[0]);
    const duration = this.time(measurements.at(-1)!) - start;
    return values.map((m, i) => ({
      year: m.year,
      date: m.date,
      key: m.date ?? String(m.year),
      value: m.value,
      x: this.achseLinks() + (duration > 0 ? (this.time(m) - start) / duration : 0) * innerWidth,
      y: this.rand.high + innerHeight - ((m.value - min) / (max - min)) * innerHeight,
      connected: i > 0 && measurements[measurements.indexOf(m) - 1] === values[i - 1],
    }));
  });

  protected readonly linie = computed(() =>
    this.punkte()
      .map((p) => `${p.connected ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ')
  );

  /** Label years with minimum spacing and always include the last reference date. */
  protected readonly yearTicks = computed(() => {
    const p = this.punkte();
    if (p.length <= 1) return p;
    if (p.at(-1)!.x - p[0].x < MIN_YEAR_TICK_SPACING) return [p.at(-1)!];
    const ticks = [p[0]];
    for (const point of p.slice(1, -1)) {
      if (
        point.x - ticks.at(-1)!.x >= MIN_YEAR_TICK_SPACING &&
        p.at(-1)!.x - point.x >= MIN_YEAR_TICK_SPACING
      )
        ticks.push(point);
    }
    ticks.push(p.at(-1)!);
    return ticks;
  });

  protected readonly axisBottom = computed(() => this.hoehe - this.rand.low);
  protected readonly axisLabels = computed(() => {
    const { min, max } = this.spread();
    const hostStyle = getComputedStyle(this.designElement.nativeElement);
    const fontSize = parseFloat(hostStyle.getPropertyValue('--chart-axis-size')) || 16;
    const context = document.createElement('canvas').getContext('2d');
    if (context) context.font = fontSize + 'px ' + (hostStyle.fontFamily || 'sans-serif');
    const widthOf = (label: string) =>
      context?.measureText(label).width || fontSize * label.length * 0.64;
    const number = new Intl.NumberFormat('de', {
      notation: 'scientific',
      maximumFractionDigits: 2,
    });
    const label = (value: number) => {
      const full = this.show(value);
      return widthOf(full) + 12 > this.width * 0.55 ? number.format(value) : full;
    };
    const lower = label(min),
      upper = label(max);
    return {
      lower,
      upper,
      left: Math.max(this.rand.links, Math.ceil(Math.max(widthOf(lower), widthOf(upper))) + 12),
    };
  });
  protected readonly achseLinks = computed(() => this.axisLabels().left);
  protected readonly axisTop = computed(() => this.rand.high);

  /** Summarize the trend in one sentence for screen readers. */
  protected readonly description = computed(() => {
    const p = this.punkte();
    const i = this.dataset().indicator;
    if (p.length === 0) return 'Für dieses Gebiet liegen keine Werte vor.';
    const erst = p[0]!;
    const letzt = p.at(-1)!;
    const direction =
      letzt.value > erst.value
        ? 'gestiegen'
        : letzt.value < erst.value
          ? 'gesunken'
          : 'unverändert geblieben';
    return (
      `${i.name} für ${this.series()?.area.name}: ` +
      `von ${this.show(erst.value)} ${i.unit} ${erst.date && !this.annual() ? 'am' : 'im Jahr'} ${this.dateText(erst)} ` +
      `auf ${this.show(letzt.value)} ${i.unit} ${letzt.date && !this.annual() ? 'am' : 'im Jahr'} ${this.dateText(letzt)} ${direction}.` +
      (this.measurements().length > p.length
        ? ' Messlücken sind als Unterbrechungen dargestellt. Fehlende, unterdrückte oder ungültige Werte stehen in der Tabelle.'
        : '')
    );
  });

  protected dateText(value: { date?: string; year: number }): string {
    return formatDate(value.date ?? String(value.year), this.annual());
  }

  protected measurementText(value: Measurement): string {
    if (value.status === 'suppressed') return 'Wert unterdrückt';
    if (value.status === 'invalid' || (value.value !== null && !Number.isFinite(value.value)))
      return 'Wert ungültig';
    if (value.status === 'missing' || value.value === null) return 'Wert fehlt';
    return this.show(value.value);
  }

  protected show(value: number | null): string {
    return format(value, this.dataset().indicator.decimals);
  }
}
