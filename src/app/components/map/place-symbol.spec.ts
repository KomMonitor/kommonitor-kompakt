import { placePin, placeSymbol } from './place-symbol';
import type { Georesource } from 'app/models/domain.models';

const resource: Georesource = { id: 'g', name: 'Originalname', description: '', places: [] };
describe('Sicherer lokaler Standortkatalog', () => {
  it('nutzt bekannte API-Symbole und bei unbekannten Angaben denselben neutralen Fallback', () => {
    expect(placeSymbol({ ...resource, marker: { symbol: 'glyphicon-home' } })).not.toBe(
      placeSymbol(resource)
    );
    expect(placeSymbol({ ...resource, marker: { symbol: '<img onerror=alert(1)>' } })).toBe(
      placeSymbol(resource)
    );
  });
  it('verwendet auch für geerbte Objektnamen den neutralen Fallback', () => {
    expect(placeSymbol({ ...resource, marker: { symbol: '__proto__' } })).toBe(
      placeSymbol(resource)
    );
  });
  it('baut Markierungstext als begrenzten Text statt Datenmarkup', () => {
    const svg = placePin(
      { ...resource, marker: { style: 'text', text: '<img onerror=alert(1)>' } },
      '#1d4ed8'
    );
    expect(svg.querySelector('text')?.textContent).toBe('<im');
    expect(svg.querySelector('img, script')).toBeNull();
  });
});
