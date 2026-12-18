import { availablePlaceholders, initialStatementExample } from './placeholders';
import type { Dataset } from 'app/models/domain.models';

function dataset(): Dataset {
  return {
    indicator: {
      id: 'i',
      name: 'Anteil',
      unit: '%',
      interpretation: '',
      decimals: 1,
      years: [2025],
      spatialLevels: ['Stadtteile'],
    },
    spatialLevel: { id: 'level', name: 'Stadtteile' },
    rows: [
      { area: { id: 'a', name: 'A' }, values: [{ year: 2025, value: 1 }] },
      { area: { id: 'b', name: 'B' }, values: [{ year: 2025, value: 1 }] },
    ],
  };
}

describe('supported placeholder content', () => {
  it('offers tied extremes honestly and omits thresholds from older saved views and unavailable change', () => {
    const choices = availablePlaceholders(dataset(), 2025);
    expect(choices.find((choice) => choice.mark === '{mittel}')?.label).toBe('Mittelwert');
    expect(choices.find((choice) => choice.mark === '{mittel}')?.value).toBe('1,0');
    expect(choices.find((choice) => choice.mark === '{mittel}')?.displayValue).toBe('1,0 %');
    expect(choices.find((choice) => choice.mark === '{gebiete}')?.displayValue).toBe('2 Gebiete');
    expect(choices.find((choice) => choice.mark === '{jahr}')?.displayValue).toBe('Datenjahr 2025');
    expect(choices.find((choice) => choice.mark === '{hoechster}')?.label).toBe(
      'Gebiet mit Höchstwert'
    );
    expect(choices.map((choice) => choice.mark)).not.toEqual(
      expect.arrayContaining(['{deutlichDarueber}', '{richtung}'])
    );
  });
  it('offers observed category distributions without invented numeric statistics', () => {
    const source = dataset();
    source.indicator.categories = [
      { value: 1, label: 'Niedrig' },
      { value: 2, label: 'Hoch' },
    ];
    const marks = availablePlaceholders(source, 2025).map((choice) => choice.mark);
    expect(marks).toContain('{stufen}');
    for (const mark of ['{mittel}', '{hoechster}', '{niedrigster}', '{spannweite}', '{richtung}'])
      expect(marks).not.toContain(mark);
    source.rows.forEach((row) => (row.values[0]!.value = null));
    expect(availablePlaceholders(source, 2025).map((choice) => choice.mark)).not.toContain(
      '{stufen}'
    );
  });
});

describe('data-supported initial statement', () => {
  it('uses only available numerical tokens and omits an absent unit', () => {
    const source = dataset();
    expect(initialStatementExample(availablePlaceholders(source, 2025))).toBe(
      'Der ungewichtete Mittelwert der Gebiete beträgt {mittel} {einheit}.'
    );
    source.indicator.unit = '  ';
    expect(initialStatementExample(availablePlaceholders(source, 2025))).toBe(
      'Der ungewichtete Mittelwert der Gebiete beträgt {mittel}.'
    );
    source.rows.forEach((row) => (row.values[0]!.value = null));
    expect(initialStatementExample(availablePlaceholders(source, 2025))).toBe('');
  });
  it('uses observed labeled categories and never whitespace-only choices', () => {
    const source = dataset();
    source.indicator.categories = [{ value: 1, label: 'Niedrig' }];
    expect(initialStatementExample(availablePlaceholders(source, 2025))).toBe(
      'Die Gebietsanzahl je gelieferter Stufe beträgt {stufen}.'
    );
    source.indicator.categories = [{ value: 1, label: '  ' }];
    expect(initialStatementExample(availablePlaceholders(source, 2025))).toBe('');
    expect(availablePlaceholders(source, 2025).every((choice) => !!choice.value.trim())).toBe(true);
  });
});
