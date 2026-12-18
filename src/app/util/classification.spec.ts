import { classify, classOf } from 'app/util/classification';

describe('Classification', () => {
  const values = [10, 12, 14, 16, 18, 20, 22, 24, 26, 28];

  it('creates the requested number of classes', () => {
    expect(classify(values, 5)).toHaveLength(5);
    expect(classify(values, 3)).toHaveLength(3);
  });

  it('distributes equal numbers of areas per class with quantiles', () => {
    const k = classify(values, 5, 'QUANTILE');
    expect(k.map((x) => x.count)).toEqual([2, 2, 2, 2, 2]);
  });

  it('covers the entire value range', () => {
    const k = classify(values, 5);
    expect(k[0]!.from).toBe(10);
    expect(k.at(-1)!.to).toBe(28);
  });

  it('ignores missing values', () => {
    const k = classify([10, null, 20, null, 30], 2);
    expect(k.reduce((s, x) => s + x.count, 0)).toBe(3);
  });

  it('handles fewer values than classes', () => {
    expect(classify([5, 7], 5)).toHaveLength(2);
  });

  it('returns no classes for empty input', () => {
    expect(classify([null, null], 5)).toEqual([]);
  });

  it('assigns values to the correct class', () => {
    const k = classify(values, 5);
    expect(classOf(10, k)).toBe(k[0]);
    expect(classOf(28, k)).toBe(k.at(-1));
    expect(classOf(null, k)).toBeNull();
  });
});
