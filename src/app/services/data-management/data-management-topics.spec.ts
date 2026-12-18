import { DataManagement } from './data-management.service';

describe('Public topic list', () => {
  const original = globalThis.fetch;
  let fetchMock: jest.Mock;
  const response = () =>
    ({
      ok: true,
      text: async () => JSON.stringify([{ topicId: 't1', topicName: 'Alter', subTopics: [] }]),
    }) as Response;

  beforeEach(() => {
    fetchMock = jest.fn().mockImplementation(async () => response());
    globalThis.fetch = fetchMock;
  });
  afterEach(() => {
    globalThis.fetch = original;
  });

  it.each(['test-token', null])(
    'reads topics publicly regardless of the token (%s)',
    async (value) => {
      const token = jest.fn().mockResolvedValue(value);
      const data = new DataManagement({ baseUrl: 'https://example.invalid', token });

      await expect(data.topics()).resolves.toEqual([
        { id: 't1', name: 'Alter', resource: '', children: [] },
      ]);
      expect(fetchMock).toHaveBeenCalledWith('https://example.invalid/management/public/topics', {
        headers: { Accept: 'application/json, text/plain, */*' },
        signal: expect.any(AbortSignal),
      });
      expect(token).not.toHaveBeenCalled();
    }
  );

  it('deduplicates in-flight topic requests even when signed in', async () => {
    let finish!: (value: Response) => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        })
    );
    const data = new DataManagement({
      baseUrl: 'https://example.invalid',
      token: () => 'test-token',
    });
    const requests = [data.topics(), data.topics()];
    await Promise.resolve();
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    finish(response());
    await Promise.all(requests);
    await data.topics();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('runs fresh topic requests individually with no-store', async () => {
    const data = new DataManagement({
      baseUrl: 'https://example.invalid',
      token: () => 'test-token',
    }).fresh();
    await Promise.all([data.topics(), data.topics()]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [url, options] of fetchMock.mock.calls) {
      expect(url).toBe('https://example.invalid/management/public/topics');
      expect(options).toEqual({
        headers: { Accept: 'application/json, text/plain, */*' },
        cache: 'no-store',
        signal: expect.any(AbortSignal),
      });
    }
  });
});
