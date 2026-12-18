import { DesignContext } from 'app/services/organization-design/design-context.service';
import {
  Component,
  input,
  computed,
  signal,
  linkedSignal,
  inject,
  ElementRef,
} from '@angular/core';
import {
  areaLabel,
  average,
  categoryOf,
  distribution,
  isCategorical,
  valueFor,
  type Dataset,
} from 'app/models/domain.models';
import { ImageExport } from '../image-export/image-export.component';
import { canvasFor, captionedImage, wrappedLines } from 'app/util/image-export';
import { format } from 'app/util/thresholds';
import { INITIAL_RANKING_COUNT } from 'app/util/data-view-geometry';

/**
 * Ranking shown as horizontal bars.
 *
 * Expand the initial selection to see all available areas.
 *
 * For an indicator that assigns categories, show the distribution across categories.
 * Areas in the same category share the same rank.
 *
 * Screen readers skip the decorative bars. A keyboard-accessible table lists the values.
 */
@Component({
  selector: 'app-ranking',
  imports: [ImageExport],
  templateUrl: './ranking.component.html',
  styleUrls: ['./ranking.component.scss'],
})
export class Ranking {
  private readonly designs = inject(DesignContext);
  private readonly designElement = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly dataset = input.required<Dataset>();
  readonly showExport = input(true);
  readonly year = input.required<number>();
  readonly atMost = input<number>(INITIAL_RANKING_COUNT);
  private readonly exportSelection = computed(() => ({
    dataset: this.dataset(),
    year: this.year(),
    expanded: this.expanded(),
    parent: this.parentFilter(),
    limit: this.initialCount(),
    order: this.order(),
  }));
  protected readonly exportState = () => this.exportSelection();
  protected readonly exportImage = async () => {
    const design = this.designs.forElement(this.designElement.nativeElement);
    const logo = this.designElement.nativeElement
      .closest('app-topic-view')
      ?.querySelector<HTMLImageElement>('img[data-organization-logo]');
    const rows = this.sortierend()
      ? this.steps().map((s) => ({
          name: s.label,
          value: `${s.count} Gebiete (${this.show(s.share)} %)`,
          width: s.width,
          left: 0,
        }))
      : this.entries().map((e) => ({
          name: areaLabel(e.area),
          value: this.show(e.value),
          width: this.barWidth(e.value),
          left: this.barLeft(e.value),
        }));
    const width = 800;
    const margin = 12;
    const gap = 10;
    const innerWidth = width - 2 * margin;
    const measure = canvasFor(width, 1, design).getContext('2d')!;
    // Match the chart's text columns while reserving space for bars with long labels.
    const columnWidth = (field: 'name' | 'value', limit: number) =>
      Math.min(
        limit,
        Math.ceil(
          rows.reduce((max, row) => Math.max(max, measure.measureText(row[field]).width), 0)
        )
      );
    const nameWidth = columnWidth('name', innerWidth * 0.35);
    const valueWidth = columnWidth('value', innerWidth * 0.25);
    const trackStart = margin + nameWidth + gap;
    const valueStart = width - margin - valueWidth;
    const trackWidth = valueStart - gap - trackStart;
    const layout = rows.map((row) => {
      const names = wrappedLines(measure, row.name, nameWidth);
      const values = wrappedLines(measure, row.value, valueWidth);
      const height = Math.max(34, Math.max(names.length, values.length) * 22 + 10);
      return { ...row, names, values, height };
    });
    const body = canvasFor(
      width,
      Math.max(
        60,
        layout.reduce((sum, row) => sum + row.height, 20)
      ),
      design
    );
    const ctx = body.getContext('2d')!;
    const colour = design.tokens.primary;
    let y = 24;
    for (const row of layout) {
      ctx.fillStyle = design.tokens.text;
      row.names.forEach((line, i) => ctx.fillText(line, margin, y + i * 22));
      ctx.fillStyle = design.tokens.background;
      ctx.fillRect(trackStart, y - 13, trackWidth, 18);
      ctx.fillStyle = colour;
      ctx.fillRect(
        trackStart + (trackWidth * row.left) / 100,
        y - 13,
        (trackWidth * row.width) / 100,
        18
      );
      ctx.fillStyle = design.tokens.text;
      row.values.forEach((line, i) => ctx.fillText(line, valueStart, y + i * 22));
      if (!this.sortierend()) {
        ctx.strokeStyle = design.tokens.text;
        ctx.setLineDash([]);
        const zero = trackStart + (trackWidth * this.zeroPosition()) / 100;
        ctx.beginPath();
        ctx.moveTo(zero, y - 16);
        ctx.lineTo(zero, y + 10);
        ctx.stroke();
      }
      if (!this.sortierend() && this.linienlage() !== null) {
        ctx.strokeStyle = '#a5281b';
        ctx.setLineDash([4, 3]);
        const x = trackStart + (trackWidth * this.linienlage()!) / 100;
        ctx.beginPath();
        ctx.moveTo(x, y - 16);
        ctx.lineTo(x, y + 10);
        ctx.stroke();
      }
      y += row.height;
    }
    if (!rows.length) ctx.fillText('Keine Gebiete geliefert.', 12, 24);
    const d = this.dataset();
    return captionedImage(
      body,
      {
        title: d.indicator.name,
        context: `${d.spatialLevel.name}, ${this.year()}, Einheit: ${d.indicator.unit || 'nicht angegeben'}`,
        source: d.indicator.source || d.indicator.metadata?.source || 'nicht angegeben',
        legend: this.sortierend()
          ? [
              {
                text: 'Verteilung auf die Stufen. Innerhalb einer Stufe gibt es keine Reihenfolge.',
                colour,
              },
            ]
          : [
              {
                text: `${this.entries().length} von ${this.total()} Gebieten. Keine Angabe bedeutet fehlender Wert. Durchgezogene Nullachse: negative Werte links, positive Werte rechts.`,
                colour,
              },
              {
                text: `Gestrichelte Linie: Durchschnitt ${this.show(this.mean())}`,
                colour: '#a5281b',
              },
            ],
      },
      design,
      logo
    );
  };

