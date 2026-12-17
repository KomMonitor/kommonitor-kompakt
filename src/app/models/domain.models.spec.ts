import { classifyByCategory, classOf } from 'app/util/classification';
import {
  distribution,
  categoryOf,
  coarseToFine,
  type SpatialLevel,
} from 'app/models/domain.models';

const ebene = (name: string, e: Partial<SpatialLevel> = {}): SpatialLevel => ({
  id: name,
  name,
  ...e,
});

describe('Reihenfolge der Raumebenen', () => {
  it('folgt der Kette, die die Installation führt', () => {
    // Version 5.2.6 reports the neighbours of each spatial unit.
    const ebenen = [
      ebene('Stadtviertel', { nextCoarser: 'Stadtteile' }),
      ebene('Stadtbezirke', { nextFiner: 'Stadtteile' }),
      ebene('Stadtteile', { nextCoarser: 'Stadtbezirke', nextFiner: 'Stadtviertel' }),
    ];
    expect(coarseToFine(ebenen).map((e) => e.name)).toEqual([
      'Stadtbezirke',
      'Stadtteile',
      'Stadtviertel',
    ]);
  });

  it('nimmt die Position, wenn die Schnittstelle sie liefert', () => {
    // Version 6 uses a number per spatial unit. Lower numbers mean coarser units.
    const ebenen = [
      ebene('Stadtviertel', { position: 2 }),
      ebene('Stadtbezirke', { position: 0 }),
      ebene('Stadtteile', { position: 1 }),
    ];
    expect(coarseToFine(ebenen).map((e) => e.name)).toEqual([
      'Stadtbezirke',
      'Stadtteile',
      'Stadtviertel',
    ]);
  });

  it('folgt den Verweisen nach oben, auch wenn die nach unten falsch sind', () => {
    // In the reference response, city quarters list districts as their finer neighbour,
    // even though districts are the coarsest unit. The links to coarser units are correct.
    const ebenen = [
      ebene('Stadtbezirke'),
      ebene('Stadtviertel', { nextCoarser: 'Stadtteile', nextFiner: 'Stadtbezirke' }),
      ebene('Stadtteile', { nextCoarser: 'Stadtbezirke', nextFiner: 'Stadtviertel' }),
    ];
    expect(coarseToFine(ebenen).map((e) => e.name)).toEqual([
      'Stadtbezirke',
      'Stadtteile',
      'Stadtviertel',
    ]);
  });

  it('weicht auf die Gebietszahl aus, wenn nichts hinterlegt ist', () => {
    const ebenen = [ebene('Stadtviertel'), ebene('Stadtbezirke'), ebene('Stadtteile')];
    const anzahl = { Stadtviertel: 129, Stadtteile: 50, Stadtbezirke: 9 } as Record<string, number>;
    expect(coarseToFine(ebenen, (e) => anzahl[e.name]!).map((e) => e.name)).toEqual([
      'Stadtbezirke',
      'Stadtteile',
      'Stadtviertel',
    ]);
  });

  it('verliert keine Ebene, die außerhalb der Kette hängt', () => {
    const ebenen = [
      ebene('Stadtteile', { nextFiner: 'Stadtviertel' }),
      ebene('Stadtviertel', { nextCoarser: 'Stadtteile' }),
      ebene('Wahlbezirke'),
    ];
    const sortiert = coarseToFine(ebenen).map((e) => e.name);
    expect(sortiert).toHaveLength(3);
    expect(sortiert).toContain('Wahlbezirke');
  });
});

describe('Detailfix F08 exakte Kategorien', () => {
  it('ordnet ausschließlich exakt vorhandene Werte zu', () => {
    const dataset: import('./domain.models').Dataset = {
      indicator: {
        id: 'i',
        name: 'Stufen',
        unit: '',
        decimals: 0,
        interpretation: '',
        years: [2025],
        spatialLevels: ['L'],
        categories: [
          { value: 1, label: 'Eins' },
          { value: 2, label: 'Zwei' },
          { value: 2.5, label: 'Halb' },
        ],
      },
      spatialLevel: { id: 'l', name: 'L' },
      rows: [1, 2, 1.4, 2.5, 99, null].map((value, i) => ({
        area: { id: String(i), name: String(i) },
        values: [{ year: 2025, value }],
      })),
    };
    expect(distribution(dataset, 2025).steps.map((step) => step.count)).toEqual([1, 1, 1]);
    expect(dataset.rows.map((row) => categoryOf(dataset, row, 2025)?.label ?? null)).toEqual([
      'Eins',
      'Zwei',
      null,
      'Halb',
      null,
      null,
    ]);
    expect(distribution(dataset, 2025).without).toBe(1);
    const classes = classifyByCategory(
      dataset.rows.map((row) => row.values[0]!.value),
      dataset.indicator.categories!
    );
    expect(classes.map((entry) => entry.count)).toEqual([1, 1, 1]);
    expect(classOf(1.4, classes)).toBeNull();
    expect(classOf(2.5, classes)?.label).toBe('Halb');
  });
});
