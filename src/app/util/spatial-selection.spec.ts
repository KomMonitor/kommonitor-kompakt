import type { Indicator } from 'app/models/domain.models';
import { selectSpatialLevel, spatialReplacementNotice } from './spatial-selection';

describe('Zulässige Raumebenen für Übersicht und Detail', () => {
  const levels = [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
    { id: 'c', name: 'C' },
  ];
  const indicator = { spatialLevels: ['B', 'C'] } as Indicator;

  it('prüft jede Präferenz am selben zulässigen Katalog', () => {
    expect(selectSpatialLevel(levels, indicator, ['A', 'C', 'B'])?.name).toBe('C');
    expect(selectSpatialLevel(levels, indicator, ['A', null, 'B'])?.name).toBe('B');
    expect(selectSpatialLevel(levels, indicator, ['A'])?.name).toBe('B');
  });

  it('verwendet bei fehlender Verfügbarkeit keine beliebige Katalogebene', () => {
    expect(selectSpatialLevel(levels, { ...indicator, spatialLevels: [] }, ['A'])).toBeUndefined();
  });

  it('erklärt nur einen tatsächlichen Ersatz einer gespeicherten oder gewählten Ebene', () => {
    expect(spatialReplacementNotice('A', levels[1])).toContain('Angezeigt wird B');
    expect(spatialReplacementNotice('B', levels[1])).toBeNull();
    expect(spatialReplacementNotice(undefined, levels[1])).toBeNull();
  });
});
