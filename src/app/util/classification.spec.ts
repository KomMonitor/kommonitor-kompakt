import { classify, classOf } from 'app/util/classification';

describe('Klassifizierung', () => {
  const values = [10, 12, 14, 16, 18, 20, 22, 24, 26, 28];

  it('bildet die gewünschte Anzahl Klassen', () => {
    expect(classify(values, 5)).toHaveLength(5);
    expect(classify(values, 3)).toHaveLength(3);
  });

  it('verteilt beim Quantilverfahren gleich viele Gebiete je Klasse', () => {
    const k = classify(values, 5, 'QUANTILE');
    expect(k.map((x) => x.count)).toEqual([2, 2, 2, 2, 2]);
  });

  it('deckt den gesamten Wertebereich ab', () => {
    const k = classify(values, 5);
    expect(k[0]!.from).toBe(10);
    expect(k.at(-1)!.to).toBe(28);
  });

  it('ignoriert fehlende Werte', () => {
    const k = classify([10, null, 20, null, 30], 2);
    expect(k.reduce((s, x) => s + x.count, 0)).toBe(3);
  });

  it('kommt mit weniger Werten als Klassen zurecht', () => {
    expect(classify([5, 7], 5)).toHaveLength(2);
  });

  it('gibt bei leerer Eingabe keine Klassen zurück', () => {
    expect(classify([null, null], 5)).toEqual([]);
  });

  it('ordnet Werte der richtigen Klasse zu', () => {
    const k = classify(values, 5);
    expect(classOf(10, k)).toBe(k[0]);
    expect(classOf(28, k)).toBe(k.at(-1));
    expect(classOf(null, k)).toBeNull();
  });
});
