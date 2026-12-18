import { installationDesign } from 'app/services/env-config/installation-design';
import { capturePdfSnapshot, downloadPdf } from './pdf-export';
import * as imageExport from './image-export';

describe('Self-contained full-view print snapshot', () => {
  it('captures an already loaded central object URL without any media fetch', async () => {
    const fetch = jest.fn();
    const root = document.createElement('article');
    const image = document.createElement('img');
    image.src = 'blob:central-image';
    image.alt = 'Zentrales Schaubild';
    Object.defineProperties(image, {
      complete: { value: true },
      naturalWidth: { value: 20 },
      naturalHeight: { value: 10 },
    });
    root.append(image);
    const previous = globalThis.fetch;
    globalThis.fetch = fetch;
    try {
      const snapshot = await capturePdfSnapshot(root, () => true);
      expect(snapshot.querySelector('img')!.src).toMatch(/^data:image\/png/);
      expect(snapshot.querySelector('img')!.alt).toBe('Zentrales Schaubild');
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = previous;
    }
  });
  it.each(['loaded', 'delayed', 'foreign', 'different', 'oversized'])(
    'captures only the already loaded authorized installation logo, %s',
    async (state) => {
      const logo = document.createElement('img');
      logo.setAttribute('data-installation-logo', '');
      logo.src =
        state === 'foreign'
          ? 'https://foreign.test/logo.png'
          : state === 'different'
            ? 'other-logo.png'
            : 'kommonitor-logo.png';
      Object.defineProperties(logo, {
        complete: { value: state !== 'delayed' },
        naturalWidth: { value: state === 'oversized' ? 2000 : 20 },
        naturalHeight: { value: state === 'oversized' ? 2000 : 10 },
      });
      document.body.append(logo);
      const root = document.createElement('article');
      const previous = globalThis.fetch;
      const fetch = jest.fn();
      globalThis.fetch = fetch;
      try {
        const snapshot = await capturePdfSnapshot(
          root,
          () => true,
          [],
          installationDesign(undefined)
        );
        expect(!!snapshot.querySelector('[data-pdf-brand-logo]')).toBe(state === 'loaded');
        expect(fetch).not.toHaveBeenCalled();
      } finally {
        globalThis.fetch = previous;
      }
    }
  );
  function source(html: string) {
    const root = document.createElement('article');
    root.innerHTML = html;
    document.body.append(root);
    return root;
  }
  afterEach(() => {
    document.body.replaceChildren();
    jest.restoreAllMocks();
  });

  it('excludes transient time-series interaction without changing the SVG or value table', async () => {
    const root = source(
      '<app-timeseries><svg viewBox="0 0 640 220"><circle class="point" r="3" /></svg>' +
        '<div data-timeseries-interaction><span data-active-point></span><div role="tooltip">Aktiver Wert</div></div>' +
        '<details class="value-list"><summary>Daten und Export</summary><table><tr><td>2025</td><td>42</td></tr></table></details></app-timeseries>'
    );
    const snapshot = await capturePdfSnapshot(root, () => true);
    expect(snapshot.querySelector('[data-timeseries-interaction],[role=tooltip]')).toBeNull();
    expect(snapshot.textContent).not.toContain('Aktiver Wert');
    expect(snapshot.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 640 220');
    expect(snapshot.querySelector('circle')?.getAttribute('r')).toBe('3');
    expect(snapshot.querySelector('table')?.textContent).toContain('2025');
    expect(snapshot.querySelector('details')?.open).toBe(true);
  });

  it('captures actual computed swatch and bar colours with the comparison border and position', async () => {
    const root =
      source(`<style>.field { background: #ffb430; } .fill { background: #216078; } .comparison { border-left: 2px dashed #a5281b; }</style>
      <span class="field"></span><span class="fill" style="width:60%;left:30%"></span><div class="zero-axis" style="left:30%"></div><div class="comparison" style="left:37%"></div>`);
    const snapshot = await capturePdfSnapshot(root, () => true);
    const swatch = snapshot.querySelector<HTMLElement>('.field')!;
    const fill = snapshot.querySelector<HTMLElement>('.fill')!;
    const comparison = snapshot.querySelector<HTMLElement>('.comparison')!;
    expect(swatch.style.backgroundColor).toBe('rgb(255, 180, 48)');
    expect(fill.style.backgroundColor).toBe('rgb(33, 96, 120)');
    expect(fill.style.width).toBe('60%');
    expect(fill.style.left).toBe('30%');
    expect(snapshot.querySelector<HTMLElement>('.zero-axis')?.style.left).toBe('30%');
    expect(comparison.style.left).toBe('37%');
    expect(comparison.style.borderLeftColor).toBe('rgb(165, 40, 27)');
  });

  it('retains the visible column names without sort buttons or direction icons', async () => {
    const root = source(`<app-ranking><table><thead><tr><th>Rang</th>
      <th><button class="column-sort">Gebiet</button></th>
      <th><button class="column-sort">Wert <span aria-hidden="true">↓</span></button></th>
      </tr></thead></table></app-ranking>`);
    const snapshot = await capturePdfSnapshot(root, () => true);
    expect(Array.from(snapshot.querySelectorAll('th'), (cell) => cell.textContent?.trim())).toEqual(
      ['Rang', 'Gebiet', 'Wert']
    );
    expect(snapshot.querySelector('button')).toBeNull();
  });

  it('keeps long editorial text, review status, selected bars and full metadata without controls', async () => {
    const long = 'Überörtliche Bevölkerungsentwicklung '.repeat(900);
    const root =
      source(`<h1>Frage</h1><p>Geprüft am 20.10.2026</p><section><h2>Deutung</h2><p>${long}</p></section>
      <div class="row"><span>Gebiet</span><span class="fill" style="width:42%"></span><span>42</span></div>
      <app-map><details class="value-list"><summary>Kartendaten als Tabelle</summary><table><tbody><tr><th>Alpha</th><td>42 %</td></tr></tbody></table></details></app-map>
      <div class="data-basis"><details><summary>Quelle</summary><dl><dt>Datenhalter</dt><dd>Stadt</dd></dl></details></div>
      <fieldset><label><input type="radio" checked>Gewählte Ebene</label><label><input type="radio">Andere Ebene</label></fieldset>
      <app-image-export><button>PNG</button></app-image-export><app-pdf-export>Vorbereitung</app-pdf-export>`);
    const html = await capturePdfSnapshot(root, () => true, ['Zusatzindikator fehlt.']);
    const doc = html;
    expect(doc.textContent).toContain(long);
    expect(doc.textContent).toContain('Geprüft am 20.10.2026');
    expect(doc.textContent).toContain('Zusatzindikator fehlt.');
    expect(doc.querySelector('details')?.open).toBe(true);
    expect(doc.querySelector<HTMLDetailsElement>('app-map .value-list')?.open).toBe(true);
    expect(doc.querySelector('app-map table')?.textContent).toContain('42 %');
    expect(doc.querySelector('.fill')?.getAttribute('style')).toContain('42%');
    expect(doc.textContent).toContain('Gewählte Ebene');
    expect(doc.textContent).not.toContain('Andere Ebene');
    expect(doc.querySelector('button,input,app-image-export,app-pdf-export')).toBeNull();
    expect(root.querySelector('details')?.open).toBe(false);
  });

  it('reports map/CORS failure, unloaded image and video honestly without remote embeds', async () => {
    jest.spyOn(imageExport, 'mapImage').mockRejectedValue(new Error('Kartenkachel fehlt.'));
    const root =
      source(`<h1>Frage</h1><app-map><div class="surface"><img src="https://example.test/tile"></div></app-map>
      <img src="https://example.test/secret.jpg" alt="Bildbeschreibung"><video src="https://example.test/video"></video>
      <p>Textalternative zum Video</p><a href="https://example.test/source">Quelle</a>`);
    const html = await capturePdfSnapshot(root, () => true);
    const doc = html;
    expect(doc.textContent).toContain('Karte nicht übernommen. Kartenkachel fehlt.');
    expect(doc.textContent).toContain('Textalternative: Bildbeschreibung');
    expect(doc.textContent).toContain('Video wird in der PDF nicht wiedergegeben.');
    expect(doc.textContent).toContain('https://example.test/source');
    expect(doc.querySelector('[src],video')).toBeNull();
  });

  it('includes enabled location pins through the real map capture path', async () => {
    const root = source(
      '<app-map><div class="surface"><img class="leaflet-tile"><div class="leaflet-marker-pane"><div class="place-pin"><svg width="32" height="36" viewBox="0 0 32 36"><path d="M0 0L16 36L32 0Z"/></svg></div></div></div></app-map>'
    );
    const surface = root.querySelector<HTMLElement>('.surface')!;
    const tile = root.querySelector<HTMLImageElement>('.leaflet-tile')!;
    const pin = root.querySelector<SVGSVGElement>('svg')!;
    const rect = { left: 0, top: 0, right: 200, bottom: 100, width: 200, height: 100 } as DOMRect;
    surface.getBoundingClientRect = () => rect;
    tile.getBoundingClientRect = () => rect;
    pin.getBoundingClientRect = () =>
      ({ left: 40, top: 20, right: 72, bottom: 56, width: 32, height: 36 }) as DOMRect;
    Object.defineProperties(tile, { complete: { value: true }, naturalWidth: { value: 200 } });
    const decode = Image.prototype.decode;
    const create = URL.createObjectURL;
    const revoke = URL.revokeObjectURL;
    Image.prototype.decode = jest.fn().mockResolvedValue(undefined);
    URL.createObjectURL = jest.fn(() => 'blob:pin');
    URL.revokeObjectURL = jest.fn();
    const capture = imageExport.mapImage;
    let pinDrawn = false;
    jest.spyOn(imageExport, 'mapImage').mockImplementation(async (surface, current) => {
      const canvas = await capture(surface, current);
      const draw = canvas.getContext('2d')!.drawImage as jest.Mock;
      pinDrawn = draw.mock.calls.some(
        (call) => call[1] === 40 && call[2] === 20 && call[3] === 32 && call[4] === 36
      );
      return canvas;
    });
    try {
      const snapshot = await capturePdfSnapshot(root, () => true);
      expect(pinDrawn).toBe(true);
      expect(snapshot.querySelector('.snapshot-map')?.getAttribute('src')).toMatch(
        /^data:image\/png/
      );
    } finally {
      Image.prototype.decode = decode;
      URL.createObjectURL = create;
      URL.revokeObjectURL = revoke;
    }
  });

  it('embeds the captured map and refuses an obsolete state even when map capture fails', async () => {
    const canvas = imageExport.canvasFor(200, 100);
    jest.spyOn(imageExport, 'mapImage').mockResolvedValue(canvas);
    const root = source('<app-map><div class="surface" aria-label="Karte 2025"></div></app-map>');
    const html = await capturePdfSnapshot(root, () => true);
    expect(html.outerHTML).toContain('data:image/png');
    expect(html.outerHTML).toContain('Karte 2025');
    let current = true;
    jest.spyOn(imageExport, 'mapImage').mockImplementation(async () => {
      current = false;
      throw new Error('Kachel fehlt');
    });
    await expect(capturePdfSnapshot(root, () => current)).rejects.toThrow(
      'Darstellung wurde geändert'
    );
  });

  it('downloads only a real PDF Blob, supplies a filename and revokes the object URL', () => {
    jest.useFakeTimers();
    const create = (URL.createObjectURL = jest.fn(() => 'blob:pdf'));
    const revoke = (URL.revokeObjectURL = jest.fn());
    const click = jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    downloadPdf(new Blob(['%PDF-1.3'], { type: 'application/pdf' }), 'Frage / 2026');
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ type: 'application/pdf' }));
    const downloaded = click.mock.instances[0] as unknown as HTMLAnchorElement;
    expect(downloaded.download).toBe('kommonitor-Frage  2026.pdf');
    expect(downloaded.href).toBe('blob:pdf');
    expect(document.querySelector('a')).toBeNull();
    jest.runOnlyPendingTimers();
    expect(revoke).toHaveBeenCalledWith('blob:pdf');
    expect(() => downloadPdf(new Blob(['html'], { type: 'text/html' }), 'Frage')).toThrow();
    jest.useRealTimers();
  });
});
