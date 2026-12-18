import { dateInputValue, formatDate, isAnnualSeries } from './date-display';

describe('German date display', () => {
  it('shows only years for an annual series, even away from year end', () => {
    for (const day of ['12-31', '06-30']) {
      const dates = [`2024-${day}`, `2025-${day}`];
      const annual = isAnnualSeries(dates);
      expect(annual).toBe(true);
      expect(dates.map((date) => formatDate(date, annual))).toEqual(['2024', '2025']);
    }
  });

  it('shows the full German date for mixed reference dates', () => {
    const dates = ['2025-01-01', '2025-07-01', '2025-12-31'];
    const annual = isAnnualSeries(dates);
    expect(annual).toBe(false);
    expect(dates.map((date) => formatDate(date, annual))).toEqual([
      '01.01.2025',
      '01.07.2025',
      '31.12.2025',
    ]);
  });

  it('preserves February 29 in leap years without a day shift', () => {
    expect(formatDate('2024-02-29')).toBe('29.02.2024');
    expect(formatDate('2000-02-29')).toBe('29.02.2000');
    expect(isAnnualSeries(['2020-02-29', '2024-02-29'])).toBe(true);
  });

  it.each([
    '',
    'unbekannt',
    '2025',
    '31.12.2025',
    '2025-1-01',
    '2025-12-31T00:00:00Z',
    '2025-12-31\n',
    ' 2025-12-31',
    '2025-02-29',
    '1900-02-29',
    '2025-02-30',
    '2025-04-31',
    '2025-13-01',
    '2025-00-01',
    '2025-01-00',
    '0000-01-01',
  ])('returns unknown or invalid input unchanged (%s)', (raw) => {
    expect(formatDate(raw)).toBe(raw);
    expect(formatDate(raw, true)).toBe(raw);
    expect(isAnnualSeries(['2024-12-31', raw])).toBe(false);
  });

  it('does not invent a yearly interval for empty series and preserves single reference dates', () => {
    expect(isAnnualSeries([])).toBe(false);
    expect(isAnnualSeries(['2025-12-31'])).toBe(true);
    expect(formatDate('2025-12-31')).toBe('31.12.2025');
  });
});

describe('editor calendar adapter', () => {
  it.each([
    ['19.10.2026', '2026-10-19'],
    ['1.2.2026', '2026-02-01'],
    ['2024-02-29', '2024-02-29'],
    ['29.02.2024', '2024-02-29'],
    ['2026-10-19', '2026-10-19'],
  ])('converts %s for the native calendar without timezone parsing', (stored, expected) => {
    expect(dateInputValue(stored)).toBe(expected);
  });
  it.each([
    '',
    'unbekannt',
    '31.02.2026',
    '2025-02-29',
    '00.01.2026',
    '1.13.2026',
    '19.10.2026\n',
    '2026-10-19T00:00:00Z',
  ])('does not reinterpret historical invalid text %p', (stored) => {
    expect(dateInputValue(stored)).toBe('');
  });
});
