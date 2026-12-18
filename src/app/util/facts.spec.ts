import { factsFrom, fillIn, PLACEHOLDER_NAMES, unavailablePlaceholders } from 'app/util/facts';
import type { Dataset } from 'app/models/domain.models';

function datasetWith(values: [string, number][], years = [2020, 2025]): Dataset {
  return {
    indicator: {
      id: 'i1',
      name: 'Testindikator',
      unit: 'Prozent',
      interpretation: '',
      decimals: 1,
      spatialLevels: ['Test'],
      years,
    },
    spatialLevel: { id: 'r1', name: 'Test' },
    rows: values.map(([name, value], i) => ({
      area: { id: `g${i}`, name },
      values: years.map((j, k) => ({ year: j, value: k === 0 ? value - 2 : value })),
    })),
  };
}

describe('Facts from the data', () => {
  const dataset = datasetWith([
    ['Alpha', 30],
    ['Beta', 20],
    ['Gamma', 10],
  ]);
  const b = factsFrom(dataset, 2025);

  it('counts a value exactly one quarter above the positive mean', () => {
    const data = datasetWith([
      ['A', 3],
      ['B', 5],
    ]);
    expect(factsFrom(data, 2025).clearlyAbove).toBe(1);
  });

  it('finds the highest and lowest values', () => {
    expect(b.highest).toEqual({ name: 'Alpha', value: 30 });
    expect(b.lowest).toEqual({ name: 'Gamma', value: 10 });
  });

  it('calculates the mean and spread', () => {
    expect(b.mean).toBe(20);
    expect(b.spread).toBe(20);
  });

  it('counts areas clearly above the mean', () => {
    // The threshold is 1.25 times 20, or 25. Only Alpha exceeds it.
    expect(b.clearlyAbove).toBe(1);
  });

  it('detects the change since the first year', () => {
    expect(b.change).toEqual({ since: 2020, difference: 2 });
  });

  it('fills in placeholders from the data', () => {
    const text = fillIn(
      'In {deutlichDarueber} von {gebiete} Gebieten liegt der Wert deutlich über ' +
        'dem Durchschnitt von {mittel} {einheit}. Spitzenreiter ist {hoechster} ' +
        'mit {hoechsterWert} {einheit}.',
      dataset,
      b
    );
    expect(text).toBe(
      'In 1 von 3 Gebieten liegt der Wert deutlich über dem Durchschnitt von ' +
        '20,0 Prozent. Spitzenreiter ist Alpha mit 30,0 Prozent.'
    );
  });

  it('leaves unknown placeholders in place instead of swallowing them', () => {
    expect(fillIn('{unbekannt}', dataset, b)).toBe('{unbekannt}');
  });

  // The placeholder names are German on purpose: editors type them into their
  // texts. A rename pass over the source has silently broken them twice, and
  // both times every key statement stopped resolving without any error. This
  // test fails loudly instead.
  it.each([...PLACEHOLDER_NAMES])('resolves the placeholder {%s}', (name) => {
    const text = fillIn(`{${name}}`, dataset, b);
    expect(text).not.toBe(`{${name}}`);
  });
});

describe('Supported placeholders and temporal comparability', () => {
  it('finds the earliest earlier comparable year even when years are unsorted', () => {
    const dataset = datasetWith(
      [
        ['A', 10],
        ['B', 20],
      ],
      [2025, 2010, 2020, 2030]
    );
    dataset.rows[0]!.values = [
      { year: 2010, value: null },
      { year: 2020, value: 8 },
      { year: 2025, value: 10 },
      { year: 2030, value: 15 },
    ];
    dataset.rows[1]!.values = [
      { year: 2010, value: 9 },
      { year: 2020, value: 18 },
      { year: 2025, value: 20 },
      { year: 2030, value: 25 },
    ];
    expect(factsFrom(dataset, 2025).change).toEqual({ since: 2020, difference: 2 });
    expect(factsFrom(dataset, 2010).change).toBeNull();
  });
  it('never compares changing valid area sets or a year against itself', () => {
    const dataset = datasetWith(
      [
        ['A', 10],
        ['B', 20],
      ],
      [2020, 2025]
    );
    dataset.rows[0]!.values[0]!.value = null;
    dataset.rows[1]!.values[1]!.value = null;
    expect(factsFrom(dataset, 2025).change).toBeNull();
    const only = datasetWith([['A', 0]], [2025]);
    only.rows[0]!.values[0]!.value = 0;
    const facts = factsFrom(only, 2025);
    expect(facts.mean).toBe(0);
    expect(facts.change).toBeNull();
    expect(fillIn('{seit} {veraenderung} {richtung}', only, facts)).toBe(
      '[seit nicht verfügbar] [veraenderung nicht verfügbar] [richtung nicht verfügbar]'
    );
  });
  it('retains known and unknown names while reporting missing support', () => {
    const dataset = datasetWith([['A', 10]], [2025]);
    expect(
      unavailablePlaceholders(
        '{mittel} {seit} {seit} {unbekannt}',
        dataset,
        factsFrom(dataset, 2025)
      )
    ).toEqual(['seit', 'unbekannt']);
    expect(fillIn('{mittel} {unbekannt}', null, null)).toBe('[mittel nicht verfügbar] {unbekannt}');
  });
  it('resolves a real zero change and uses percentage points without a fabricated trend', () => {
    const dataset = datasetWith([['A', 0]], [2020, 2025]);
    dataset.rows[0]!.values = [
      { year: 2020, value: 0 },
      { year: 2025, value: 0 },
    ];
    expect(
      fillIn('{veraenderung} {veraenderungsEinheit} {richtung}', dataset, factsFrom(dataset, 2025))
    ).toBe('0,0 Prozentpunkte unverändert geblieben');
  });
  it('does not turn overflow or nonfinite measurements into numeric statements', () => {
    const dataset = datasetWith(
      [
        ['A', Number.MAX_VALUE],
        ['B', Number.MAX_VALUE],
      ],
      [2025]
    );
    expect(factsFrom(dataset, 2025).mean).toBeNull();
    dataset.rows[0]!.values[0]!.value = Number.NaN;
    dataset.rows[1]!.values[0]!.value = Number.POSITIVE_INFINITY;
    expect(fillIn('{mittel} {hoechsterWert}', dataset, factsFrom(dataset, 2025))).toBe(
      '[mittel nicht verfügbar] [hoechsterWert nicht verfügbar]'
    );
  });
});

describe('Unsupported placeholders', () => {
  it.each([
    [-10, -6],
    [-2, 2],
    [0, 0],
  ])('does not provide an unsupported placeholder for %s', (a, b) => {
    const dataset = datasetWith([
      ['A', a],
      ['B', b],
    ]);
    const facts = factsFrom(dataset, 2025);
    expect(unavailablePlaceholders('{deutlichDarueber}', dataset, facts)).toEqual([
      'deutlichDarueber',
    ]);
  });
});
