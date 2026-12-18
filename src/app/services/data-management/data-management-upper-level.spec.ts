import { areaLabel } from 'app/models/domain.models';
import { DataManagement } from './data-management.service';

const square = (x: number) => ({
  type: 'Polygon',
  coordinates: [
    [
      [x, 0],
      [x + 10, 0],
      [x + 10, 10],
      [x, 10],
      [x, 0],
    ],
  ],
});

describe('Dataset with upper level', () => {
  const original = globalThis.fetch;
  const levels = [
    { spatialUnitId: 'kreis', spatialUnitLevel: 'Städte' },
    { spatialUnitId: 'teil', spatialUnitLevel: 'Stadtteile', nextUpperHierarchyLevel: 'Städte' },
  ];
  const values = {
    features: [
      { properties: { ID: 'a', NAME: 'Altstadt', DATE_2025_01_01: 1 }, geometry: square(2) },
      { properties: { ID: 'b', NAME: 'Altstadt', DATE_2025_01_01: 2 }, geometry: square(12) },
      { properties: { ID: 'c', NAME: 'Fern', DATE_2025_01_01: 3 }, geometry: square(80) },
    ],
  };
  const upper = {
    features: [
      { properties: { ID: '1', NAME: 'Marl' }, geometry: square(0) },
      { properties: { ID: '2', NAME: 'Dorsten' }, geometry: square(10) },
    ],
  };
  let urls: string[];
  let upperFails: boolean;
  let levelList: unknown[];

  beforeEach(() => {
    urls = [];
    upperFails = false;
    levelList = levels;
    globalThis.fetch = jest.fn(async (url: string) => {
      urls.push(url);
      const body = (raw: unknown) => ({ ok: true, text: async () => JSON.stringify(raw) });
      if (url.includes('/spatial-units/kreis/')) {
        return upperFails
          ? { ok: false, status: 500, text: async (): Promise<string> => '' }
          : body(upper);
      }
      if (url.endsWith('/spatial-units')) return body(levelList);
      if (url.includes('/indicators/i/teil/')) return body(values);
      return body({ indicatorId: 'i', indicatorName: 'Indikator' });
    }) as unknown as typeof fetch;
  });
  afterEach(() => {
    globalThis.fetch = original;
  });
  const data = () => new DataManagement({ baseUrl: 'https://example.invalid' });

  it('assigns areas through the upper level, even without geometry in the result', async () => {
    const d = await data().dataset('i', 'teil', 2025);
    expect(d.parentLevel).toBe('Städte');
    expect(d.rows.map((r) => r.area.parent)).toEqual(['Marl', 'Dorsten', undefined]);
    expect(d.rows[0]!.area.geometry).toBeUndefined();
    expect(urls.some((u) => u.endsWith('/spatial-units/kreis/2025/01/01'))).toBe(true);
  });

  it.each([
    ['öffentlich', null, '/management/public'],
    ['angemeldet', 'test-token', '/management'],
  ])(
    'uses the linked level for same-named Data Management API 6 upper levels (%s)',
    async (_mode, token, path) => {
      levelList = [
        { spatialUnitId: 'fremder-kreis', spatialUnitLevel: 'Städte' },
        {
          spatialUnitId: 'kreis',
          spatialUnitLevel: 'Städte',
          hierarchies: [{ hierarchyId: 'h', hierarchyLevel: 0, nextLowerSpatialUnitId: 'teil' }],
        },
        {
          spatialUnitId: 'teil',
          spatialUnitLevel: 'Prüf-Kreis Stadtteile',
          hierarchies: [{ hierarchyId: 'h', hierarchyLevel: 1, nextUpperSpatialUnitId: 'kreis' }],
        },
      ];
      const client = new DataManagement({ baseUrl: 'https://example.invalid', token: () => token });

      const dataset = await client.dataset('i', 'teil', 2025);

      expect(dataset.parentLevel).toBe('Städte');
      expect(dataset.rows.map(({ area }) => areaLabel(area))).toEqual([
        'Altstadt (Marl)',
        'Altstadt (Dorsten)',
        'Fern',
      ]);
      expect(urls).toContain(`https://example.invalid${path}/spatial-units`);
      expect(urls).toContain(`https://example.invalid${path}/spatial-units/kreis/2025/01/01`);
      expect(urls).not.toContain(
        `https://example.invalid${path}/spatial-units/fremder-kreis/2025/01/01`
      );
    }
  );

  it('remains unchanged without a parent level and loads no additional attributes', async () => {
    levelList = [{ spatialUnitId: 'teil', spatialUnitLevel: 'Stadtteile' }];
    const d = await data().dataset('i', 'teil', 2025);
    expect(d.parentLevel).toBeUndefined();
    expect(d.rows.every((r) => r.area.parent === undefined)).toBe(true);
    expect(urls.some((u) => u.includes('/spatial-units/kreis/'))).toBe(false);
  });

  it('remains unchanged when loading the parent level fails', async () => {
    upperFails = true;
    const d = await data().dataset('i', 'teil', 2025);
    expect(d.parentLevel).toBeUndefined();
    expect(d.rows).toHaveLength(3);
    expect(d.rows.every((r) => r.area.parent === undefined)).toBe(true);
  });
});