  /** Whether the indicator assigns categories. */
  protected readonly sortierend = computed(() => isCategorical(this.dataset().indicator));

  protected readonly expanded = linkedSignal({
    source: () => ({ dataset: this.dataset(), year: this.year() }),
    computation: () => false,
  });
  protected readonly initialCount = computed(() => Math.max(1, Math.floor(this.atMost()) || 15));
  protected readonly allEntries = computed(() => {
    const ranks = new Map<number, number>();
    return this.dataset()
      .rows.map((row) => ({ area: row.area, value: valueFor(row, this.year()) }))
      .sort((a, b) => {
        if (a.value === null && b.value !== null) return 1;
        if (a.value !== null && b.value === null) return -1;
        return (
          (b.value ?? 0) - (a.value ?? 0) ||
          a.area.name.localeCompare(b.area.name, 'de') ||
          a.area.id.localeCompare(b.area.id, 'de')
        );
      })
      .map((entry, index) => {
        if (entry.value !== null && !ranks.has(entry.value)) ranks.set(entry.value, index + 1);
        return { ...entry, rank: entry.value === null ? null : ranks.get(entry.value)! };
      });
  });
  /** Parent spatial units assigned to the available areas. */
  protected readonly parents = computed(() =>
    [
      ...new Set(this.dataset().rows.flatMap((row) => (row.area.parent ? [row.area.parent] : []))),
    ].sort((a, b) => a.localeCompare(b, 'de'))
  );
  /** Parent spatial unit filter for the expanded list. An empty value includes all areas. */
  protected readonly parentFilter = linkedSignal({
    source: () => ({ dataset: this.dataset(), year: this.year() }),
    computation: () => '',
  });
  protected readonly tableSortFields = [
    { key: 'name', label: 'Gebiet' },
    { key: 'value', label: 'Wert' },
  ] as const;
  protected readonly order = signal<{ field: 'name' | 'value'; ascending: boolean }>({
    field: 'value',
    ascending: false,
  });
  protected toggleOrder(field: 'name' | 'value'): void {
    this.order.update((current) => ({
      field,
      ascending: field !== current.field || !current.ascending,
    }));
  }
  protected readonly entries = computed(() => {
    const parent = this.parentFilter();
    const entries = this.expanded()
      ? this.allEntries().filter((entry) => !parent || entry.area.parent === parent)
      : this.allEntries().slice(0, this.initialCount());
    const { field, ascending } = this.order();
    if (field === 'name') {
      const direction = ascending ? 1 : -1;
      return entries.sort(
        (a, b) => direction * areaLabel(a.area).localeCompare(areaLabel(b.area), 'de')
      );
    }
    // The value ranking already defines descending order and deterministic ties.
    return ascending
      ? entries.sort((a, b) => (a.value ?? Infinity) - (b.value ?? Infinity))
      : entries;
  });
  protected setParentFilter(event: Event): void {
    this.parentFilter.set((event.target as HTMLSelectElement).value);
  }
  protected toggleAll(): void {
    this.expanded.update((value) => !value);
  }

