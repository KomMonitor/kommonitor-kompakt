import {
  bounded,
  canvasFor,
  captionedImage,
  mapImage,
  pngBlob,
  wrappedLines,
} from './image-export';

describe('Local image export adapter', () => {
  function surface(complete: boolean, width: number) {
    const element = document.createElement('div');
    const image = document.createElement('img');
    image.decode = jest.fn().mockResolvedValue(undefined);
    image.className = 'leaflet-tile';
    Object.defineProperties(image, {
      complete: { value: complete },
      naturalWidth: { value: width },
    });
    const rect = { left: 0, top: 0, right: 200, bottom: 100, width: 200, height: 100 } as DOMRect;
    element.getBoundingClientRect = () => rect;
    image.getBoundingClientRect = () => rect;
    element.append(image);
    return { element, image };
  }
  afterEach(() => jest.useRealTimers());

  it('rejects failed visible tiles instead of returning an incomplete map', async () => {
    const { element } = surface(true, 0);
    await expect(mapImage(element, () => true)).rejects.toThrow('Kartenkachel fehlt');
  });
  it('reports a bounded tile timeout', async () => {
    jest.useFakeTimers();
    const { element } = surface(false, 0);
    const result = expect(mapImage(element, () => true)).rejects.toThrow('10 Sekunden');
    await jest.advanceTimersByTimeAsync(10000);
    await result;
  });
  it('stops waiting when selection or viewport changes', async () => {
    jest.useFakeTimers();
    const { element } = surface(false, 0);
    let current = true;
    const result = expect(mapImage(element, () => current)).rejects.toThrow('geändert');
    current = false;
    await jest.advanceTimersByTimeAsync(100);
    await result;
  });
  it('decodes already loaded tiles and preserves viewport dimensions at 2x', async () => {
    const { element, image } = surface(true, 256);
    image.decode = jest.fn().mockResolvedValue(undefined);
    const canvas = await mapImage(element, () => true);
    expect(image.decode).toHaveBeenCalledTimes(1);
    expect([canvas.width, canvas.height]).toEqual([400, 200]);
  });
  it('captures visible SVG location pins from the marker pane', async () => {
    const { element } = surface(true, 256);
    const pane = document.createElement('div');
    pane.className = 'leaflet-marker-pane';
    const pin = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    pin.getBoundingClientRect = () =>
      ({ left: 40, top: 20, right: 72, bottom: 56, width: 32, height: 36 }) as DOMRect;
    const hidden = pin.cloneNode() as SVGSVGElement;
    hidden.getBoundingClientRect = () =>
      ({ left: 300, top: 20, right: 332, bottom: 56, width: 32, height: 36 }) as DOMRect;
    const icon = document.createElement('div');
    icon.className = 'place-pin';
    icon.append(pin, hidden);
    pane.append(icon);
    element.append(pane);
    const create = URL.createObjectURL;
    const revoke = URL.revokeObjectURL;
    URL.createObjectURL = jest.fn(() => 'blob:pin');
    URL.revokeObjectURL = jest.fn();
    const decode = Image.prototype.decode;
    Image.prototype.decode = jest.fn().mockResolvedValue(undefined);
    try {
      const canvas = await mapImage(element, () => true);
      const draw = canvas.getContext('2d')!.drawImage as jest.Mock;
      expect(
        draw.mock.calls.some(
          (call) => call[1] === 40 && call[2] === 20 && call[3] === 32 && call[4] === 36
        )
      ).toBe(true);
      expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    } finally {
      Image.prototype.decode = decode;
      URL.createObjectURL = create;
      URL.revokeObjectURL = revoke;
    }
  });
  it('exports overlapping pin categories in Leaflet stacking order, keeping DOM order for ties', async () => {
    const { element } = surface(true, 256);
    const pane = document.createElement('div');
    pane.className = 'leaflet-marker-pane';
    for (const [category, zIndex, left] of [
      ['education', 300, 40],
      ['health', 100, 42],
      ['culture', 100, 44],
    ] as const) {
      const icon = document.createElement('div');
      icon.className = 'leaflet-marker-icon place-pin';
      icon.style.zIndex = String(zIndex);
      const pin = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      pin.setAttribute('data-category', category);
      pin.getBoundingClientRect = () =>
        ({ left, top: 20, right: left + 32, bottom: 56, width: 32, height: 36 }) as DOMRect;
      icon.append(pin);
      pane.append(icon);
    }
    element.append(pane);
    const create = URL.createObjectURL;
    const revoke = URL.revokeObjectURL;
    const decode = Image.prototype.decode;
    URL.createObjectURL = jest.fn(() => 'blob:pin');
    URL.revokeObjectURL = jest.fn();
    Image.prototype.decode = jest.fn().mockResolvedValue(undefined);
    try {
      const canvas = await mapImage(element, () => true);
      const draw = canvas.getContext('2d')!.drawImage as jest.Mock;
      expect(draw.mock.calls.filter((call) => call[3] === 32).map((call) => call[1])).toEqual([
        42, 44, 40,
      ]);
    } finally {
      Image.prototype.decode = decode;
      URL.createObjectURL = create;
      URL.revokeObjectURL = revoke;
    }
  });
  it('rejects broken decoding', async () => {
    const { element, image } = surface(true, 256);
    image.decode = jest.fn().mockRejectedValue(new Error('decode failed'));
    await expect(mapImage(element, () => true)).rejects.toThrow(
      'Kartenkachel konnte nicht dekodiert werden'
    );
  });
  it('omits offscreen tiles without decoding or reloading them', async () => {
    const { element, image } = surface(true, 256);
    const hidden = image.cloneNode() as HTMLImageElement;
    hidden.getBoundingClientRect = () =>
      ({ left: 500, right: 756, top: 0, bottom: 256 }) as DOMRect;
    element.append(hidden);
    await expect(mapImage(element, () => true)).resolves.toBeInstanceOf(HTMLCanvasElement);
  });
  it('wraps long legend/source content and includes caption in image height', () => {
    const body = canvasFor(640, 100);
    const ctx = body.getContext('2d')!;
    ctx.measureText = jest.fn((text: string) => ({ width: text.length * 10 }) as TextMetrics);
    expect(wrappedLines(ctx, 'abcdefghijklmnop', 40).join('')).toBe('abcdefghijklmnop');
    expect(wrappedLines(ctx, 'Quelle Kartenhintergrund OpenStreetMap', 220)).toEqual([
      'Quelle',
      'Kartenhintergrund',
      'OpenStreetMap',
    ]);
    expect(
      wrappedLines(ctx, 'Quelle: https://example.org/abcdefghijklmnop', 80).every(
        (line) => line.length <= 8
      )
    ).toBe(true);
    const framed = captionedImage(body, {
      title: 'Indikator',
      context: '2025, Prozent',
      source: 'Quelle '.repeat(100),
      legend: [{ text: 'Stufe Eins', colour: '#337ab7' }],
    });
    expect(framed.height).toBeGreaterThan(200 + 5 * 44);
  });
  it('rejects oversized images before allocating their pixels', () => {
    expect(() => canvasFor(800, 30000)).toThrow('zu groß');
  });
  it('reports a tainted canvas as a source restriction', async () => {
    const canvas = canvasFor(100, 100);
    canvas.toBlob = () => {
      throw new DOMException('tainted', 'SecurityError');
    };
    await expect(pngBlob(canvas)).rejects.toThrow('CORS');
  });
  it('clears successful and failed timeout timers', async () => {
    jest.useFakeTimers();
    await expect(bounded(Promise.resolve('ok'), 50, 'timeout')).resolves.toBe('ok');
    expect(jest.getTimerCount()).toBe(0);
    const result = expect(bounded(new Promise(() => undefined), 50, 'timeout')).rejects.toThrow(
      'timeout'
    );
    await jest.advanceTimersByTimeAsync(50);
    await result;
    expect(jest.getTimerCount()).toBe(0);
  });
});
