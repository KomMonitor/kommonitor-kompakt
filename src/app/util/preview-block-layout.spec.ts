import {
  normalizeBlockLayout,
  mergeBlockLayout,
  resizeLayoutBlock,
  blockLayoutRows,
  type PreviewBlock,
  type ArrangedBlock,
} from './preview-block-layout';

describe('Local optional page layout', () => {
  const pair: readonly ArrangedBlock[] = [
    { id: 'map', visible: true, width: 8 },
    { id: 'glance', visible: true, width: 4 },
    { id: 'comparison', visible: true, width: 12 },
  ];
  it.each(['map', 'glance'] as const)(
    'changes both sides of a two-block row starting at %s without mutation',
    (id) => {
      const next = resizeLayoutBlock(pair, id, 3);
      expect(next.find((b) => b.id === id)?.width).toBe(3);
      expect(next.find((b) => b.id !== id && b.id !== 'comparison')?.width).toBe(9);
      expect(pair.map((b) => b.width)).toEqual([8, 4, 12]);
      expect(next.map((b) => b.id)).toEqual(pair.map((b) => b.id));
      expect(blockLayoutRows(next).map((row) => row.map((b) => b.id))).toEqual([
        ['map', 'glance'],
        ['comparison'],
      ]);
    }
  );
  it('wraps full-width cards in order without overwriting the previous neighbor width', () => {
    const next = resizeLayoutBlock(pair, 'map', 12);
    expect(next.map((b) => b.width)).toEqual([12, 4, 12]);
    expect(blockLayoutRows(next).map((row) => row.map((b) => b.id))).toEqual([
      ['map'],
      ['glance'],
      ['comparison'],
    ]);
  });
  it('distributes edge rows and preserves hidden cards and unknown saved data', () => {
    const hidden: ArrangedBlock = { id: 'trend', visible: false, width: 6 };
    const future = { id: 'future', visible: true, width: 5, payload: 'behalten' };
    const stored = [
      ...pair.slice(0, 1),
      hidden,
      ...pair.slice(1),
      future,
    ] as unknown as PreviewBlock[];
    const next = mergeBlockLayout(
      stored,
      resizeLayoutBlock(normalizeBlockLayout(stored), 'glance', 9)
    );
    expect(next.find((b) => b.id === 'map')?.width).toBe(3);
    expect(next.find((b) => b.id === 'trend')).toEqual(hidden);
    expect(next).toContainEqual(future);
    expect(blockLayoutRows(pair.slice(0, 1))).toHaveLength(1);
    expect(blockLayoutRows([])).toEqual([]);
  });
  it('preserves quarters, three-quarters and historical thirds when reading', () => {
    for (const width of [3, 4, 6, 8, 9, 12] as const) {
      expect(normalizeBlockLayout([{ id: 'map', visible: true, width }])[0].width).toBe(width);
    }
  });
  it('preserves explicit widths and uses defaults for missing widths', () => {
    const saved = Object.freeze([
      Object.freeze({ id: 'comparison' as const, visible: true, width: 6 as const }),
      Object.freeze({ id: 'map' as const, visible: false, width: 12 as const }),
      Object.freeze({ id: 'trend' as const, visible: true }),
    ]);
    const before = JSON.stringify(saved);
    expect(normalizeBlockLayout(saved).slice(0, 3)).toEqual([
      { id: 'comparison', visible: true, width: 6 },
      { id: 'map', visible: false, width: 12 },
      { id: 'trend', visible: true, width: 12 },
    ]);
    expect(JSON.stringify(saved)).toBe(before);
  });

  it('uses four-part default widths when layout is missing without rewriting explicit values from older saved views', () => {
    expect(normalizeBlockLayout().map((b) => [b.id, b.width, b.visible])).toEqual([
      ['map', 9, true],
      ['glance', 3, true],
      ['comparison', 12, true],
      ['trend', 12, true],
      ['interpretation', 9, true],
      ['media', 3, true],
    ]);
  });

  it('normalizes invalid widths and duplicate known IDs for display only', () => {
    const raw = [
      { id: 'media', visible: false, width: 7 },
      { id: 'media', visible: true, width: 12 },
      { id: 'future', width: 5, payload: true },
    ] as unknown as PreviewBlock[];
    const original = JSON.stringify(raw);
    expect(normalizeBlockLayout(raw)[0]).toEqual({ id: 'media', visible: false, width: 3 });
    expect(normalizeBlockLayout(raw)).toHaveLength(6);
    expect(JSON.stringify(raw)).toBe(original);
  });

  it('preserves duplicate saved entries and rejects an unknown layout format', () => {
    const duplicate = { id: 'map', visible: false, width: 6, other: 'keep' };
    const previous = [{ id: 'map', visible: true, width: 8 }, duplicate] as PreviewBlock[];
    expect(mergeBlockLayout(previous, normalizeBlockLayout(previous))).toContainEqual(duplicate);
    expect(() =>
      mergeBlockLayout({ future: true } as unknown as PreviewBlock[], normalizeBlockLayout())
    ).toThrow('unbekanntes Format');
  });

  it('preserves unknown entries and properties when changing a known block', () => {
    const future = { id: 'future', visible: false, payload: { value: 42 } };
    const previous = [
      future,
      { id: 'map', visible: true, width: 8, extra: 'keep' },
    ] as unknown as PreviewBlock[];
    const next = normalizeBlockLayout(previous).map((b) =>
      b.id === 'map' ? { ...b, width: 12 as const } : b
    );
    const stored = mergeBlockLayout(previous, next);
    expect(stored).toContainEqual(future);
    expect(stored[0]).toEqual({ id: 'map', visible: true, width: 12, extra: 'keep' });
    expect(previous[1].width).toBe(8);
  });
});
