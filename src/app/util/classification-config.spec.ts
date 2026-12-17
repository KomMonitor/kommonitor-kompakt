import {
  resolveClassification,
  classifyByCategory,
  classificationMapping,
  classify,
  classOf,
} from './classification';

describe('Fachliche Kartenkonfiguration', () => {
  const api = {
    classificationMethod: 'EQUAL_INTERVAL',
    numClasses: 5,
    colorBrewerSchemeName: 'Blues',
  };
  it('wendet explizite Installationsvorgaben vor gültigen API-Werten an', () => {
    const design = { override: api, fallback: { colorBrewerSchemeName: 'Greens' } };
    const result = resolveClassification(
      [0, 1, 2, 3, 20],
      {
        defaultClassificationMapping: {
          classificationMethod: 'QUANTILE',
          numClasses: 3,
          colorBrewerSchemeName: 'OrRd',
        },
      },
      design
    );
    expect(result.method).toBe('EQUAL_INTERVAL');
    expect(result.scheme).toBe('Blues');
    expect(result.classes.map((c) => c.count)).toEqual([4, 0, 0, 0, 1]);
    expect(result.description).toContain('Installationsvorgabe');
    expect(result.fallbackNotice).toBe('');
  });
  it('löst partielle und ungültige Overrides je Feld über API, Fallback und Standard auf', () => {
    const design = {
      override: {
        colorBrewerSchemeName: 'Unbekannt',
        classificationMethod: 'MAGIC',
        numClasses: 999,
      },
      fallback: { numClasses: 3, classificationMethod: 'EQUAL_INTERVAL' },
    };
    const result = resolveClassification(
      [0, 1, 2, 3, 20],
      {
        defaultClassificationMapping: { colorBrewerSchemeName: 'Blues' },
      },
      design
    );
    expect(result.scheme).toBe('Blues');
    expect(result.method).toBe('EQUAL_INTERVAL');
    expect(result.classes).toHaveLength(3);
    expect(result.fallbackNotice).toContain('Installationsvorgabe');
    expect(result.fallbackNotice).toContain('Unbekannt');
    const partial = resolveClassification(
      [0, 1, 2, 3, 20],
      {
        defaultClassificationMapping: api,
      },
      { ...design, override: { numClasses: 3 } }
    );
    expect(partial.scheme).toBe('Blues');
    expect(partial.method).toBe('EQUAL_INTERVAL');
    expect(partial.classes).toHaveLength(3);
    expect(partial.fallbackNotice).toBe('');
    const builtin = resolveClassification([0, 1, 2, 3, 20], {}, {
      override: design.override,
    } as typeof design);
    expect(builtin.scheme).toBe('OrRd');
    expect(builtin.method).toBe('QUANTILE');
  });
  it('erhält bei einem Override Kategoriennamen und die exakte Zuordnung', () => {
    const design = { override: api, fallback: {} };
    const result = resolveClassification(
      [1, 1.5, 2, null],
      {
        defaultClassificationMapping: { colorBrewerSchemeName: 'OrRd' },
        categories: [
          { value: 1, label: 'Erste Stufe' },
          { value: 2, label: 'Zweite Stufe' },
        ],
      },
      design
    );
    expect(result.scheme).toBe('Blues');
    expect(result.classes.map((c) => c.label)).toEqual(['Erste Stufe', 'Zweite Stufe']);
    expect(result.classes.map((c) => c.count)).toEqual([1, 1]);
    expect(result.classes.map((c) => c.colour)).toEqual(['#9ecae1', '#3182bd']);
    expect(result.description).toContain('Benannte Stufen');
    expect(result.description).not.toContain('Gleiche Werteintervalle');
    expect(result.fallbackNotice).toBe('');
  });
  it('verwendet API-Methode, Klassenanzahl und offizielle Farben vor Installationsvorgaben', () => {
    const result = resolveClassification(
      [0, 1, 2, 3, 20],
      { defaultClassificationMapping: api },
      {
        fallback: {
          classificationMethod: 'QUANTILE',
          numClasses: 3,
          colorBrewerSchemeName: 'Greens',
        },
      }
    );
    expect(result.classes.map((c) => c.colour)).toEqual([
      '#eff3ff',
      '#bdd7e7',
      '#6baed6',
      '#3182bd',
      '#08519c',
    ]);
    expect(result.classes.map((c) => c.count)).toEqual([4, 0, 0, 0, 1]);
    expect(result.fallbackNotice).toBe('');
  });
  it('macht fehlende oder unbekannte Vorgaben als Rückfall sichtbar', () => {
    const result = resolveClassification(
      [1, 2, 3],
      {
        defaultClassificationMapping: {
          classificationMethod: 'MAGIC',
          numClasses: 999,
          colorBrewerSchemeName: 'Unbekannt',
        },
      },
      {
        fallback: {
          classificationMethod: 'EQUAL_INTERVAL',
          numClasses: 3,
          colorBrewerSchemeName: 'Greens',
        },
      }
    );
    expect(result.method).toBe('EQUAL_INTERVAL');
    expect(result.scheme).toBe('Greens');
    expect(result.fallbackNotice).toContain('Unbekannt');
    expect(
      classificationMapping({ classificationMethod: '<script>' })?.classificationMethod
    ).toBeUndefined();
  });
  it('kann organisationsspezifische API-Paletten über explizite Farbwerte auflösen', () => {
    const colours = ['#111111', '#555555', '#999999'];
    const result = resolveClassification(
      [1, 2, 3],
      {
        defaultClassificationMapping: {
          ...api,
          numClasses: 3,
          colorBrewerSchemeName: 'Dunkelblau',
        },
      },
      { palettes: { Dunkelblau: { 3: colours } } }
    );
    expect(result.classes.map((c) => c.colour)).toEqual(colours);
    expect(result.fallbackNotice).toBe('');
  });
  it('gibt konstanten Werten eine eindeutige Klasse und lässt ungültige Werte leer', () => {
    const result = resolveClassification([7, 7, null, NaN, Infinity], {
      defaultClassificationMapping: api,
    });
    expect(result.classes).toHaveLength(1);
    expect(result.classes[0]!.count).toBe(2);
    expect(result.description).toBe('Gleiche Werteintervalle, 1 Klasse.');
  });
  it('behält Kategorien als benannte Stufen ohne gerundete erfundene Zuordnung', () => {
    const result = classifyByCategory(
      [1, 1.2, 2, 3, null],
      [
        { value: 1, label: 'Eins' },
        { value: 2, label: 'Zwei' },
      ]
    );
    expect(result.map((c) => c.count)).toEqual([1, 1]);
    expect(result.map((c) => c.label)).toEqual(['Eins', 'Zwei']);
  });
});

describe('Klassengrenzen und Häufigkeiten', () => {
  it('ordnet gleiche Werte eindeutig zu und zählt jedes endliche Gebiet genau einmal', () => {
    const values = [0, 0, 0, 0, 4, 4, 9, 9, 9, 9, null, NaN];
    for (const method of ['QUANTILE', 'EQUAL_INTERVAL'] as const) {
      const classes = classify(values, 5, method);
      expect(new Set(classes.map((c) => c.from)).size).toBe(classes.length);
      expect(classes.reduce((sum, c) => sum + c.count, 0)).toBe(10);
      for (const c of classes)
        expect(values.filter((v) => classOf(v, classes) === c)).toHaveLength(c.count);
      expect(classOf(-1, classes)).toBeNull();
      expect(classOf(10, classes)).toBeNull();
      expect(classOf(Infinity, classes)).toBeNull();
    }
  });
});
