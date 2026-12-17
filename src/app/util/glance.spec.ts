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

describe('Kennzahlen auf einen Blick', () => {
  const dataset = datasetWith([
    ['Alpha', 30],
    ['Beta', 20],
    ['Gamma', 10],
  ]);
  const figures = glanceFigures(dataset, factsFrom(dataset, 2025));

  it('zeigt bis zu fünf belegte Kennzahlen ohne einen Stadtgesamtwert zu behaupten', () => {
    expect(figures.map((k) => k.label)).toEqual([
      'Höchster Wert',
      'Niedrigster Wert',
      'Gebietsmittelwert',
      'Deutlich über dem Mittel',
      'Veränderung seit 2020',
    ]);
  });
  it('ergänzt Minimum und ausdrücklich ungewichteten Mittelwert aus denselben Messwerten', () => {
    expect(figures[1]).toMatchObject({ value: 10, kind: 'Gamma', unit: 'Prozent' });
    expect(figures[2]).toMatchObject({
      value: 20,
      kind: 'Ungewichteter Mittelwert der 3 Gebiete mit Daten',
    });
  });
  it('erzeugt keine Zahlen ohne Messwerte und zählt nur Gebiete mit gültigem Wert', () => {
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

  it('nennt beim höchsten Wert das Gebiet', () => {
    expect(figures[0]).toMatchObject({ value: 30, unit: 'Prozent', kind: 'Alpha' });
  });

  it('lässt die redundante Spannweite aus und benennt die Gebiete über dem Mittel', () => {
    expect(figures.map((figure) => figure.label)).not.toContain('Spannweite');
    expect(figures[3]).toMatchObject({ value: 1, unit: 'Gebiete' });
    expect(figures[3]!.kind).toBe('von 3 · Mittel 20,0 Prozent');
  });

  it('macht aus Prozent Prozentpunkte und benennt die Richtung', () => {
    expect(figures[4]).toMatchObject({ value: 2, unit: 'Prozentpunkte', kind: 'gestiegen' });
  });

  // Only the peak is measured in the same unit as the thresholds.
  it('bewertet allein den Spitzenwert', () => {
    const mitSchwellen = glanceFigures(dataset, factsFrom(dataset, 2025), {
      lowerBound: 15,
      upperBound: 25,
      favourable: 'low',
    });
    expect(mitSchwellen[0]!.thresholds).toBeDefined();
    expect(mitSchwellen.slice(1).every((k) => k.thresholds === undefined)).toBe(true);
  });

  it('lässt die Veränderung weg, wenn es nur ein Jahr gibt', () => {
    const einJahr = datasetWith([['Alpha', 30]], [2025]);
    expect(glanceFigures(einJahr, factsFrom(einJahr, 2025)).map((k) => k.label)).not.toContain(
      'Veränderung seit 2025'
    );
  });
});

describe('Kennzahlen bei einem sortierenden Indikator', () => {
  const steps: Category[] = [
    { value: 1, label: 'hoher Status' },
    { value: 2, label: 'mittlerer Status' },
    { value: 3, label: 'sehr niedriger Status' },
  ];

  // The legend and chart already show category counts, so the tile would repeat them.
  it('zeigt gar keine Kachel, weil Legende und Diagramm dasselbe sagen', () => {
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
  it('behauptet keine Rangfolge der Stufen', () => {
    const dataset = datasetWith([['Alpha', 3]], [2025], steps);
    const labels = glanceFigures(dataset, factsFrom(dataset, 2025)).map((k) => k.label);
    expect(labels).toEqual([]);
  });
});

describe('Begleitzahlen', () => {
  // A companion indicator may use a different spatial unit and therefore a different area count.
  it('zählt die Gebiete des Begleitindikators, nicht die des Leitindikators', () => {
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
  it('lässt fehlende und kategoriale Begleitwerte aus', () => {
    const missing = datasetWith([['Ohne Angabe', 5]], [2025]);
    missing.rows[0].values[0].value = null;
    const categorical = datasetWith([['Stufe', 1]], [2025], [{ value: 1, label: 'Kategorie' }]);
    expect(companionFigures([missing, categorical], () => 2025)).toEqual([]);
  });
});

describe('Sprache der Veränderung', () => {
  it('kürzt eine Einheit, die in Wahrheit ein Satz ist', () => {
    expect(differenceUnit('Prozent')).toBe('Prozentpunkte');
    expect(differenceUnit('Personen')).toBe('Personen');
    expect(
      differenceUnit(
        'Personen im nicht-erwerbsfähigen Alter je 100 Personen im erwerbsfähigen Alter'
      )
    ).toBe('Punkte');
  });

  it('benennt auch kleine tatsächliche Veränderungen', () => {
    expect(direction(0.01)).toBe('gestiegen');
    expect(direction(1)).toBe('gestiegen');
    expect(direction(-1)).toBe('gesunken');
  });
});

describe('Gemeinsame Richtung in Kachel und Kernaussage', () => {
  it.each([0.01, -0.01, 0, 0.05, -0.05])(
    'verwendet für %s dieselbe Regel ohne Toleranz',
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

describe('Detailfix F07 und F10', () => {
  it.each(['%', ' % ', 'prozent', ' PROZENT '])('F07 normalisiert %s zu Prozentpunkten', (unit) => {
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
  ])('F10 unterdrückt Aussagen bei nichtpositivem Mittel %s', (a, b) => {
    const dataset = datasetWith([
      ['A', a],
      ['B', b],
    ]);
    expect(
      glanceFigures(dataset, factsFrom(dataset, 2025)).map((item) => item.label)
    ).not.toContain('Deutlich über dem Mittel');
  });
});
