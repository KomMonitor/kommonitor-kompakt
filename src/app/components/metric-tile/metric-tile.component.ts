import { Component, input, computed } from '@angular/core';
import { assess, format, type Thresholds } from 'app/util/thresholds';

/**
 * A metric tile shows a value, its unit, and how it compares.
 *
 * The tile gives the subject, value, type of measure, and comparison in that order.
 *
 * Text and a symbol convey the assessment alongside color. The tile is marked as a group
 * with a single description for screen readers.
 */
@Component({
  selector: 'app-metric-tile',
  host: { '[class.glance-item]': 'glance()' },
  templateUrl: './metric-tile.component.html',
  styleUrls: ['./metric-tile.component.scss'],
})
export class MetricTile {
  readonly label = input.required<string>();
  readonly value = input.required<number | null>();
  readonly unit = input<string>('');
  readonly decimals = input<number>(1);
  /**
   * Type of measure, such as "mean across 50 districts", to give the value context.
   */
  readonly kind = input<string>('');
  /** The spatial unit the value refers to. */
  readonly spatialLevel = input<string>('');
  readonly year = input<number | null>(null);
  readonly thresholds = input<Thresholds | undefined>(undefined);
  /**
   * Narrow variant for figures that support the statement instead of
   * carrying it. Same information, less weight.
   */
  readonly compact = input(false);
  /** Stronger assessment accent for the overview figures. */
  readonly glance = input(false);
  /** The surrounding group visibly supplies the same level and date. Accessible text retains both. */
  readonly sharedReference = input(false);
  /** Editing-only empty tile: keep the real structure without a value or assessment. */
  readonly preview = input(false);
  /** Only the highest-value role can carry an optional assessment in the glance row. */
  readonly previewRating = input(false);

  protected readonly assessment = computed(() =>
    assess(
      this.preview() ? null : this.value(),
      this.preview() ? undefined : this.thresholds(),
      this.unit()
    )
  );

  protected readonly displayValue = computed(() =>
    this.preview() ? '—' : format(this.value(), this.decimals())
  );

  /** A single sentence read aloud by screen readers. */
  protected readonly screenReaderText = computed(() => {
    if (this.preview()) return `${this.label()}, Vorschau ohne Daten`;
    const b = this.assessment();
    const teile = [this.label(), `${this.displayValue()} ${this.unit()}`.trim()];
    if (this.kind()) teile.push(this.kind());
    if (this.spatialLevel()) teile.push(this.spatialLevel());
    if (this.year()) teile.push(`Stand ${this.year()}`);
    if (b.range) teile.push(`Einordnung: ${b.text}, ${b.range}`);
    return teile.join(', ');
  });
}
