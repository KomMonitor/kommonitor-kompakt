import { BrowserViewBackup } from './browser-view-backup.service';
import { LOCAL_VIEWS_STORAGE_KEY } from './view-store.service';

describe('Browserstand sichern', () => {
  let blob: Blob;
  let click: jest.SpyInstance;
  const create = URL.createObjectURL;
  const revoke = URL.revokeObjectURL;

  beforeEach(() => {
    localStorage.clear();
    jest.useFakeTimers();
    URL.createObjectURL = jest.fn((value: Blob) => {
      blob = value;
      return 'blob:backup';
    });
    URL.revokeObjectURL = jest.fn();
    click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
    URL.createObjectURL = create;
    URL.revokeObjectURL = revoke;
    localStorage.clear();
  });

  function text(value: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsText(value);
    });
  }

  it.each(['{kaputt\r\n ä', '  {"version": 99, "unknown": ["ß"], "views": null}\n', ''])(
    'sichert den exakten gespeicherten Text ohne Normalisierung (%p)',
    async (raw) => {
      localStorage.setItem(LOCAL_VIEWS_STORAGE_KEY, raw);
      const write = jest.spyOn(Storage.prototype, 'setItem');
      const remove = jest.spyOn(Storage.prototype, 'removeItem');
      expect(new BrowserViewBackup().download()).toBe('downloaded');
      const content = text(blob);
      await jest.runAllTimersAsync();
      expect(await content).toBe(raw);
      expect(localStorage.getItem(LOCAL_VIEWS_STORAGE_KEY)).toBe(raw);
      expect(write).not.toHaveBeenCalled();
      expect(remove).not.toHaveBeenCalled();
      expect(click.mock.instances[0].download).toBe('kommonitor-browserstand.json');
      expect(document.querySelector('a[download]')).toBeNull();
    }
  );

  it('meldet fehlenden Bestand und liest keine fremden Schlüssel', () => {
    localStorage.setItem('fremd', 'unberührt');
    const read = jest.spyOn(Storage.prototype, 'getItem');
    expect(new BrowserViewBackup().download()).toBe('absent');
    expect(read.mock.calls).toEqual([[LOCAL_VIEWS_STORAGE_KEY]]);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(click).not.toHaveBeenCalled();
  });

  it('reicht Lesefehler weiter, ohne einen Download anzustoßen', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('gesperrt');
    });
    expect(() => new BrowserViewBackup().download()).toThrow('gesperrt');
    expect(click).not.toHaveBeenCalled();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it.each(['url', 'click'])('räumt bei Downloadfehlern auf (%s)', (failure) => {
    localStorage.setItem(LOCAL_VIEWS_STORAGE_KEY, '{kaputt');
    if (failure === 'url') {
      jest.mocked(URL.createObjectURL).mockImplementation(() => {
        throw new Error('download');
      });
    } else {
      click.mockImplementation(() => {
        throw new Error('download');
      });
    }
    expect(() => new BrowserViewBackup().download()).toThrow('download');
    expect(localStorage.getItem(LOCAL_VIEWS_STORAGE_KEY)).toBe('{kaputt');
    expect(document.querySelector('a[download]')).toBeNull();
    jest.runOnlyPendingTimers();
    if (failure === 'click') expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:backup');
  });
});
