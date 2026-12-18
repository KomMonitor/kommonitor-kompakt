import { companionFigures, differenceUnit, direction, glanceFigures } from 'app/util/glance';
import { factsFrom, placeholderValues, statementDifferenceUnit } from 'app/util/facts';
import type { Category, Dataset } from 'app/models/domain.models';

function datasetWith(
  values: [string, number][],
  years = [2020, 2025],
  categories?: Category[]
): Dataset {
  return {
    indicator: {
      id: 'i1',
      name: 'Testindikator',
      unit: 'Prozent',
      interpretation: '',
      decimals: 1,
      spatialLevels: ['Test'],
      years,
      categories,
    },
    spatialLevel: { id: 'r1', name: 'Stadtteile' },
    rows: values.map(([name, value], i) => ({
      area: { id: `g${i}`, name },
      // Use a value two points lower in the first year to create a change.
      // With only one year, use the supplied value.
      values: years.map((j, k) => ({
        year: j,
        value: k === 0 && years.length > 1 ? value - 2 : value,
      })),
    })),
  };
}

describe('At-a-glance figures', () => {
  const dataset = datasetWith([
    ['Alpha', 30],
    ['Beta', 20],
    ['Gamma', 10],
  ]);
  const figures = glanceFigures(dataset, factsFrom(dataset, 2025));

  it('shows up to five populated metrics without claiming a city-wide total', () => {
    expect(figures.map((k) => k.label)).toEqual([
      'Höchster Wert',
      'Niedrigster Wert',
      'Gebietsmittelwert',
      'Deutlich über dem Mittel',
      'Veränderung seit 2020',
    ]);
  });
  it('adds the minimum and explicitly unweighted mean from the same measurements', () => {
    expect(figures[1]).toMatchObject({ value: 10, kind: 'Gamma', unit: 'Prozent' });
    expect(figures[2]).toMatchObject({
      value: 20,
      kind: 'Ungewichteter Mittelwert der 3 Gebiete mit Daten',
    });
  });
  it('does not produce numbers without measurements and counts only areas with valid values', () => {
    const missing = datasetWith([['Ohne Angabe', 5]], [2025]);
    missing.rows[0].values[0].value = null;
    expect(glanceFigures(missing, factsFrom(missing, 2025))).toEqual([]);
    const mixed = datasetWith(
      [
        ['Mit Daten', 7],
        ['Ohne Daten', 5],
      ],
      [2025]
    );
    mixed.rows[1].values[0].value = null;
    expect(
      glanceFigures(mixed, factsFrom(mixed, 2025)).find((k) => k.label === 'Gebietsmittelwert')
    ).toMatchObject({ value: 7, kind: 'Ungewichteter Mittelwert der 1 Gebiete mit Daten' });
  });

  it('names the area with the highest value', () => {
    expect(figures[0]).toMatchObject({ value: 30, unit: 'Prozent', kind: 'Alpha' });
  });

  it('omits the redundant range and names the areas above the mean', () => {
    expect(figures.map((figure) => figure.label)).not.toContain('Spannweite');
    expect(figures[3]).toMatchObject({ value: 1, unit: 'Gebiete' });
    expect(figures[3]!.kind).toBe('von 3 · Mittel 20,0 Prozent');
  });

  it('converts percentages to percentage points and names the direction', () => {
    expect(figures[4]).toMatchObject({ value: 2, unit: 'Prozentpunkte', kind: 'gestiegen' });
  });

  // Only the peak is measured in the same unit as the thresholds.
  it('evaluates only the peak value', () => {
    const mitSchwellen = glanceFigures(dataset, factsFrom(dataset, 2025), {
      lowerBound: 15,
      upperBound: 25,
      favourable: 'low',
    });
    expect(mitSchwellen[0]!.thresholds).toBeDefined();
    expect(mitSchwellen.slice(1).every((k) => k.thresholds === undefined)).toBe(true);
  });

  it('omits the change when there is only one year', () => {
    const einJahr = datasetWith([['Alpha', 30]], [2025]);
    expect(glanceFigures(einJahr, factsFrom(einJahr, 2025)).map((k) => k.label)).not.toContain(
      'Veränderung seit 2025'
    );
  });
});

