import { assignUpperAreas, pointInGeometry, pointOnSurface } from './upper-level';

const square = (x: number, y: number, size = 10) => ({
  type: 'Polygon',
  coordinates: [
    [
      [x, y],
      [x + size, y],
      [x + size, y + size],
      [x, y + size],
      [x, y],
    ],
  ],
});

// In a U-shaped polygon, the bounding box centre and centroid both fall in the gap.
const uShape = {
  type: 'Polygon',
  coordinates: [
    [
      [0, 0],
      [9, 0],
      [9, 10],
      [6, 10],
      [6, 2],
      [3, 2],
      [3, 10],
      [0, 10],
      [0, 0],
    ],
  ],
};

describe('Flächenpunkt und Punkt-in-Fläche', () => {
  it('erkennt Punkte in und außerhalb eines Polygons', () => {
    expect(pointInGeometry([5, 5], square(0, 0))).toBe(true);
    expect(pointInGeometry([15, 5], square(0, 0))).toBe(false);
  });

  it('beachtet Löcher und zählt den Rand als innen', () => {
    const ring = (a: number, b: number) => [
      [a, a],
      [b, a],
      [b, b],
      [a, b],
      [a, a],
    ];
    const withHole = { type: 'Polygon', coordinates: [ring(0, 10), ring(4, 6)] };
    expect(pointInGeometry([5, 5], withHole)).toBe(false);
    expect(pointInGeometry([2, 2], withHole)).toBe(true);
    expect(pointInGeometry([4, 5], withHole)).toBe(true);
    expect(pointInGeometry([0, 5], withHole)).toBe(true);
  });

  it('versteht Multipolygone', () => {
    const multi = {
      type: 'MultiPolygon',
      coordinates: [square(0, 0).coordinates, square(20, 0).coordinates],
    };
    expect(pointInGeometry([25, 5], multi)).toBe(true);
    expect(pointInGeometry([15, 5], multi)).toBe(false);
  });

  it('liefert für ein Quadrat die Mitte', () => {
    expect(pointOnSurface(square(0, 0))).toEqual([5, 5]);
  });

  it('liefert bei konkaver Form einen Punkt, der in der Fläche liegt', () => {
    expect(pointInGeometry([4.5, 5], uShape)).toBe(false);
    const point = pointOnSurface(uShape)!;
    expect(pointInGeometry(point, uShape)).toBe(true);
  });

  it('liefert nichts für Geometrien ohne Fläche', () => {
    expect(pointOnSurface({ type: 'Point', coordinates: [1, 1] })).toBeNull();
    expect(pointOnSurface(undefined)).toBeNull();
  });
});

describe('Zuordnung zur Oberebene', () => {
  const upper = [
    { name: 'Marl', geometry: square(0, 0) },
    { name: 'Dorsten', geometry: square(10, 0) },
  ];

  it('ordnet Gebiete der Raumeinheit zu, die ihren Flächenpunkt enthält', () => {
    const result = assignUpperAreas(
      [
        { id: 'a', geometry: square(2, 2, 2) },
        { id: 'b', geometry: square(12, 2, 2) },
        { id: 'c', geometry: uShape },
      ],
      upper
    );
    expect(result.get('a')).toBe('Marl');
    expect(result.get('b')).toBe('Dorsten');
    expect(result.get('c')).toBe('Marl');
  });

  it('lässt Gebiete ohne Treffer oder ohne Geometrie aus', () => {
    const result = assignUpperAreas(
      [
        { id: 'x', geometry: square(50, 50) },
        { id: 'y', geometry: undefined },
      ],
      upper
    );
    expect(result.size).toBe(0);
  });
});
