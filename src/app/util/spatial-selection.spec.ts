import type { Indicator } from 'app/models/domain.models';
import { selectSpatialLevel, spatialReplacementNotice } from './spatial-selection';

describe('Allowed spatial levels for overview and detail', () => {
  const levels = [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
    { id: 'c', name: 'C' },
  ];
  const indicator = { spatialLevels: ['B', 'C'] } as Indicator;

  it('checks every preference against the same allowed catalog', () => {
    expect(selectSpatialLevel(levels, indicator, ['A', 'C', 'B'])?.name).toBe('C');
    expect(selectSpatialLevel(levels, indicator, ['A', null, 'B'])?.name).toBe('B');
    expect(selectSpatialLevel(levels, indicator, ['A'])?.name).toBe('B');
  });

  it('does not use an arbitrary catalog level when none is available', () => {
    expect(selectSpatialLevel(levels, { ...indicator, spatialLevels: [] }, ['A'])).toBeUndefined();
  });

  it('explains only an actual replacement of a saved or selected level', () => {
    expect(spatialReplacementNotice('A', levels[1])).toContain('Angezeigt wird B');
    expect(spatialReplacementNotice('B', levels[1])).toBeNull();
    expect(spatialReplacementNotice(undefined, levels[1])).toBeNull();
  });
});
