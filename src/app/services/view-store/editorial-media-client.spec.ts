import { EditorialMediaClient, MAX_MEDIA_BYTES } from './editorial-media-client';

const view = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const metadata = {
  id,
  viewId: view,
  contentType: 'image/png',
  size: 3,
  createdAt: '2026-10-26T10:00:00Z',
};
const response = (status: number, body: unknown) =>
  ({
    status,
    headers: { get: () => 'application/json' },
    json: async () => body,
  }) as unknown as Response;

describe('Central media transport', () => {
  it.each(['network', 'body'])('begrenzt hängende Bildleseabrufe in %s', async (phase) => {
    jest.useFakeTimers();
    try {
      send.mockImplementation(() =>
        phase === 'network'
          ? new Promise(() => {})
          : Promise.resolve({
              status: 200,
              headers: { get: () => 'image/png' },
              blob: () => new Promise(() => {}),
            })
      );
      let settled = false;
      const pending = client
        .load(view, { kind: 'central', mediaId: id, contentType: 'image/png' })
        .catch((error: unknown) => {
          settled = true;
          return error;
        });
      await jest.advanceTimersByTimeAsync(15000);
      expect(settled).toBe(true);
      expect(send.mock.calls[0][1].signal.aborted).toBe(true);
      expect(await pending).toMatchObject({
        uncertain: false,
        message: expect.stringContaining('Zeitlimit'),
      });
      expect(send).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  const session = {
    requireEditorSession: jest.fn(async () => {}),
    token: jest.fn(async () => 'synthetic-token'),
  };
  let send: jest.Mock;
  let client: EditorialMediaClient;
  beforeEach(() => {
    jest.clearAllMocks();
    send = jest.fn();
    client = new EditorialMediaClient('https://example.test/api/topic-views', session, send);
  });
  it('uploads raw bytes with a fresh session and hardened request options', async () => {
    const file = new File(['png'], 'test.png', { type: 'image/png' });
    send.mockResolvedValue(response(201, metadata));
    expect(await client.upload(view, file)).toEqual(metadata);
    expect(send).toHaveBeenCalledWith(`https://example.test/api/topic-views/${view}/media`, {
      method: 'POST',
      body: file,
      headers: { Authorization: 'Bearer synthetic-token', 'Content-Type': 'image/png' },
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
    expect(session.requireEditorSession).toHaveBeenCalledTimes(1);
    expect(session.token).toHaveBeenCalledTimes(1);
  });
  it.each([401, 404, 409, 413, 415, 503])('preserves status %s without retries', async (status) => {
    send.mockResolvedValue(
      response(status, { code: status === 409 ? 'MEDIA_LIMIT' : 'FAILURE', message: 'untrusted' })
    );
    await expect(
      client.upload(view, new File(['png'], 'x', { type: 'image/png' }))
    ).rejects.toMatchObject({ status });
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('classifies a blocked redirect/network failure as uncertain without retry', async () => {
    send.mockRejectedValue(new TypeError('redirect'));
    await expect(
      client.upload(view, new File(['png'], 'x', { type: 'image/png' }))
    ).rejects.toMatchObject({ uncertain: true });
    expect(send.mock.calls[0][1].redirect).toBe('error');
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('prevents invalid type and oversize before sending', async () => {
    await expect(
      client.upload(view, new File(['svg'], 'x', { type: 'image/svg+xml' }))
    ).rejects.toThrow('PNG');
    await expect(
      client.upload(
        view,
        new File([new Uint8Array(MAX_MEDIA_BYTES + 1)], 'x', { type: 'image/png' })
      )
    ).rejects.toThrow('5 MiB');
    expect(send).not.toHaveBeenCalled();
  });
  it('fetches authenticated bytes and validates their type', async () => {
    const blob = new Blob(['png'], { type: 'image/png' });
    send.mockResolvedValue({
      status: 200,
      headers: { get: () => 'image/png' },
      blob: async () => blob,
    });
    expect(
      await client.load(view, { kind: 'central', mediaId: id, contentType: 'image/png' })
    ).toBe(blob);
    expect(send.mock.calls[0][1]).toMatchObject({
      method: 'GET',
      headers: { Authorization: 'Bearer synthetic-token' },
      credentials: 'omit',
      redirect: 'error',
    });
  });
  it.each([
    'https://example.test/api/topic-views/',
    'https://example.test/api/topic-views?x=1',
    'https://user@example.test/api/topic-views',
  ])('rejects noncanonical base %s', async (base) => {
    await expect(
      new EditorialMediaClient(base, session, send).upload(
        view,
        new File(['png'], 'x', { type: 'image/png' })
      )
    ).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
  });
  it('does not send without a session', async () => {
    session.requireEditorSession.mockRejectedValueOnce(Error());
    await expect(
      client.upload(view, new File(['png'], 'x', { type: 'image/png' }))
    ).rejects.toThrow('Sitzung');
    expect(send).not.toHaveBeenCalled();
  });
  it('rejects mismatched success metadata as an uncertain upload', async () => {
    send.mockResolvedValue(response(201, { ...metadata, viewId: id }));
    await expect(
      client.upload(view, new File(['png'], 'x', { type: 'image/png' }))
    ).rejects.toMatchObject({ uncertain: true });
  });
});
