import type { Georesource } from 'app/models/domain.models';

// Only these local paths may become SVG. API values never become markup or CSS.
const PATHS = {
  family:
    'M-5 -7a2 2 0 1 0 0 .1M5 -7a2 2 0 1 0 0 .1M-8 3v-3q3-4 6 0v3M2 3v-3q3-4 6 0v3M0 -1a1.5 1.5 0 1 0 0 .1M-2 7V4q2-3 4 0v3',
  book: 'M0 -7v14M-8 -6q4-2 8 0q4-2 8 0v12q-4-2-8 0q-4-2-8 0Z',
  home: 'M-9 -1L0 -9L9 -1M-6 -3v11H6V-3M-2 8V2H2V8',
  comment: 'M-8 -7H8V3H1L-5 8V3H-8ZM-4 -3H4M-4 0H2',
  bed: 'M-8 -6V8M-8 3H8V8M-5 -1H6q2 0 2 2v2H-8M-5 -3h3v4h-3Z',
  plus: 'M-3 -8H3V-3H8V3H3V8H-3V3H-8V-3H-3Z',
  neutral: 'M0 -8a6 6 0 1 0 0 12a6 6 0 1 0 0 -12M0 -1v3',
} as const;

export function placeSymbol(resource: Georesource): string {
  const name = resource.marker?.symbol?.replace(/^glyphicon-/, '') ?? '';
  const aliases: Record<string, keyof typeof PATHS> = {
    user: 'family',
    'user-group': 'family',
    education: 'book',
    book: 'book',
    home: 'home',
    comment: 'comment',
    bed: 'bed',
    plus: 'plus',
    'plus-sign': 'plus',
    'heart-empty': 'plus',
    heart: 'plus',
  };
  return PATHS[Object.hasOwn(aliases, name) ? aliases[name] : 'neutral'];
}

export function placePin(resource: Georesource, colour: string): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '-16 -24 32 36');
  svg.setAttribute('width', '32');
  svg.setAttribute('height', '36');
  svg.setAttribute('aria-hidden', 'true');
  const pin = document.createElementNS(ns, 'path');
  pin.setAttribute('d', 'M0 8L-9 -3A12 12 0 1 1 9 -3Z');
  pin.setAttribute('fill', '#fff');
  pin.setAttribute('stroke', colour);
  pin.setAttribute('stroke-width', '1.7');
  svg.append(pin);
  if (resource.marker?.style === 'text' && resource.marker.text?.trim()) {
    const text = document.createElementNS(ns, 'text');
    text.setAttribute('x', '0');
    text.setAttribute('y', '-4');
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('font-size', '11');
    text.setAttribute('fill', colour);
    text.textContent = resource.marker.text.trim().slice(0, 3);
    svg.append(text);
  } else {
    const symbol = document.createElementNS(ns, 'path');
    symbol.setAttribute('d', placeSymbol(resource));
    symbol.setAttribute('transform', 'translate(0 -8) scale(.8)');
    symbol.setAttribute('fill', 'none');
    symbol.setAttribute('stroke', colour);
    symbol.setAttribute('stroke-width', '1.7');
    symbol.setAttribute('stroke-linecap', 'round');
    symbol.setAttribute('stroke-linejoin', 'round');
    svg.append(symbol);
  }
  return svg;
}
