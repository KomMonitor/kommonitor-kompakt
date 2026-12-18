import { metadataText, toIndicatorMetadata } from './indicator-metadata.adapter';
import { toIndicator } from './data-management.mapper';

describe('Metadatenadapter', () => {
  it('maps all supplied fields and separates calculation, note, and update information', () => {
    const indicator = toIndicator({
      indicatorId: 'vollständig',
      processDescription: 'Zähler / Nenner * 100',
      referenceDateNote: 'Stichtag 31.12.',
      metadata: {
        description: 'Anteil der Bevölkerung',
        databasis: 'Melderegister',
        datasource: 'Statistikstelle',
        lastUpdate: '2025-07-12',
        updateInterval: 'YEARLY',
        note: 'Rundung beachten',
      },
    });
    expect(indicator.metadata).toEqual({
      description: 'Anteil der Bevölkerung',
      method: 'Zähler / Nenner * 100',
      basis: 'Melderegister',
      source: 'Statistikstelle',
      update: '2025-07-12\nJährlich',
      notes: 'Rundung beachten\nStichtag 31.12.',
    });
    expect(indicator.method).toBe(indicator.metadata?.method);
    expect(indicator.source).toBe(indicator.metadata?.source);
  });

  it.each([undefined, null, { description: ' ', databasis: '-', note: null }])(
    'does not invent details for empty metadata (%s)',
    (metadata) => {
      expect(Object.values(toIndicatorMetadata({ metadata })).filter(Boolean)).toEqual([]);
    }
  );

  it('preserves the historical note field as the calculation without duplicating the note', () => {
    expect(toIndicatorMetadata({ metadata: { note: 'Historischer Rechenweg' } })).toMatchObject({
      method: 'Historischer Rechenweg',
      notes: undefined,
    });
  });

  it('cleans control characters and preserves lines, HTML, and URLs as plain text', () => {
    expect(
      metadataText(' \t Zeile  1\r\n\u0000<img src=x onerror=alert(1)>\nhttps://example.org ')
    ).toBe('Zeile 1\n<img src=x onerror=alert(1)>\nhttps://example.org');
    expect(metadataText('javascript:alert(1)')).toBe('javascript:alert(1)');
  });

  it.each([{}, [], 3, false, null])('verwirft unerwartete Texttypen (%s)', (value) => {
    expect(metadataText(value)).toBeUndefined();
    expect(
      Object.values(toIndicatorMetadata({ metadata: { description: value } })).filter(Boolean)
    ).toEqual([]);
  });

  it('preserves unknown supplied update information without deriving a date', () => {
    expect(
      toIndicatorMetadata({
        metadata: { lastUpdate: 'noch nicht datiert', updateInterval: 'CUSTOM' },
      }).update
    ).toBe('noch nicht datiert\nCUSTOM');
  });

  it.each(['constructor', 'toString', '__proto__'])(
    'preserves prototype-style interval text as supplied information (%s)',
    (updateInterval) => {
      expect(toIndicatorMetadata({ metadata: { updateInterval } }).update).toBe(updateInterval);
    }
  );
});
