import { EnvConfig } from 'app/services/env-config/env-config.service';
import { installationDesign } from 'app/services/env-config/installation-design';
import { VIEW_EXPORT_AUTHORIZATION } from 'app/services/view-store/published-view-store';
import { TestBed } from '@angular/core/testing';
import { PdfExport } from './pdf-export.component';
import * as adapter from 'app/util/pdf-export';

describe('PDF download', () => {
  let selection: object;
  const blob = new Blob(['%PDF-1.3'], { type: 'application/pdf' });
  function setup() {
    const fixture = TestBed.createComponent(PdfExport);
    const root = document.createElement('article');
    root.append(fixture.nativeElement);
    const heading = document.createElement('h1');
    heading.textContent = 'Frage';
    root.append(heading);
    document.body.append(root);
    fixture.componentRef.setInput('source', root);
    fixture.componentRef.setInput('state', () => selection);
    fixture.componentRef.setInput('notes', ['Daten fehlen.']);
    fixture.detectChanges();
    return {
      fixture,
      root,
      start: fixture.nativeElement.querySelector('button') as HTMLButtonElement,
    };
  }
  beforeEach(() => {
    selection = {};
    jest.spyOn(adapter, 'createPdf').mockResolvedValue(blob);
    jest.spyOn(adapter, 'downloadPdf').mockImplementation(() => undefined);
  });
  afterEach(() => {
    document.body.replaceChildren();
    jest.restoreAllMocks();
  });

  it('rechecks the server after PDF rendering before releasing the download', async () => {
    let allowed = true;
    const { fixture, start } = setup();
    fixture.componentRef.setInput('authorize', async () => {
      if (!allowed) throw new Error('Synthetic source revoked');
    });
    fixture.detectChanges();
    jest.spyOn(adapter, 'createPdf').mockImplementation(async () => {
      allowed = false;
      return blob;
    });
    start.click();
    await fixture.whenStable();
    expect(adapter.createPdf).toHaveBeenCalledTimes(1);
    expect(adapter.downloadPdf).not.toHaveBeenCalled();
  });

  it('checks reader access before creating the PDF', async () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: VIEW_EXPORT_AUTHORIZATION,
          useValue: async () => {
            throw new Error('Ansicht zurückgezogen');
          },
        },
      ],
    });
    const { fixture, start } = setup();
    start.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    expect(adapter.createPdf).not.toHaveBeenCalled();
    expect(adapter.downloadPdf).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Ansicht zurückgezogen');
  });

  it('uses the source view authorization for an external draft PDF control', async () => {
    const { fixture, root, start } = setup();
    let allow!: () => void;
    const authorize = jest
      .fn()
      .mockResolvedValue(undefined)
      .mockImplementationOnce(() => new Promise<void>((resolve) => (allow = resolve)));
    fixture.componentRef.setInput('authorize', authorize);
    fixture.detectChanges();
    start.click();
    expect(authorize).toHaveBeenCalledTimes(1);
    expect(adapter.createPdf).not.toHaveBeenCalled();
    allow();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(adapter.createPdf).toHaveBeenCalledWith(
      root,
      expect.any(Function),
      ['Daten fehlen.'],
      expect.objectContaining({ name: expect.any(String), tokens: expect.any(Object) })
    );
    expect(adapter.downloadPdf).toHaveBeenCalledWith(blob, 'Frage');
    fixture.destroy();
  });

  it('rejects an external draft export before capture when its source authorization fails', async () => {
    const { fixture, start } = setup();
    fixture.componentRef.setInput('authorize', async () => {
      throw new Error('Medieneingabe noch offen');
    });
    fixture.detectChanges();
    start.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    expect(adapter.createPdf).not.toHaveBeenCalled();
    expect(adapter.downloadPdf).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Medieneingabe noch offen');
    fixture.destroy();
  });

  it('creates one PDF on duplicate clicks and starts a named Blob download without a print surface', async () => {
    const { fixture, root, start } = setup();
    expect(start.textContent).toContain('PDF herunterladen');
    start.click();
    start.click();
    fixture.detectChanges();
    expect(start.getAttribute('aria-disabled')).toBe('true');
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(adapter.createPdf).toHaveBeenCalledTimes(1);
    expect(adapter.createPdf).toHaveBeenCalledWith(
      root,
      expect.any(Function),
      ['Daten fehlen.'],
      expect.objectContaining({ name: expect.any(String), tokens: expect.any(Object) })
    );
    expect(fixture.nativeElement.querySelector('[role=alert]').textContent).toBe('');
    expect(adapter.downloadPdf).toHaveBeenCalledWith(blob, 'Frage');
    expect(fixture.nativeElement.querySelector('iframe,dialog')).toBeNull();
    expect(fixture.nativeElement.querySelector('[role=status]').textContent).toContain(
      'Download wurde gestartet'
    );
    fixture.destroy();
  });

  it.each(['leaflet-tooltip-pane', 'leaflet-popup-pane'])(
    'downloads despite transient mutations in %s',
    async (paneClass) => {
      let finish!: (value: Blob) => void;
      let current!: () => boolean;
      jest.spyOn(adapter, 'createPdf').mockImplementation(
        (_root, isCurrent) =>
          new Promise((resolve) => {
            current = isCurrent;
            finish = resolve;
          })
      );
      const { fixture, root, start } = setup();
      const map = document.createElement('app-map');
      map.innerHTML = `<div class="surface"><div class="${paneClass}"><div>Gebiet</div></div></div>`;
      root.append(map);
      const pane = map.querySelector(`.${paneClass}`)!;
      const tooltip = pane.firstElementChild as HTMLElement;
      start.click();
      tooltip.style.opacity = '0';
      // Check queued records as well as the asynchronous observer callback.
      const afterOpacity = current();
      tooltip.firstChild!.textContent = 'Hinweis';
      await Promise.resolve();
      tooltip.remove();
      await Promise.resolve();
      const afterRemoval = current();
      finish(blob);
      await new Promise((resolve) => setTimeout(resolve, 0));
      await fixture.whenStable();
      fixture.detectChanges();
      expect(afterOpacity).toBe(true);
      expect(afterRemoval).toBe(true);
      expect(adapter.downloadPdf).toHaveBeenCalledWith(blob, 'Frage');
      expect(fixture.nativeElement.querySelector('[role=alert]').textContent).toBe('');
      fixture.destroy();
    }
  );

  it.each(['selection', 'content', 'map overlay', 'design', 'destroy'])(
    'prevents a stale download after %s',
    async (change) => {
      let finish!: (value: Blob) => void;
      jest.spyOn(adapter, 'createPdf').mockImplementation(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          })
      );
      const { fixture, root, start } = setup();
      const map = document.createElement('app-map');
      map.innerHTML = '<div class="surface"><div class="leaflet-overlay-pane"></div></div>';
      root.append(map);
      start.click();
      if (change === 'selection') selection = {};
      if (change === 'design')
        jest
          .spyOn(TestBed.inject(EnvConfig), 'design', 'get')
          .mockReturnValue(installationDesign({ name: 'Neue Installation' }));
      if (change === 'content') root.querySelector('h1')!.textContent = 'Neue Frage';
      if (change === 'map overlay') {
        map.querySelector('.leaflet-overlay-pane')!.append(document.createElement('svg'));
      }
      if (change === 'destroy') fixture.destroy();
      finish(blob);
      await new Promise((resolve) => setTimeout(resolve, 0));
      await fixture.whenStable();
      expect(adapter.downloadPdf).not.toHaveBeenCalled();
      if (change !== 'destroy') fixture.destroy();
    }
  );

  it.each(['opacity', 'transform', 'width', 'source'])(
    'distinguishes tile fade from captured map changes during authorization: %s',
    async (change) => {
      let authorize!: () => void;
      TestBed.configureTestingModule({
        providers: [
          {
            provide: VIEW_EXPORT_AUTHORIZATION,
            useValue: jest
              .fn()
              .mockResolvedValue(undefined)
              .mockImplementationOnce(() => new Promise<void>((resolve) => (authorize = resolve))),
          },
        ],
      });
      const { fixture, root, start } = setup();
      const map = document.createElement('app-map');
      map.innerHTML =
        '<div class="surface"><img class="leaflet-tile leaflet-tile-loaded" style="width:256px;height:256px;transform:translate3d(0px,0px,0px);opacity:0.5" src="tile.png"></div>';
      root.append(map);
      const tile = map.querySelector('img')!;
      start.click();
      tile.style.opacity = '0.6';
      tile.style.opacity = '1';
      if (change === 'transform') tile.style.transform = 'translate3d(256px,0px,0px)';
      if (change === 'width') tile.style.width = '512px';
      if (change === 'source') tile.src = 'other-tile.png';
      authorize();
      await new Promise((resolve) => setTimeout(resolve, 0));
      await fixture.whenStable();
      if (change === 'opacity') {
        expect(adapter.createPdf).toHaveBeenCalledTimes(1);
        expect(adapter.downloadPdf).toHaveBeenCalledWith(blob, 'Frage');
      } else {
        expect(adapter.createPdf).not.toHaveBeenCalled();
        expect(adapter.downloadPdf).not.toHaveBeenCalled();
      }
      fixture.destroy();
    }
  );

  it('ignores mutations of export controls and allows retry after generation failure', async () => {
    jest.spyOn(adapter, 'createPdf').mockRejectedValueOnce(new Error('Erstellung fehlgeschlagen'));
    const { fixture, start } = setup();
    start.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role=alert]').textContent).toContain(
      'Erstellung fehlgeschlagen'
    );
    expect(adapter.downloadPdf).not.toHaveBeenCalled();
    start.click();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(adapter.downloadPdf).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.querySelector('[role=alert]').textContent).toBe('');
    fixture.destroy();
  });
});