describe('Figures for a categorical indicator', () => {
  const steps: Category[] = [
    { value: 1, label: 'hoher Status' },
    { value: 2, label: 'mittlerer Status' },
    { value: 3, label: 'sehr niedriger Status' },
  ];

  // The legend and chart already show category counts, so the tile would repeat them.
  it('shows no tile because the legend and chart say the same thing', () => {
    const dataset = datasetWith(
      [
        ['Alpha', 1],
        ['Beta', 2],
        ['Gamma', 3],
      ],
      [2025],
      steps
    );
    expect(glanceFigures(dataset, factsFrom(dataset, 2025))).toEqual([]);
  });

  // Category order reflects the publisher's classification. In Essen, the last category
  // is the least favourable, so describing it as the best would be misleading.
  it('does not claim an ordering of the levels', () => {
    const dataset = datasetWith([['Alpha', 3]], [2025], steps);
    const labels = glanceFigures(dataset, factsFrom(dataset, 2025)).map((k) => k.label);
    expect(labels).toEqual([]);
  });
});

describe('Companion figures', () => {
  // A companion indicator may use a different spatial unit and therefore a different area count.
  it('counts the companion indicator’s areas, not the lead indicator’s', () => {
    const companion = datasetWith(
      [
        ['Nord', 10],
        ['Süd', 20],
      ],
      [2025]
    );
    const [figure] = companionFigures([companion], () => 2025);
    expect(figure).toMatchObject({
      label: 'Testindikator',
      value: 15,
      kind: 'Ungewichteter Mittelwert der 2 Gebiete mit Daten',
    });
  });
  it('omits missing and categorical companion values', () => {
    const missing = datasetWith([['Ohne Angabe', 5]], [2025]);
    missing.rows[0].values[0].value = null;
    const categorical = datasetWith([['Stufe', 1]], [2025], [{ value: 1, label: 'Kategorie' }]);
    expect(companionFigures([missing, categorical], () => 2025)).toEqual([]);
  });
});

describe('Language of change', () => {
  it('shortens a unit that is actually a sentence', () => {
    expect(differenceUnit('Prozent')).toBe('Prozentpunkte');
    expect(differenceUnit('Personen')).toBe('Personen');
    expect(
      differenceUnit(
        'Personen im nicht-erwerbsfähigen Alter je 100 Personen im erwerbsfähigen Alter'
      )
    ).toBe('Punkte');
  });

  it('names even small actual changes', () => {
    expect(direction(0.01)).toBe('gestiegen');
    expect(direction(1)).toBe('gestiegen');
    expect(direction(-1)).toBe('gesunken');
  });
});

describe('Shared direction in tile and key statement', () => {
  it.each([0.01, -0.01, 0, 0.05, -0.05])(
    'applies the same rule without tolerance for %s',
    (difference) => {
      const data = datasetWith([['A', 10]]);
      const facts = { ...factsFrom(data, 2025), change: { since: 2020, difference } };
      const figure = glanceFigures(data, facts).find((item) =>
        item.label.startsWith('Veränderung')
      );
      expect(figure?.kind).toBe(placeholderValues(data, facts).richtung);
    }
  );
});

describe('Percentage-point units and non-positive means', () => {
  it.each(['%', ' % ', 'prozent', ' PROZENT '])('normalizes %s to percentage points', (unit) => {
    const dataset = datasetWith([['A', 12]]);
    dataset.indicator.unit = unit;
    expect(differenceUnit(unit)).toBe('Prozentpunkte');
    expect(statementDifferenceUnit(unit)).toBe(differenceUnit(unit));
    expect(glanceFigures(dataset, factsFrom(dataset, 2025)).at(-1)?.unit).toBe('Prozentpunkte');
  });
  it.each([
    [-10, -6],
    [-2, 2],
    [0, 0],
  ])('suppresses statements for a non-positive mean %s', (a, b) => {
    const dataset = datasetWith([
      ['A', a],
      ['B', b],
    ]);
    expect(
      glanceFigures(dataset, factsFrom(dataset, 2025)).map((item) => item.label)
    ).not.toContain('Deutlich über dem Mittel');
  });
});
