/**
 * Derives the sentences that appear in a view from the data.
 *
 * The design calls for prose in several places: "the main point in one
 * sentence", the interpretation, the description of the trend. Those texts
 * must carry the actual figures rather than invented ones.
 *
 * The frame stays editorial: the editorial side writes the sentence, the
 * application fills the placeholders from the data. That keeps the
 * interpretation with the people who answer for it, and the figures right.
 */
import type { Dataset } from 'app/models/domain.models';
import { average, distribution, isCategorical, ranking, valueFor } from 'app/models/domain.models';
import { format } from 'app/util/thresholds';

export interface Facts {
  year: number;
  mean: number | null;
  highest: { name: string; value: number } | null;
  lowest: { name: string; value: number } | null;
  /** How many areas sit clearly above the mean. */
  clearlyAbove: number;
  /** Change since the earliest earlier year with exactly the same valid areas. */
  change: { since: number; difference: number } | null;
  spread: number | null;
  /**
   * The steps and their counts, for an indicator that sorts rather than
   * measures. Empty otherwise.
   *
   * Mean, spread and change stay null for such an indicator: there is no
   * meaningful average of "mittlerer Status" and "niedriger Status", and a
   * text that printed one would be wrong rather than merely unhelpful.
   */
  steps: { label: string; count: number }[];
}

/** A quarter above a positive mean. No relative claim is defined for a nonpositive mean. */
const CLEARLY_ABOVE = 1.25;

export function factsFrom(dataset: Dataset, year: number): Facts {
  if (isCategorical(dataset.indicator)) {
    return {
      year,
      mean: null,
      highest: null,
      lowest: null,
      clearlyAbove: 0,
      change: null,
      spread: null,
      steps: distribution(dataset, year).steps.map((s) => ({
        label: s.category.label,
        count: s.count,
      })),
    };
  }

  const list = ranking(dataset, year, dataset.rows.length);
  const finite = (value: number | null) =>
    value !== null && Number.isFinite(value) ? value : null;
  const mean = finite(average(dataset, year));
  const currentAreas = dataset.rows.filter((row) => valueFor(row, year) !== null);
  const firstYear = [...new Set(dataset.indicator.years)]
    .filter((candidate) => candidate < year)
    .sort((a, b) => a - b)
    .find(
      (candidate) =>
        currentAreas.length > 0 &&
        dataset.rows.every(
          (row) => (valueFor(row, candidate) !== null) === (valueFor(row, year) !== null)
        ) &&
        finite(average(dataset, candidate)) !== null
    );
  const back = firstYear !== undefined ? finite(average(dataset, firstYear)) : null;
  const difference = back !== null && mean !== null ? finite(mean - back) : null;

  return {
    year,
    mean,
    highest: list[0] ? { name: list[0].area.name, value: list[0].value } : null,
    lowest: list.at(-1) ? { name: list.at(-1)!.area.name, value: list.at(-1)!.value } : null,
    clearlyAbove:
      mean === null || mean <= 0 ? 0 : list.filter((e) => e.value >= mean * CLEARLY_ABOVE).length,
    change:
      difference !== null && firstYear !== undefined ? { since: firstYear, difference } : null,
    spread: list.length > 1 ? finite(list[0]!.value - list.at(-1)!.value) : null,
    steps: [],
  };
}

/**
 * Every placeholder the editorial side may use in a text template.
 *
 * These names are deliberately German and must stay that way: they are not
 * code, they are what editors type into their sentences. Renaming one breaks
 * every key statement already written. A test in facts.spec.ts asserts that
 * each of them still resolves — see the comment there before touching this.
 */
export const PLACEHOLDER_NAMES = [
  'raumebene',
  'jahr',
  'mittel',
  'einheit',
  'hoechster',
  'hoechsterWert',
  'niedrigster',
  'niedrigsterWert',
  'deutlichDarueber',
  'spannweite',
  'seit',
  'veraenderung',
  'veraenderungsEinheit',
  'richtung',
  'gebiete',
  // Populated only for categorical indicators.
  'stufen',
  'ersteStufe',
  'ersteStufeAnzahl',
  'letzteStufe',
  'letzteStufeAnzahl',
  'haeufigsteStufe',
  'haeufigsteStufeAnzahl',
] as const;

