import { placePin, placeSymbol } from './place-symbol';
import type { Georesource } from 'app/models/domain.models';

const resource: Georesource = { id: 'g', name: 'Originalname', description: '', places: [] };
describe('Safe local place catalog', () => {
  it('uses known API symbols and the same neutral fallback for unknown values', () => {
    expect(placeSymbol({ ...resource, marker: { symbol: 'glyphicon-home' } })).not.toBe(
      placeSymbol(resource)
    );
    expect(placeSymbol({ ...resource, marker: { symbol: '<img onerror=alert(1)>' } })).toBe(
      placeSymbol(resource)
    );
  });
  it('also uses the neutral fallback for inherited object names', () => {
    expect(placeSymbol({ ...resource, marker: { symbol: '__proto__' } })).toBe(
      placeSymbol(resource)
    );
  });
  it('builds marker text as bounded text instead of data markup', () => {
    const svg = placePin(
      { ...resource, marker: { style: 'text', text: '<img onerror=alert(1)>' } },
      '#1d4ed8'
    );
    expect(svg.querySelector('text')?.textContent).toBe('<im');
    expect(svg.querySelector('img, script')).toBeNull();
  });
});
