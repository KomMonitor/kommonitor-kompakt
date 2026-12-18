import {
  indicatorTopicIds,
  indicatorUnavailableReason,
  resolveIndicator,
} from './indicator-selection';
import { toIndicator } from 'app/services/data-management/data-management.mapper';
const first = toIndicator({ indicatorId: 'a', datasetName: 'Bevölkerung' });
const second = { ...first, id: 'b', unit: '%' };
describe('Indicator identity and older views', () => {
  it('reads unique old names without IDs and identical catalog duplicates', () => {
    expect(resolveIndicator([first], first.name)).toBe(first);
    expect(resolveIndicator([first, first], first.name)).toBe(first);
  });
  it('distinguishes identical names solely by their ID', () => {
    expect(resolveIndicator([first, second], first.name, 'b')).toBe(second);
    expect(resolveIndicator([first, second], first.name)).toBeUndefined();
  });
  it('never replaces a missing ID with a same-named indicator', () => {
    expect(resolveIndicator([first], first.name, 'fehlt')).toBeUndefined();
  });
});

describe('Catalog rules for the editor', () => {
  const indicator = { ...first, years: [2024, 2025], spatialLevels: ['Stadtteile'] };
  const levels = [
    { id: 's', name: 'Stadtteile' },
    { id: 'q', name: 'Quartiere' },
  ];
  it('includes nested indicator descendants and excludes equally named resource topics', () => {
    const child = { id: 'deep', name: 'Bildung', resource: 'indicator', children: [] };
    expect([
      ...indicatorTopicIds(
        [
          {
            id: 'root',
            name: 'Soziales',
            resource: 'indicator',
            children: [{ id: 'child', name: 'Alter', resource: 'indicator', children: [child] }],
          },
          { id: 'geo', name: 'Soziales', resource: 'georesource', children: [] },
          { id: 'other', name: 'Soziales extra', resource: 'indicator', children: [] },
        ],
        'Soziales'
      ),
    ]).toEqual(['root', 'child', 'deep']);
  });
  it('rejects missing dates and levels, including levels absent from actual catalog', () => {
    expect(indicatorUnavailableReason({ ...indicator, years: [] }, levels)).toContain(
      'Datenstände'
    );
    expect(indicatorUnavailableReason({ ...indicator, spatialLevels: [] }, levels)).toContain(
      'Raumebene'
    );
    expect(indicatorUnavailableReason(indicator, [])).toContain('Raumebene');
  });
  it('validates the chosen year and spatial level for contextual companions', () => {
    expect(indicatorUnavailableReason(indicator, levels, 'Quartiere', 2025)).toContain('Raumebene');
    expect(indicatorUnavailableReason(indicator, levels, 'Stadtteile', 2023)).toContain('Jahr');
    expect(indicatorUnavailableReason(indicator, levels, 'Stadtteile', 2025)).toBeNull();
  });
});
