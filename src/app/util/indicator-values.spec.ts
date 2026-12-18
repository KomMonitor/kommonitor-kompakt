import { decimalPlaces, indicatorDate, prepareValue, valueAtDate } from './indicator-values';
import { format } from './thresholds';
import { toIndicator, toSeries } from 'app/services/data-management/data-management.mapper';
import { average, ranking, valueFor, type Dataset } from 'app/models/domain.models';

describe('Values without implicit number conversion', () => {
  it.each([0, -0, '0', ' 0 ', 0.001, -0.001, '12.75', '1e-3'])('keeps finite number %s', (raw) => {
    expect(prepareValue(raw)).toEqual({ value: Number(raw), status: 'valid' });
  });
  it.each([null, undefined, '', '  ', '\t'])('distinguishes missing %s from null', (raw) => {
    expect(prepareValue(raw)).toEqual({ value: null, status: 'missing' });
  });
  it.each([NaN, Infinity, -Infinity, true, false, [], [1], {}, '12,5', '0x10', '12abc', 'NoData'])(
    'rejects invalid %s',
    (raw) => {
      expect(prepareValue(raw)).toEqual({ value: null, status: 'invalid' });
    }
  );
  it('suppresses only explicitly configured IDs of the same type', () => {
    expect(prepareValue(-999)).toEqual({ value: -999, status: 'valid' });
    expect(prepareValue(-999, [-999])).toEqual({ value: null, status: 'suppressed' });
    expect(prepareValue('hidden', ['hidden']).status).toBe('suppressed');
    expect(prepareValue('-999', [-999]).status).toBe('valid');
  });
});

describe('German display precision', () => {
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
  ])('formats %s with %s decimal places', (value, decimals, expected) => {
    expect(format(value as number, decimals as number)).toBe(expected);
  });
  it.each([null, NaN, Infinity, -Infinity])(
    'does not display invalid number as a measurement %s',
    (value) => {
      expect(format(value, 2)).toBe('keine Angabe');
    }
  );
  it.each([undefined, null, NaN, Infinity, -1, 1.5, 21, '2'])(
    'limits invalid precision %s',
    (precision) => {
      expect(decimalPlaces(precision)).toBe(1);
    }
  );
  it('uses valid metadata, including zero decimal places', () => {
    expect(toIndicator({ indicatorId: 'x', precision: 0 }).decimals).toBe(0);
    expect(format(1.25, -1)).toBe('1,3');
    expect(decimalPlaces(20)).toBe(20);
  });
});

describe('Date-based source fields and year contract', () => {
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
  ])('rejects invalid date %s', (date) => {
    expect(indicatorDate(date)).toBeNull();
  });
  it('recognizes leap years, incompletely padded dates and different prefixes', () => {
    expect(indicatorDate('2000-2-29')).toBe('2000-02-29');
    expect(valueAtDate({ 'TIME_2024-2-29': 0 }, 'TIME_2024-02-29', 'TIME_')).toEqual({
      value: 0,
      status: 'valid',
    });
  });
  it('reads missing fields, duplicate normalized forms and prefixes without substring matches', () => {
    expect(valueAtDate({}, '2024-01-01').status).toBe('missing');
    expect(valueAtDate({ 'DATE_2024-1-1': 1, 'DATE_2024-01-01': 2 }, '2024-01-01').status).toBe(
      'invalid'
    );
    expect(valueAtDate({}, 'otherDATE_2024-01-01').status).toBe('invalid');
  });
  it('removes invalid metadata dates and duplicate years', () => {
    expect(
      toIndicator({
        indicatorId: 'x',
        applicableDates: ['2024-12-31', '2023-2-28', '2024-1-1', 'garbage', '2023-02-29'],
      }).years
    ).toEqual([2023, 2024]);
  });
  it('separates all mapper states, preserves the reference date and ignores invalid fields', () => {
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
  it('does not choose an arbitrary measurement when there are multiple reference dates in the same year', () => {
    const properties = { 'DATE_2024-01-01': 1, 'DATE_2024-12-31': 2 };
    const row = toSeries({ features: [{ properties }] })[0]!;
    expect(row.values).toEqual([{ year: 2024, value: null, status: 'invalid' }]);
    expect(valueFor(row, 2024)).toBeNull();
    expect(valueAtDate(properties, '2024-12-31').value).toBe(2);
  });
});
