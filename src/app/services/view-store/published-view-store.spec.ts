import { PublishedViewStore } from './published-view-store';
import { VIEWS } from 'app/components/topic-view/testing/topic-views.data';

const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const revision = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const mediaId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const content = { ...VIEWS[0], id, schemaVersion: 1, published: true, isPublic: true };
const envelope = { id, revision, content };
const response = (body: unknown, status = 200): Response =>
  ({
    status,
    headers: { get: () => 'application/json' },
    json: async () => body,
  }) as unknown as Response;

describe('Central published reader', () => {
  it.each(['network', 'body', 'media'])(
    'times out hanging reader requests in %s',
    async (phase) => {
      jest.useFakeTimers();
      try {
        send.mockImplementation(() =>
          phase === 'network'
            ? new Promise(() => {})
            : Promise.resolve({
                status: 200,
                headers: { get: () => (phase === 'media' ? 'image/png' : 'application/json') },
                json: () => new Promise(() => {}),
                blob: () => new Promise(() => {}),
              })
        );
        let settled = false;
        const pending = (
          phase === 'media'
            ? store.load(id, { kind: 'central', mediaId, contentType: 'image/png' })
            : store.all()
        ).catch((error: unknown) => {
          settled = true;
          return error;
        });
        await jest.advanceTimersByTimeAsync(15000);
        expect(settled).toBe(true);
        expect(send.mock.calls[0][1].signal.aborted).toBe(true);
        expect(await pending).toEqual(
          expect.objectContaining({ message: expect.stringContaining('Zeitlimit') })
        );
        expect(send).toHaveBeenCalledTimes(1);
        send.mockResolvedValue(response([envelope]));
        await expect(store.all()).resolves.toHaveLength(1);
        expect(send).toHaveBeenCalledTimes(2);
      } finally {
        jest.useRealTimers();
      }
    }
  );

  let epoch: number;
  let token: jest.Mock;
  let send: jest.Mock;
  let store: PublishedViewStore;
  beforeEach(() => {
    epoch = 1;
    token = jest.fn().mockResolvedValue(null);
    send = jest.fn().mockResolvedValue(response([envelope]));
    store = new PublishedViewStore(
      'https://synthetic.example/api/topic-views',
      {
        token,
        accessEpoch: () => epoch,
      },
      send
    );
  });

  it('coalesces only in-flight list requests and checks each reader separately', async () => {
    let finish!: (value: Response) => void;
    send.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        })
    );
    const requests = [store.all(), store.all()];
    await Promise.resolve();
    await Promise.resolve();
    expect(token).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledTimes(1);
    finish(response([envelope]));
    await Promise.all(requests);
    await store.all();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('does not let a failed reader check adopt an in-flight list', async () => {
    let finish!: (value: Response) => void;
    send.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        })
    );
    const first = store.all();
    await Promise.resolve();
    await Promise.resolve();
    token.mockRejectedValueOnce(new Error('blocked'));
    await expect(store.all()).rejects.toThrow();
    finish(response([envelope]));
    await first;
    expect(send).toHaveBeenCalledTimes(1);
  });

  it.each([null, 'synthetic-token'])(
    'reads anonymously or with an existing session %s',
    async (value) => {
      token.mockResolvedValue(value);
      expect((await store.all())[0].id).toBe(id);
      expect(send.mock.calls[0][0]).toBe('https://synthetic.example/api/topic-views/published');
      expect(send.mock.calls[0][1]).toMatchObject({
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
      });
      expect(send.mock.calls[0][1].headers).toEqual(
        value ? { Authorization: `Bearer ${value}` } : {}
      );
    }
  );

  it.each([401, 403, 503])('does not treat %s as anonymous or local success', async (status) => {
    send.mockResolvedValue(response({ error: { code: 'UNAVAILABLE' } }, status));
    await expect(store.all()).rejects.toMatchObject({ status });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('normalizes missing, revoked and foreign individual views', async () => {
    send.mockResolvedValue(response({ error: { code: 'NOT_FOUND' } }, 404));
    await expect(store.get(id)).resolves.toBeNull();
    await expect(store.get('browser-altbestand')).resolves.toBeNull();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('discards late responses after the session changes', async () => {
    send.mockImplementation(async () => {
      epoch++;
      return response([envelope]);
    });
    await expect(store.all()).rejects.toMatchObject({ status: 401 });
  });

  it('also discards content read late after the response headers', async () => {
    send.mockResolvedValue({
      ...response([]),
      json: async () => {
        epoch++;
        return [envelope];
      },
    });
    await expect(store.all()).rejects.toMatchObject({ status: 401 });
  });

  it('discards image bytes read late after the response headers', async () => {
    send.mockResolvedValue({
      status: 200,
      headers: { get: () => 'image/png' },
      blob: async () => {
        epoch++;
        return new Blob(['png'], { type: 'image/png' });
      },
    });
    await expect(
      store.load(id, { kind: 'central', mediaId, contentType: 'image/png' })
    ).rejects.toMatchObject({ status: 401 });
  });

  it.each([
    { ...envelope, ownerId: 'vertraulich' },
    { ...envelope, content: { ...content, published: false } },
    { ...envelope, content: { ...content, isPublic: 'yes' } },
  ])('rejects invalid reader responses', async (entry) => {
    send.mockResolvedValue(response([entry]));
    await expect(store.all()).rejects.toThrow();
  });

  it('fetches only the referenced image through the reader path', async () => {
    send.mockResolvedValue({
      status: 200,
      headers: { get: () => 'image/png' },
      blob: async () => new Blob(['png'], { type: 'image/png' }),
    });
    await expect(
      store.load(id, { kind: 'central', mediaId, contentType: 'image/png' })
    ).resolves.toBeInstanceOf(Blob);
    expect(send.mock.calls[0][0]).toBe(
      `https://synthetic.example/api/topic-views/published/${id}/media/${mediaId}`
    );
  });

  it('reads the historical direct central image reference compatibly', async () => {
    send.mockResolvedValue(
      response([
        {
          ...envelope,
          content: {
            ...content,
            media: {
              kind: 'central',
              mediaId,
              contentType: 'image/png',
              caption: 'Bild',
              altText: 'Alternative',
            },
          },
        },
      ])
    );
    expect((await store.all())[0].media).toMatchObject({
      kind: 'image',
      media: { kind: 'central', mediaId, contentType: 'image/png' },
    });
  });

  it('never grants write access', async () => {
    await expect(store.save()).rejects.toMatchObject({ status: 403 });
    await expect(store.remove()).rejects.toMatchObject({ status: 403 });
    await expect(store.reset()).rejects.toMatchObject({ status: 403 });
    expect(send).not.toHaveBeenCalled();
  });
});