export type PlaceholderName = (typeof PLACEHOLDER_NAMES)[number];

export function statementDifferenceUnit(unit: string): string {
  return /^(prozent|%)$/i.test(unit.trim()) ? 'Prozentpunkte' : unit.trim();
}

/** Direction follows the actual difference; no unit-independent tolerance is assumed. */
export function changeDirection(difference: number): string {
  return difference > 0 ? 'gestiegen' : difference < 0 ? 'gesunken' : 'unverändert geblieben';
}

/** A null value cannot substantiate a statement and must never become a zero. */
export function placeholderValues(
  dataset: Dataset,
  facts: Facts
): Record<PlaceholderName, string | null> {
  const n = dataset.indicator.decimals;
  const z = (w: number | null) => (w !== null && Number.isFinite(w) ? format(w, n) : null);
  const d = facts.change?.difference;

  const steps = facts.steps;
  const first = steps[0];
  const last = steps.at(-1);
  const labeledSteps = steps.filter((step) => step.label.trim());
  const mostCommon = labeledSteps.reduce<(typeof steps)[number] | undefined>(
    (a, b) => (a === undefined || b.count > a.count ? b : a),
    undefined
  );

  const hasSteps = labeledSteps.some((step) => step.count > 0);
  const differenceUnit = statementDifferenceUnit(dataset.indicator.unit);

  return {
    raumebene: dataset.spatialLevel.name.trim() || null,
    jahr: dataset.indicator.years.includes(facts.year) ? String(facts.year) : null,
    mittel: z(facts.mean),
    einheit: dataset.indicator.unit.trim() || null,
    hoechster: facts.highest?.name.trim() || null,
    hoechsterWert: z(facts.highest?.value ?? null),
    niedrigster: facts.lowest?.name.trim() || null,
    niedrigsterWert: z(facts.lowest?.value ?? null),
    deutlichDarueber: facts.mean !== null && facts.mean > 0 ? String(facts.clearlyAbove) : null,
    spannweite: z(facts.spread),
    seit: facts.change ? String(facts.change.since) : null,
    veraenderung: d !== undefined ? z(Math.abs(d)) : null,
    veraenderungsEinheit: facts.change ? differenceUnit || null : null,
    richtung: d === undefined ? null : changeDirection(d),
    gebiete: String(dataset.rows.length),
    // Quote category labels as published to avoid changing their grammatical form.
    stufen: hasSteps ? labeledSteps.map((s) => `${s.count} × „${s.label}“`).join(', ') : null,
    ersteStufe: hasSteps ? first?.label.trim() || null : null,
    ersteStufeAnzahl: hasSteps && first?.label.trim() ? String(first.count) : null,
    letzteStufe: hasSteps ? last?.label.trim() || null : null,
    letzteStufeAnzahl: hasSteps && last?.label.trim() ? String(last.count) : null,
    haeufigsteStufe: hasSteps ? mostCommon?.label.trim() || null : null,
    haeufigsteStufeAnzahl: hasSteps && mostCommon ? String(mostCommon.count) : null,
  };
}

/** All unavailable or unknown tokens used by a preserved editorial template. */
export function unavailablePlaceholders(
  template: string,
  dataset: Dataset | null,
  facts: Facts | null
): string[] {
  const values = dataset && facts ? placeholderValues(dataset, facts) : null;
  return [...new Set([...template.matchAll(/\{(\w+)\}/g)].map((match) => match[1]!))].filter(
    (name) => !values || values[name as PlaceholderName] == null
  );
}

/** Missing known values stay visibly unavailable, unknown names stay intact. */
export function fillIn(template: string, dataset: Dataset | null, facts: Facts | null): string {
  const values = dataset && facts ? placeholderValues(dataset, facts) : null;

  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    PLACEHOLDER_NAMES.includes(name as PlaceholderName)
      ? (values?.[name as PlaceholderName] ?? `[${name} nicht verfügbar]`)
      : whole
  );
}