  protected readonly mean = computed(() => average(this.dataset(), this.year()));

  /** Area counts by category, shown in place of the ranking. */
  protected readonly steps = computed(() => {
    const d = distribution(this.dataset(), this.year());
    const groesste = Math.max(...d.steps.map((s) => s.count), 1);
    const groups = d.steps.map((s) => ({
      label: s.category.label,
      value: String(s.category.value),
      count: s.count,
      share: d.total > 0 ? (s.count / d.total) * 100 : 0,
      width: (s.count / groesste) * 100,
    }));
    const unassigned = this.dataset().rows.filter((row) => {
      const value = valueFor(row, this.year());
      return value !== null && categoryOf(this.dataset(), row, this.year()) === null;
    }).length;
    for (const group of [
      { label: 'Keine zugeordnete Stufe', value: 'unassigned', count: unassigned },
      { label: 'Keine Angabe', value: 'missing', count: d.without },
    ]) {
      if (group.count > 0)
        groups.push({ ...group, share: (group.count / d.total) * 100, width: 0 });
    }
    const max = Math.max(...groups.map((group) => group.count), 1);
    return groups.map((group) => ({ ...group, width: (group.count / max) * 100 }));
  });

  protected readonly withoutValue = computed(
    () => distribution(this.dataset(), this.year()).without
  );

  /** Areas within a category, listed alphabetically. */
  protected areasOf(value: string) {
    const year = this.year();
    return this.dataset()
      .rows.filter((r) => {
        const w = valueFor(r, year);
        if (value === 'missing') return w === null;
        if (value === 'unassigned')
          return w !== null && categoryOf(this.dataset(), r, year) === null;
        return w !== null && String(categoryOf(this.dataset(), r, year)?.value) === value;
      })
      .map((r) => areaLabel(r.area))
      .sort((a, b) => a.localeCompare(b, 'de'));
  }

  /** Shared value range including zero, even when all values are negative. */
  private readonly scale = computed(() => {
    const values = this.allEntries().map((entry) => entry.value ?? 0);
    const min = Math.min(...values, 0);
    const max = Math.max(...values, 0);
    return { min, range: max - min || 1 };
  });

  private position(value: number): number {
    const { min, range } = this.scale();
    return ((value - min) / range) * 100;
  }

  protected readonly zeroPosition = computed(() => this.position(0));

  protected barLeft(value: number | null): number {
    return this.position(Math.min(value ?? 0, 0));
  }

  protected barWidth(value: number | null): number {
    return value === null ? 0 : (Math.abs(value) / this.scale().range) * 100;
  }

  /** Position of the comparison line as a percentage of the bar width. */
  protected readonly linienlage = computed(() => {
    const m = this.mean();
    return m !== null ? this.position(m) : null;
  });

  protected readonly label = areaLabel;

  protected show(value: number | null): string {
    return format(value, this.dataset().indicator.decimals);
  }

  protected readonly total = computed(() => this.dataset().rows.length);
}
