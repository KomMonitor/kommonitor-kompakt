import { DataManagement } from './data-management.service';

describe('Short-lived metadata lists', () => {
  const original = globalThis.fetch;
  let send: jest.Mock;
  let epoch: number;
  let token: jest.Mock;
  let data: DataManagement;
  const response = (raw: unknown = []) => ({ ok: true, text: async () => JSON.stringify(raw) });
  beforeEach(() => {
    epoch = 0;
    token = jest.fn().mockResolvedValue('synthetic');
    send = jest.fn().mockImplementation(async () => response());
    globalThis.fetch = send;
    data = new DataManagement({
      baseUrl: 'https://example.invalid',
      token,
      accessEpoch: () => epoch,
    });
  });
  afterEach(() => {
    globalThis.fetch = original;
    jest.restoreAllMocks();
  });

  it.each(['indicators', 'spatialLevels', 'georesources', 'topics'] as const)(
    'uses successful %s for 60 seconds and checks every reader state',
    async (kind) => {
      const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
      await data[kind]();
      now.mockReturnValue(60999);
      await data[kind]();
      expect(send).toHaveBeenCalledTimes(1);
      expect(token).toHaveBeenCalledTimes(kind === 'topics' ? 1 : 2);
      now.mockReturnValue(61000);
      await data[kind]();
      expect(send).toHaveBeenCalledTimes(2);
    }
  );

  it('does not let a blocked reader token read a success cache', async () => {
    await data.indicators();
    token.mockRejectedValueOnce(new Error('gesperrt'));
    await expect(data.indicators()).rejects.toThrow('gesperrt');
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('removes success caches on access changes even with the same token', async () => {
    await data.indicators();
    epoch++;
    await data.indicators();
    epoch++;
    await data.indicators();
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('keeps caller mutations out of the stored catalog', async () => {
    send.mockResolvedValue(response([{ indicatorId: 'one', datasetName: 'Original' }]));
    const first = await data.indicators();
    first[0]!.name = 'Verändert';
    expect((await data.indicators())[0]!.name).toBe('Original');
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('does not let late old responses populate the current cache', async () => {
    let finish!: (value: unknown) => void;
    send.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    const old = data.indicators();
    const outcome = old.catch((error: unknown) => error);
    await Promise.resolve();
    await Promise.resolve();
    epoch++;
    await data.indicators();
    finish(response());
    expect(await outcome).toEqual(expect.objectContaining({ status: 401 }));
    await data.indicators();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('does not cache errors or invalid metadata as success', async () => {
    send
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(response({ invalid: true }));
    await expect(data.indicators()).rejects.toThrow();
    await expect(data.indicators()).rejects.toThrow();
    await expect(data.indicators()).resolves.toEqual([]);
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('does not let in-flight lists repopulate a deliberately cleared cache', async () => {
    let finish!: (value: unknown) => void;
    send.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    const old = data.indicators();
    await Promise.resolve();
    await Promise.resolve();
    data.invalidateCatalogs();
    finish(response([{ indicatorId: 'old', datasetName: 'Alt' }]));
    await old;
    expect(await data.indicators()).toEqual([]);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('runs fresh lists separately despite a warm cache', async () => {
    await data.indicators();
    await Promise.all([data.fresh().indicators(), data.fresh().indicators()]);
    expect(send).toHaveBeenCalledTimes(3);
    expect(send.mock.calls.slice(1).every(([, init]) => init.cache === 'no-store')).toBe(true);
  });

  it('does not cache datasets or individual indicators', async () => {
    send.mockImplementation(async (url: string) =>
      response(
        url.includes('/indicators/one/')
          ? { features: [] }
          : url.endsWith('/indicators/one')
            ? { indicatorId: 'one' }
            : []
      )
    );
    await data.dataset('one', 'level', 2025);
    await data.dataset('one', 'level', 2025);
    expect(send.mock.calls.filter(([url]) => url.includes('/indicators/one'))).toHaveLength(4);
    expect(send.mock.calls.filter(([url]) => url.endsWith('/spatial-units'))).toHaveLength(1);
  });
});
