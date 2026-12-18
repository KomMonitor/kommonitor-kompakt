import { EnvConfig } from './env-config.service';

describe('Installation configuration for a direct topic link', () => {
  it('does not add a central storage URL when the configuration field is missing', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ dataManagementUrl: 'https://api.example.test' }),
    });
    const env = new EnvConfig();
    await env.load();
    expect(env.topicViewsApiUrl).toBeUndefined();
    expect(env.dataSource).toBe('KomMonitor-Daten');
    expect(env.intendedProductUrl).toBe('Nicht konfiguriert');
  });

  it.each(['network', 'body'])('limits the configuration fetch, including %s', async (phase) => {
    jest.useFakeTimers();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      global.fetch = jest
        .fn()
        .mockImplementation(() =>
          phase === 'network'
            ? new Promise(() => {})
            : Promise.resolve({ ok: true, json: () => new Promise(() => {}) })
        );
      const env = new EnvConfig();
      let done = false;
      const pending = env.load().then(() => {
        done = true;
      });
      await jest.advanceTimersByTimeAsync(15000);
      expect(done).toBe(true);
      expect((global.fetch as jest.Mock).mock.calls[0][1].signal.aborted).toBe(true);
      expect(env.topicViewsApiUrl).toBeUndefined();
      expect(console.warn).toHaveBeenCalledWith(
        'Could not load app-config.json. Using defaults.',
        expect.objectContaining({ message: expect.stringContaining('Zeitlimit') })
      );
      await pending;
    } finally {
      jest.useRealTimers();
    }
  });

  afterEach(() => jest.restoreAllMocks());

  it('loads configuration relative to the base URL instead of the current route path', async () => {
    jest.spyOn(document, 'baseURI', 'get').mockReturnValue('https://example.test/kompakt/');
    const fetchMock = jest.fn().mockImplementation(async (url: string | URL) => {
      // The server resolves relative URLs against the current page, as a browser would.
      const resolved = new URL(String(url), 'https://example.test/kompakt/ansicht/beispiel');
      if (resolved.pathname !== '/kompakt/config/app-config.json') throw new Error('Fallback-HTML');
      return {
        ok: true,
        json: async () => ({ dataSource: 'Konfiguration am Anwendungseinstieg' }),
      };
    });
    global.fetch = fetchMock;
    const env = new EnvConfig();
    await env.load();
    expect(env.dataSource).toBe('Konfiguration am Anwendungseinstieg');
  });
});
