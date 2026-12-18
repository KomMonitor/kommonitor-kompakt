/**
 * Which figures the "Auf einen Blick" row of a topic view shows.
 *
 * Deliberately not a row of means. Social planning asks where conditions
 * come apart, and an average over all areas hides exactly that. The row
 * names the highest and lowest values, the explicitly unweighted area mean,
 * outliers and change. Missing data never turns
 * into a fabricated zero or an aggregate city value.
 *
 * Kept out of the component on purpose: the choice of figures is one
 * editorial decision, it belongs in one place, and here it can be checked
 * without rendering anything.
 */
import type { Dataset } from 'app/models/domain.models';
import { average, isCategorical, valueFor } from 'app/models/domain.models';
import { changeDirection, statementDifferenceUnit, type Facts } from 'app/util/facts';
import { format, type Thresholds } from 'app/util/thresholds';

/** One figure in the row. */
export interface GlanceFigure {
  indicatorId?: string;
  label: string;
  value: number | null;
  unit: string;
  decimals: number;
  /** What kind of number this is. Without it a figure has no footing. */
  kind: string;
  spatialLevel: string;
  year: number;
  thresholds?: Thresholds;
}

/**
 * How a change is named.
 *
 * Percent becomes percentage points. And where the unit is in truth a whole
 * sentence — Essen writes "Personen im nicht-erwerbsfähigen Alter je 100
 * Personen im erwerbsfähigen Alter" for its dependency index — it is called
 * "Punkte" here. Put into a figure it would otherwise be unreadable. The
 * full unit stays in the legend and in the table of sources.
 */
export function differenceUnit(unit: string): string {
  const normalized = statementDifferenceUnit(unit);
  return normalized.length > 24 ? 'Punkte' : normalized;
}

/** Where the trend is heading, in words. */
export const direction = changeDirection;

/**
 * The figures of the lead indicator.
 *
 * Only the peak carries a rating: it is the one figure measured in the unit
 * the thresholds are written in. A spread, a count of areas and a change
 * are not, and a traffic light on them would be invented.
 */
export function glanceFigures(
  dataset: Dataset,
  facts: Facts,
  thresholds?: Thresholds
): GlanceFigure[] {
  const spatialLevel = dataset.spatialLevel.name;
  const year = facts.year;
  const unit = dataset.indicator.unit;
  const decimals = dataset.indicator.decimals;
  const areas = dataset.rows.filter((row) => valueFor(row, year) !== null).length;
  const figures: GlanceFigure[] = [];

  // A sorting indicator gets no figures at all. Its legend sits directly
  // above and already names every step with its count, and the chart below
  // shows the same distribution again. A tile here would be the third
  // telling of one fact, which is what stopped the row from being a glance
  // in the first place. Companion figures are unaffected and still appear.
  if (isCategorical(dataset.indicator)) return [];

  if (facts.highest) {
    figures.push({
      label: 'Höchster Wert',
      value: facts.highest.value,
      unit,
      decimals,
      kind: facts.highest.name,
      spatialLevel,
      year,
      thresholds,
    });
  }

  if (facts.lowest) {
    figures.push({
      label: 'Niedrigster Wert',
      value: facts.lowest.value,
      unit,
      decimals,
      kind: facts.lowest.name,
      spatialLevel,
      year,
    });
  }
  if (facts.mean !== null) {
    figures.push({
      label: 'Gebietsmittelwert',
      value: facts.mean,
      unit,
      decimals,
      kind: `Ungewichteter Mittelwert der ${areas} Gebiete mit Daten`,
      spatialLevel,
      year,
    });
  }
  if (facts.mean !== null && facts.mean > 0) {
    figures.push({
      label: 'Deutlich über dem Mittel',
      value: facts.clearlyAbove,
      unit: 'Gebiete',
      decimals: 0,
      kind: `von ${areas} · Mittel ${format(facts.mean, decimals)} ${unit}`.trim(),
      spatialLevel,
      year,
    });
  }

  // Only where there is a second year to compare against. On a single
  // year the calculation compares the year with itself and arrives at
  // zero, which reads as "unverändert geblieben" and states nothing.
  if (facts.change && facts.change.since !== facts.year) {
    const d = facts.change.difference;
    figures.push({
      label: `Veränderung seit ${facts.change.since}`,
      value: d < 0 ? -d : d,
      unit: differenceUnit(unit),
      decimals,
      kind: direction(d),
      spatialLevel,
      year,
    });
  }

  return figures;
}

/**
 * The figures of the companion indicators.
 *
 * Held apart from the row above on purpose. They describe a different
 * indicator, and standing in the same row in the same shape they competed
 * with the figures that carry the answer.
 */
export function companionFigures(companions: readonly Dataset[], yearOf: (d: Dataset) => number) {
  return companions.flatMap<GlanceFigure>((companion) => {
    const year = yearOf(companion);
    const value = isCategorical(companion.indicator) ? null : average(companion, year);
    if (value === null) return [];
    const count = companion.rows.filter((row) => valueFor(row, year) !== null).length;
    return [
      {
        indicatorId: companion.indicator.id,
        label: companion.indicator.name,
        value,
        unit: companion.indicator.unit,
        decimals: companion.indicator.decimals,
        // Its own number of areas: a companion may well sit on a level with
        // a different count than the lead indicator.
        kind: `Ungewichteter Mittelwert der ${count} Gebiete mit Daten`,
        spatialLevel: companion.spatialLevel.name,
        year,
      },
    ];
  });
}
