import { ApiError, KomMonitorClient } from './kommonitor-api.client';
import { DataManagement } from '../data-management/data-management.service';

describe('Concurrent data requests', () => {
  it.each(['network', 'body'])(
    'ends hanging %s requests and clears the in-flight bundle',
    async (phase) => {
      jest.useFakeTimers();
      try {
        fetchMock.mockImplementation(() =>
          phase === 'network'
            ? new Promise(() => {})
            : Promise.resolve({ ok: true, text: () => new Promise(() => {}) })
        );
        const client = new KomMonitorClient({ baseUrl: 'https://example.invalid' });
        const pending = client.fetch('/indicators');
        let settled = false;
        const outcome = pending.catch((error: unknown) => {
          settled = true;
          return error;
        });
        await jest.advanceTimersByTimeAsync(15000);
        expect(settled).toBe(true);
        expect(await outcome).toEqual(
          expect.objectContaining({ message: expect.stringContaining('Zeitlimit') })
        );
        expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
        fetchMock.mockResolvedValue(response());
        await expect(client.fetch('/indicators')).resolves.toEqual([]);
        expect(fetchMock).toHaveBeenCalledTimes(2);
      } finally {
        jest.useRealTimers();
      }
    }
  );

  const original = globalThis.fetch;
  let fetchMock: jest.Mock;
  let finish: (response: Response) => void;
  const response = () => ({ ok: true, text: async () => '[]' }) as Response;
  const flush = async () => {
    await Promise.resolve();
    await Promise.resolve();
  };

  beforeEach(() => {
    fetchMock = jest.fn().mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        })
    );
    globalThis.fetch = fetchMock;
  });
  afterEach(() => {
    globalThis.fetch = original;
  });

  it('bundles identical in-flight GETs while still checking every token', async () => {
    const token = jest.fn().mockResolvedValue('eins');
    const client = new KomMonitorClient({ baseUrl: 'https://example.invalid', token });
    const requests = [client.fetch('/indicators'), client.fetch('/indicators')];
    await flush();
    expect(token).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    finish(response());
    await Promise.all(requests);
    const later = client.fetch('/indicators');
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    finish(response());
    await later;
  });

  it('separates tokens, public routes and different paths', async () => {
    fetchMock.mockImplementation(async () => response());
    const token = jest
      .fn()
      .mockResolvedValueOnce('eins')
      .mockResolvedValueOnce('zwei')
      .mockResolvedValueOnce(null);
    const client = new KomMonitorClient({ baseUrl: 'https://example.invalid', token });
    await Promise.all([
      client.fetch('/indicators'),
      client.fetch('/indicators'),
      client.fetch('/indicators'),
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer eins');
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer zwei');
    expect(fetchMock.mock.calls[2][0]).toContain('/public/indicators');
    expect(fetchMock.mock.calls[2][1].headers.Authorization).toBeUndefined();
  });

  it('does not let a failed token check adopt an in-flight request', async () => {
    const token = jest
      .fn()
      .mockResolvedValueOnce('eins')
      .mockRejectedValueOnce(new Error('gesperrt'));
    const client = new KomMonitorClient({ baseUrl: 'https://example.invalid', token });
    const first = client.fetch('/indicators');
    await flush();
    await expect(client.fetch('/indicators')).rejects.toThrow('gesperrt');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    finish(response());
    await first;
  });

  it('clears failed GETs for genuine retries as well', async () => {
    const client = new KomMonitorClient({ baseUrl: 'https://example.invalid' });
    const first = client.fetch('/indicators');
    const second = client.fetch('/indicators');
    const results = Promise.allSettled([first, second]);
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    finish({ ok: false, status: 403, statusText: 'Forbidden', text: async () => '' } as Response);
    expect(
      (await results).every((r) => r.status === 'rejected' && r.reason instanceof ApiError)
    ).toBe(true);
    const retry = client.fetch('/indicators');
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    finish(response());
    await retry;
  });

  it('always performs no-store requests as separate network requests, including concurrently', async () => {
    fetchMock.mockImplementation(async () => response());
    const client = new KomMonitorClient({ baseUrl: 'https://example.invalid', cache: 'no-store' });
    await Promise.all([client.fetch('/indicators'), client.fetch('/indicators')]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [, options] of fetchMock.mock.calls) expect(options.cache).toBe('no-store');
  });

  it('separates sessions even with identical tokens', async () => {
    const finishes: ((value: Response) => void)[] = [];
    fetchMock.mockImplementation(() => new Promise<Response>((resolve) => finishes.push(resolve)));
    let epoch = 0;
    const client = new KomMonitorClient({
      baseUrl: 'https://example.invalid',
      token: () => 'gleich',
      accessEpoch: () => epoch,
    });
    const first = client.fetch('/indicators');
    await flush();
    epoch++;
    const second = client.fetch('/indicators');
    const outcome = Promise.allSettled([first, second]);
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    finishes.forEach((resolve) => resolve(response()));
    expect(await outcome).toEqual([
      expect.objectContaining({
        status: 'rejected',
        reason: expect.objectContaining({ status: 401 }),
      }),
      expect.objectContaining({ status: 'fulfilled' }),
    ]);
  });

  it('shares neither different paths nor client instances', async () => {
    fetchMock.mockImplementation(async () => response());
    const first = new KomMonitorClient({ baseUrl: 'https://example.invalid' });
    const second = new KomMonitorClient({ baseUrl: 'https://example.invalid' });
    await Promise.all([
      first.fetch('/indicators'),
      first.fetch('/spatial-units'),
      second.fetch('/indicators'),
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('repeats the actual request after a network error', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('offline')).mockResolvedValueOnce(response());
    const client = new KomMonitorClient({ baseUrl: 'https://example.invalid' });
    await expect(client.fetch('/indicators')).rejects.toThrow('offline');
    await expect(client.fetch('/indicators')).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('bundles spatial levels and freshly checks values and references for each new view', async () => {
    const finishes: (() => void)[] = [];
    fetchMock.mockImplementation(
      (url: string) =>
        new Promise<Response>((resolve) => {
          const raw = url.endsWith('/indicators/one')
            ? { indicatorId: 'one' }
            : url.endsWith('/spatial-units')
              ? []
              : { features: [] };
          finishes.push(() =>
            resolve({ ok: true, text: async () => JSON.stringify(raw) } as Response)
          );
        })
    );
    const data = new DataManagement({ baseUrl: 'https://example.invalid' });
    const requests = [
      data.spatialLevels(),
      data.dataset('one', 'level', 2025, true),
      data.dataset('one', 'level', 2025),
    ];
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(
      fetchMock.mock.calls
        .filter(([url]) => !url.endsWith('/spatial-units'))
        .every(([, init]) => init.cache === 'no-store')
    ).toBe(true);
    finishes.forEach((resolve) => resolve());
    await Promise.all(requests);
  });
});
