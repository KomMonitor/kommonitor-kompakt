import { VIEW_EXPORT_AUTHORIZATION } from 'app/services/view-store/published-view-store';
import { TestBed } from '@angular/core/testing';
import { ImageExport } from './image-export.component';
import * as adapter from 'app/util/image-export';

describe('Accessible image export action', () => {
  let selection: object;
  function setup(capture: (current: () => boolean) => Promise<HTMLCanvasElement>) {
    const fixture = TestBed.createComponent(ImageExport);
    fixture.componentRef.setInput('label', 'Karte als PNG speichern');
    fixture.componentRef.setInput('state', () => selection);
    fixture.componentRef.setInput('capture', capture);
    fixture.detectChanges();
    return fixture;
  }
  beforeEach(() => {
    selection = {};
    jest.spyOn(adapter, 'pngBlob').mockResolvedValue(new Blob(['png']));
    jest.spyOn(adapter, 'downloadPng').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('rechecks the server after image rendering before releasing the download', async () => {
    let allowed = true;
    TestBed.configureTestingModule({
      providers: [
        {
          provide: VIEW_EXPORT_AUTHORIZATION,
          useValue: async () => {
            if (!allowed) throw new Error('Synthetic source revoked');
          },
        },
      ],
    });
    const fixture = setup(async () => {
      allowed = false;
      return adapter.canvasFor(100, 100);
    });
    fixture.nativeElement.querySelector('button').click();
    await fixture.whenStable();
    expect(adapter.downloadPng).not.toHaveBeenCalled();
  });

  it('checks reader access before creating the image', async () => {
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
    const capture = jest.fn().mockResolvedValue(adapter.canvasFor(100, 100));
    const fixture = setup(capture);
    fixture.nativeElement.querySelector('button').click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    expect(capture).not.toHaveBeenCalled();
    expect(adapter.downloadPng).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Ansicht zurückgezogen');
  });

  it('keeps a named keyboard button, announces pending, and blocks duplicate work', async () => {
    let finish!: (canvas: HTMLCanvasElement) => void;
    const capture = jest.fn(
      () =>
        new Promise<HTMLCanvasElement>((resolve) => {
          finish = resolve;
        })
    );
    const fixture = setup(capture);
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button');
    button.click();
    fixture.detectChanges();
    button.click();
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(fixture.nativeElement.querySelector('[role=status]').textContent).toContain('erstellt');
    expect(capture).toHaveBeenCalledTimes(1);
    finish(adapter.canvasFor(100, 100));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(adapter.downloadPng).toHaveBeenCalledTimes(1);
    expect(button.textContent).toContain('Karte als PNG speichern');
  });
  it('reports an error and permits retry on the same button', async () => {
    const capture = jest
      .fn()
      .mockRejectedValueOnce(new Error('Kachel fehlt'))
      .mockResolvedValue(adapter.canvasFor(100, 100));
    const fixture = setup(capture);
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button');
    button.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role=alert]').textContent).toContain(
      'Kachel fehlt'
    );
    expect(button.textContent).toContain('Erneut versuchen');
    button.click();
    await fixture.whenStable();
    expect(adapter.downloadPng).toHaveBeenCalledTimes(1);
  });
  it.each(['selection', 'destroy'])('prevents stale downloads after %s', async (change) => {
    let finish!: (canvas: HTMLCanvasElement) => void;
    const fixture = setup(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    fixture.nativeElement.querySelector('button').click();
    if (change === 'destroy') fixture.destroy();
    else selection = {};
    finish(adapter.canvasFor(100, 100));
    await fixture.whenStable();
    expect(adapter.downloadPng).not.toHaveBeenCalled();
  });
});
