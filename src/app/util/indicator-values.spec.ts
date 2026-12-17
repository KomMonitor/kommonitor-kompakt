import { decimalPlaces, indicatorDate, prepareValue, valueAtDate } from './indicator-values';
import { format } from './thresholds';
import { toIndicator, toSeries } from 'app/services/data-management/data-management.mapper';
import { average, ranking, valueFor, type Dataset } from 'app/models/domain.models';

describe('Werte ohne implizite Zahlkonvertierung', () => {
  it.each([0, -0, '0', ' 0 ', 0.001, -0.001, '12.75', '1e-3'])('erhält endliche Zahl %s', (raw) => {
    expect(prepareValue(raw)).toEqual({ value: Number(raw), status: 'valid' });
  });
  it.each([null, undefined, '', '  ', '\t'])('trennt fehlend %s von null', (raw) => {
    expect(prepareValue(raw)).toEqual({ value: null, status: 'missing' });
  });
  it.each([NaN, Infinity, -Infinity, true, false, [], [1], {}, '12,5', '0x10', '12abc', 'NoData'])(
    'verwirft ungültig %s',
    (raw) => {
      expect(prepareValue(raw)).toEqual({ value: null, status: 'invalid' });
    }
  );
  it('unterdrückt nur explizit konfigurierte, typgleiche Kennungen', () => {
    expect(prepareValue(-999)).toEqual({ value: -999, status: 'valid' });
    expect(prepareValue(-999, [-999])).toEqual({ value: null, status: 'suppressed' });
    expect(prepareValue('hidden', ['hidden']).status).toBe('suppressed');
    expect(prepareValue('-999', [-999]).status).toBe('valid');
  });
});

describe('Deutsche Anzeigepräzision', () => {
  it.each([
    [0, 0, '0'],
    [0, 2, '0,00'],
    [1234.567, 2, '1.234,57'],
    [0.004, 2, '< 0,01'],
    [-0.004, 2, '> -0,01'],
    [0.005, 2, '0,01'],
    [-0.005, 2, '-0,01'],
    [0.4, 0, '< 1'],
    [1e-22, 20, '< 0,00000000000000000001'],
  ])('formatiert %s mit %s Stellen', (value, decimals, expected) => {
    expect(format(value as number, decimals as number)).toBe(expected);
  });
  it.each([null, NaN, Infinity, -Infinity])(
    'zeigt ungültige Zahl nicht als Messwert %s',
    (value) => {
      expect(format(value, 2)).toBe('keine Angabe');
    }
  );
  it.each([undefined, null, NaN, Infinity, -1, 1.5, 21, '2'])(
    'begrenzt ungültige Präzision %s',
    (precision) => {
      expect(decimalPlaces(precision)).toBe(1);
    }
  );
  it('verwendet gültige Metadaten einschließlich null Stellen', () => {
    expect(toIndicator({ indicatorId: 'x', precision: 0 }).decimals).toBe(0);
    expect(format(1.25, -1)).toBe('1,3');
    expect(decimalPlaces(20)).toBe(20);
  });
});

describe('Datumsbezogene Quellfelder und Jahresvertrag', () => {
  it.each([
    '2023-02-29',
    '1900-02-29',
    '2024-13-01',
    '2024-00-01',
    '2024-01-00',
    '2024-04-31',
    '2024oops',
    '2024-01-01suffix',
    '0000-01-01',
  ])('verwirft ungültiges Datum %s', (date) => {
    expect(indicatorDate(date)).toBeNull();
  });
  it('erkennt Schaltjahre, unvollständig gepolsterte Daten und abweichende Präfixe', () => {
    expect(indicatorDate('2000-2-29')).toBe('2000-02-29');
    expect(valueAtDate({ 'TIME_2024-2-29': 0 }, 'TIME_2024-02-29', 'TIME_')).toEqual({
      value: 0,
      status: 'valid',
    });
  });
  it('liest fehlende Felder, doppelte Normalformen und Präfixe ohne Teilstringtreffer', () => {
    expect(valueAtDate({}, '2024-01-01').status).toBe('missing');
    expect(valueAtDate({ 'DATE_2024-1-1': 1, 'DATE_2024-01-01': 2 }, '2024-01-01').status).toBe(
      'invalid'
    );
    expect(valueAtDate({}, 'otherDATE_2024-01-01').status).toBe('invalid');
  });
  it('entfernt ungültige Metadatendaten und doppelte Jahre', () => {
    expect(
      toIndicator({
        indicatorId: 'x',
        applicableDates: ['2024-12-31', '2023-2-28', '2024-1-1', 'garbage', '2023-02-29'],
      }).years
    ).toEqual([2023, 2024]);
  });
  it('trennt alle Zustände im Mapper, erhält Stichtag und ignoriert ungültige Felder', () => {
    const rows = toSeries(
      {
        features: [
          {
            properties: {
              ID: 'a',
              NAME: 'Gebiet',
              'TIME_2020-1-1': 0,
              'TIME_2021-12-31': null,
              'TIME_2022-1-1': 'hidden',
              'TIME_2023-1-1': true,
              'TIME_2024-2-30': 8,
            },
          },
        ],
      },
      false,
      { datePrefix: 'TIME_', suppressedValues: ['hidden'] }
    );
    expect(rows[0]!.values).toEqual([
      { year: 2020, date: '2020-01-01', value: 0, status: 'valid' },
      { year: 2021, date: '2021-12-31', value: null, status: 'missing' },
      { year: 2022, date: '2022-01-01', value: null, status: 'suppressed' },
      { year: 2023, date: '2023-01-01', value: null, status: 'invalid' },
    ]);
    expect(valueFor(rows[0]!, 2020)).toBe(0);
    expect(valueFor(rows[0]!, 2025)).toBeNull();
    const dataset = { rows, indicator: {}, spatialLevel: {} } as Dataset;
    expect(average(dataset, 2020)).toBe(0);
    expect(ranking(dataset, 2020)[0]!.value).toBe(0);
    expect(ranking(dataset, 2023)).toEqual([]);
  });
  it('wählt bei mehreren Stichtagen im selben Jahr keinen willkürlichen Messwert', () => {
    const properties = { 'DATE_2024-01-01': 1, 'DATE_2024-12-31': 2 };
    const row = toSeries({ features: [{ properties }] })[0]!;
    expect(row.values).toEqual([{ year: 2024, value: null, status: 'invalid' }]);
    expect(valueFor(row, 2024)).toBeNull();
    expect(valueAtDate(properties, '2024-12-31').value).toBe(2);
  });
});
