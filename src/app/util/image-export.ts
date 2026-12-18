import { DESIGN_FONTS, type InstallationDesign } from 'app/services/env-config/installation-design';

export interface ExportCaption {
  title: string;
  context: string;
  source: string;
  legend: { text: string; colour?: string }[];
}

/** Bounded 2x output keeps labels readable without an unbounded devicePixelRatio allocation. */
export function canvasFor(
  width: number,
  height: number,
  design?: InstallationDesign
): HTMLCanvasElement {
  if (width <= 0 || height <= 0 || width * height > 16_000_000 || height > 16000)
    throw new Error('Das Bild ist zu groß. Bitte weniger Gebiete anzeigen.');
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * 2);
  canvas.height = Math.ceil(height * 2);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Dieser Browser kann kein Bild erstellen.');
  ctx.scale(2, 2);
  ctx.fillStyle = design?.tokens.surface ?? '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.font = `14px ${DESIGN_FONTS[design?.font ?? 'system']}`;
  ctx.fillStyle = design?.tokens.text ?? '#17242d';
  return canvas;
}

export function wrappedLines(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= width) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    // Only a word/URL which cannot fit on an empty line needs character splitting.
    for (const char of word) {
      if (line && ctx.measureText(line + char).width > width) {
        lines.push(line);
        line = '';
      }
      line += char;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function captionedImage(
  body: HTMLCanvasElement,
  caption: ExportCaption,
  design?: InstallationDesign,
  logo?: HTMLImageElement | null
): HTMLCanvasElement {
  const width = Math.max(body.width / 2, 640);
  const measure = body.getContext('2d')!;
  measure.font = `14px ${DESIGN_FONTS[design?.font ?? 'system']}`;
  const lines = [
    ...(design ? [{ text: design.name }, { text: design.subtitle }] : []),
    { text: caption.title },
    { text: caption.context },
    ...caption.legend,
    { text: `Quelle: ${caption.source}` },
  ].flatMap((item) =>
    wrappedLines(measure, item.text, width - 64).map((text, i) => ({
      text,
      colour: i === 0 && 'colour' in item ? item.colour : undefined,
    }))
  );
  const logoHeight =
    design?.logo && logo?.complete && logo.naturalWidth && logo.naturalHeight ? 64 : 0;
  const canvas = canvasFor(width, body.height / 2 + 40 + lines.length * 22 + logoHeight, design);
  const ctx = canvas.getContext('2d')!;
  let y = 24;
  if (logoHeight && logo) {
    const scale = Math.min(150 / logo.naturalWidth, 48 / logo.naturalHeight);
    ctx.drawImage(logo, 16, 8, logo.naturalWidth * scale, logo.naturalHeight * scale);
    y += logoHeight;
  }
  for (const line of lines) {
    if (line.colour) {
      ctx.fillStyle = line.colour;
      ctx.fillRect(16, y - 12, 14, 14);
    }
    ctx.fillStyle = design?.tokens.text ?? '#17242d';
    ctx.fillText(line.text, 40, y);
    y += 22;
  }
  ctx.drawImage(body, 0, y + 4, body.width / 2, body.height / 2);
  return canvas;
}

/** SVG only, no foreignObject or external data request. Native Firefox SVG decoding is supported. */
export async function rasterSvg(svg: SVGSVGElement): Promise<HTMLImageElement> {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const originals = [svg, ...Array.from(svg.querySelectorAll('*'))];
  const copies = [clone, ...Array.from(clone.querySelectorAll('*'))];
  originals.forEach((node, i) => {
    const style = getComputedStyle(node);
    for (const key of [
      'fill',
      'fill-opacity',
      'stroke',
      'stroke-width',
      'stroke-opacity',
      'stroke-dasharray',
      'opacity',
      'font-family',
      'font-size',
      'font-weight',
      'text-anchor',
    ])
      (copies[i] as SVGElement).style.setProperty(key, style.getPropertyValue(key));
  });
  const rect = svg.getBoundingClientRect();
  // Leaflet positions its root SVG in the page. The viewBox already contains that offset.
  clone.style.removeProperty('transform');
  clone.style.removeProperty('left');
  clone.style.removeProperty('top');
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(rect.width));
  clone.setAttribute('height', String(rect.height));
  const url = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(clone)], {
      type: 'image/svg+xml;charset=utf-8',
    })
  );
  try {
    const img = new Image();
    img.src = url;
    await decodeImage(img, 'Die Grafik konnte nicht dekodiert werden. Bitte erneut versuchen.');
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function bounded<T>(work: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function decodeImage(image: HTMLImageElement, message: string): Promise<void> {
  try {
    await bounded(image.decode(), 10000, message);
  } catch {
    // EncodingError text differs by browser and locale; keep the product error actionable.
    throw new Error(message);
  }
}

export function pngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return bounded(
    new Promise((resolve, reject) => {
      try {
        canvas.toBlob(
          (blob) =>
            blob ? resolve(blob) : reject(new Error('Das PNG konnte nicht erstellt werden.')),
          'image/png'
        );
      } catch {
        reject(new Error('Der Browser erlaubt den Bildexport dieser Kartenquelle nicht (CORS).'));
      }
    }),
    10000,
    'Die Bilderstellung dauert zu lange. Bitte erneut versuchen.'
  );
}

export function downloadPng(blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'kommonitor-bild.png';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Checks only currently visible tiles; never initiates tile requests. */
export async function mapImage(
  surface: HTMLElement,
  current: () => boolean
): Promise<HTMLCanvasElement> {
  const bounds = surface.getBoundingClientRect();
  const tiles = () =>
    Array.from(surface.querySelectorAll<HTMLImageElement>('.leaflet-tile')).filter((tile) => {
      const r = tile.getBoundingClientRect();
      return (
        r.right > bounds.left &&
        r.left < bounds.right &&
        r.bottom > bounds.top &&
        r.top < bounds.bottom
      );
    });
  const start = Date.now();
  while (true) {
    if (!current()) throw new Error('Die Darstellung wurde geändert. Bitte erneut exportieren.');
    const images = tiles();
    if (images.some((tile) => tile.complete && tile.naturalWidth === 0))
      throw new Error(
        'Mindestens eine Kartenkachel fehlt. Bitte die Karte neu laden und erneut versuchen.'
      );
    if (images.length > 0 && images.every((tile) => tile.complete && tile.naturalWidth > 0)) break;
    if (Date.now() - start >= 10000)
      throw new Error(
        'Die Kartenkacheln sind nach 10 Sekunden nicht vollständig geladen. Bitte erneut versuchen.'
      );
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const canvas = canvasFor(bounds.width, bounds.height);
  const ctx = canvas.getContext('2d')!;
  const draw = (image: CanvasImageSource, rect: DOMRect) =>
    ctx.drawImage(image, rect.left - bounds.left, rect.top - bounds.top, rect.width, rect.height);
  for (const tile of tiles()) {
    if (!current()) throw new Error('Die Darstellung wurde geändert. Bitte erneut exportieren.');
    await decodeImage(
      tile,
      'Eine Kartenkachel konnte nicht dekodiert werden. Bitte erneut versuchen.'
    );
    draw(tile, tile.getBoundingClientRect());
  }
  for (const svg of surface.querySelectorAll<SVGSVGElement>('.leaflet-overlay-pane svg'))
    draw(await rasterSvg(svg), svg.getBoundingClientRect());
  // Place DivIcons contain local SVG pins outside Leaflet's overlay pane.
  // Read their rendered position so map transforms and icon anchors are preserved.
  const pins = Array.from(
    surface.querySelectorAll<SVGSVGElement>('.leaflet-marker-pane .place-pin svg')
  ).map((svg) => {
    const icon = svg.closest('.leaflet-marker-icon');
    return { svg, zIndex: icon ? Number(getComputedStyle(icon).zIndex) || 0 : 0 };
  });
  // Stable sorting preserves DOM order for equal Leaflet marker z-indices.
  pins.sort((a, b) => a.zIndex - b.zIndex);
  for (const { svg } of pins) {
    const rect = svg.getBoundingClientRect();
    if (
      rect.width > 0 &&
      rect.height > 0 &&
      rect.right > bounds.left &&
      rect.left < bounds.right &&
      rect.bottom > bounds.top &&
      rect.top < bounds.bottom
    ) {
      if (!current()) throw new Error('Die Darstellung wurde geändert. Bitte erneut exportieren.');
      draw(await rasterSvg(svg), rect);
    }
  }
  if (!current()) throw new Error('Die Darstellung wurde geändert. Bitte erneut exportieren.');
  return canvas;
}
