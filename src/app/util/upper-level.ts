/**
 * Assigns areas to a parent spatial unit using the same rule as the KomMonitor Web Client
 * (turf.pointOnFeature and booleanPointInPolygon). Test a point on each area against the parent
 * polygons: for a concave area, the centroid may fall outside. No geometry library is needed.
 */

type Position = [number, number];
type Ring = Position[];
/** A polygon represented by its outer ring followed by any holes. */
type Polygon = Ring[];

/** A feature of the parent spatial unit as returned by the API. */
export interface UpperFeature {
  name: string;
  geometry: unknown;
}

function polygonsOf(geometry: unknown): Polygon[] {
  const g = geometry as { type?: string; coordinates?: unknown } | null | undefined;
  if (g?.type === 'Polygon' && Array.isArray(g.coordinates)) return [g.coordinates as Polygon];
  if (g?.type === 'MultiPolygon' && Array.isArray(g.coordinates)) return g.coordinates as Polygon[];
  return [];
}

/** Tests whether the point lies on the segment from a to b. */
function onSegment(p: Position, a: Position, b: Position): boolean {
  const cross = (p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0]);
  if (Math.abs(cross) > 1e-12) return false;
  return (
    p[0] >= Math.min(a[0], b[0]) &&
    p[0] <= Math.max(a[0], b[0]) &&
    p[1] >= Math.min(a[1], b[1]) &&
    p[1] <= Math.max(a[1], b[1])
  );
}

/** Ray casting for a ring. Points on the boundary count as inside. */
function inRing(p: Position, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (onSegment(p, a, b)) return true;
    if (
      a[1] > p[1] !== b[1] > p[1] &&
      p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]
    )
      inside = !inside;
  }
  return inside;
}

function inPolygon(p: Position, polygon: Polygon): boolean {
  const [outer, ...holes] = polygon;
  if (!outer || !inRing(p, outer)) return false;
  return !holes.some((hole) => inRing(p, hole) && !onBoundary(p, hole));
}

/** Points on the boundary of a hole still belong to the polygon. */
function onBoundary(p: Position, ring: Ring): boolean {
  return ring.some((a, i) => onSegment(p, a, ring[(i + 1) % ring.length]!));
}

/** Tests whether the point lies in the polygon or multipolygon. */
export function pointInGeometry(p: Position, geometry: unknown): boolean {
  return polygonsOf(geometry).some((polygon) => inPolygon(p, polygon));
}

/**
 * Returns a point on the area, as turf.pointOnFeature does. Use the bounding box centre
 * if it lies on the area, otherwise use the closest vertex. Returns null for a geometry
 * with no area.
 */
export function pointOnSurface(geometry: unknown): Position | null {
  const polygons = polygonsOf(geometry);
  const vertices = polygons.flatMap((polygon) => polygon.flat());
  if (vertices.length === 0) return null;
  const xs = vertices.map((v) => v[0]);
  const ys = vertices.map((v) => v[1]);
  const middle: Position = [
    (Math.min(...xs) + Math.max(...xs)) / 2,
    (Math.min(...ys) + Math.max(...ys)) / 2,
  ];
  if (pointInGeometry(middle, geometry)) return middle;
  const distance = (v: Position) => (v[0] - middle[0]) ** 2 + (v[1] - middle[1]) ** 2;
  return vertices.reduce((best, v) => (distance(v) < distance(best) ? v : best));
}

/**
 * Assigns each area to the first parent feature containing its point on the area.
 * Areas with no match are omitted.
 */
export function assignUpperAreas(
  areas: readonly { id: string; geometry: unknown }[],
  upper: readonly UpperFeature[]
): Map<string, string> {
  const assigned = new Map<string, string>();
  for (const area of areas) {
    const point = pointOnSurface(area.geometry);
    if (!point) continue;
    const match = upper.find((feature) => pointInGeometry(point, feature.geometry));
    if (match) assigned.set(area.id, match.name);
  }
  return assigned;
}
