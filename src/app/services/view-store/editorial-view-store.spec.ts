import {
  EditorialViewStore,
  DraftTransportError,
  type DraftSnapshot,
} from './editorial-view-store';

import { PROVIDERS, VIEW_STORE, EDITORIAL_VIEW_STORE } from 'app/app.providers';
import { TestBed } from '@angular/core/testing';
import { Auth } from 'app/services/auth/auth.service';
import { EnvConfig } from 'app/services/env-config/env-config.service';

export const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const REV = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
export const NEXT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
export const SNAPSHOT: DraftSnapshot = {
  id: ID,
  revision: REV,
  ownerId: 'synthetic',
  permissions: [],
  publication: { version: 2, desiredPublic: false, snapshot: null },
  content: {
    schemaVersion: 1,
    id: ID,
    published: false,
    isPublic: false,
    question: 'Testfrage',
    topicField: '',
    teaser: '',
    leadIndicator: '',
    keyStatement: '',
    interpretation: '',
    caveat: '',
    owner: '',
    ownerMail: '',
    lastReviewed: '',
  },
};
export const response = (value: unknown, status = 200) =>
  ({
    status,
    headers: { get: () => 'application/json; charset=utf-8' },
    json: async () => value,
  }) as unknown as Response;

describe('Geschützter zentraler Entwurfstransport', () => {
  it.each(['network', 'body'])('begrenzt hängende Entwurfsleseabrufe in %s', async (phase) => {
    jest.useFakeTimers();
    try {
      send.mockImplementation(() =>
        phase === 'network'
          ? new Promise(() => {})
          : Promise.resolve({ ...response([]), json: () => new Promise(() => {}) })
      );
      let settled = false;
      const pending = store.list().catch((error: unknown) => {
        settled = true;
        return error;
      });
      await jest.advanceTimersByTimeAsync(15000);
      expect(settled).toBe(true);
      expect(send.mock.calls[0][1].signal.aborted).toBe(true);
      expect(await pending).toMatchObject({
        kind: 'timeout',
        writeOutcome: 'not-applicable',
        message: expect.stringContaining('Zeitlimit'),
      });
      expect(send).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  const url = 'https://synthetic.example/api/topic-views';
  let send: jest.Mock;
  let session: { token: jest.Mock; requireEditorSession: jest.Mock };
  let store: EditorialViewStore;
  beforeEach(() => {
    send = jest.fn();
    session = {
      token: jest.fn(async () => 'synthetic-token'),
      requireEditorSession: jest.fn(async () => {}),
    };
    store = new EditorialViewStore(url, session, send);
  });

  it('sendet direkte neue Freigabe und gewünschte Sichtbarkeit ausdrücklich als v2', async () => {
    const content = { ...SNAPSHOT.content, published: true, isPublic: true };
    send.mockResolvedValue(
      response(
        {
          ...SNAPSHOT,
          publication: { version: 2, desiredPublic: true, snapshot: { revision: REV, content } },
        },
        201
      )
    );
    await store.create({ ...SNAPSHOT.content, isPublic: true }, 'alpha', true);
    expect(JSON.parse(send.mock.calls[0][1].body)).toMatchObject({
      version: 2,
      published: true,
      isPublic: true,
      content: { published: false, isPublic: false },
    });
  });

  it('veröffentlicht den aktuellen Inhalt in einem CAS und fällt nie auf alte Antworten zurück', async () => {
    const current = { ...SNAPSHOT.content, question: 'Aktuelle Bearbeitung', isPublic: true };
    send.mockResolvedValueOnce(
      response({
        ...SNAPSHOT,
        revision: NEXT,
        publication: {
          version: 2,
          desiredPublic: true,
          snapshot: { revision: NEXT, content: { ...current, published: true } },
        },
      })
    );
    await store.publication(SNAPSHOT, true, true, current);
    expect(JSON.parse(send.mock.calls[0][1].body)).toEqual({
      version: 2,
      expectedRevision: REV,
      published: true,
      isPublic: true,
      content: { ...current, published: false, isPublic: false },
    });
    const legacy = { ...SNAPSHOT } as Partial<DraftSnapshot>;
    delete legacy.publication;
    send.mockResolvedValueOnce(response({ ...legacy, revision: NEXT }));
    await expect(store.publication(SNAPSHOT, true, true, current)).rejects.toMatchObject({
      kind: 'invalid-response',
      writeOutcome: 'unknown',
    });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('sendet die Eigentümerorganisation neben content', async () => {
    send.mockResolvedValue(response(SNAPSHOT, 201));
    await store.create(SNAPSHOT.content, 'Kreis.mit.Punkt');
    expect(JSON.parse(send.mock.calls[0][1].body).ownerOrganization).toBe('Kreis.mit.Punkt');
  });

  it.each([
    { error: { code: 'OWNER_ORGANIZATION_REQUIRED' } },
    { code: 'OWNER_ORGANIZATION_REQUIRED', message: 'untrusted' },
  ])('erklärt eine erforderliche Eigentümerorganisation bei 400', async (body) => {
    send.mockResolvedValue(response(body, 400));
    await expect(store.create(SNAPSHOT.content)).rejects.toMatchObject({
      message: expect.stringContaining('Wählen Sie eine Eigentümerorganisation'),
      writeOutcome: 'rejected',
      status: 400,
    });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('creates without client id, returns server id and preserves opaque JSON', async () => {
    const content = {
      ...SNAPSHOT.content,
      id: 'local',
      extension: { future: ['kept'] },
      layout: [{ id: 'future', width: 3 }],
    };
    send.mockResolvedValue(response(SNAPSHOT, 201));
    expect((await store.create(content as unknown as typeof SNAPSHOT.content)).id).toBe(ID);
    const options = send.mock.calls[0][1];
    const body = JSON.parse(options.body);
    expect(body.content.id).toBeUndefined();
    expect(body.content.extension).toEqual({ future: ['kept'] });
    expect(body.content.layout).toEqual([{ id: 'future', width: 3 }]);
    expect(body.content.schemaVersion).toBe(1);
    expect(body.content.published).toBe(false);
    expect(options).toMatchObject({
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
  });

  it('uses the caller snapshot for update and delete even after a list refresh', async () => {
    send
      .mockResolvedValueOnce(response([{ ...SNAPSHOT, revision: NEXT }]))
      .mockResolvedValueOnce(response({ ...SNAPSHOT, revision: NEXT }))
      .mockResolvedValueOnce(response({ id: ID, deleted: true }));
    await store.list();
    await store.update(SNAPSHOT, SNAPSHOT.content);
    await store.remove(SNAPSHOT);
    expect(JSON.parse(send.mock.calls[1][1].body).expectedRevision).toBe(REV);
    expect(JSON.parse(send.mock.calls[2][1].body).expectedRevision).toBe(REV);
  });

  it('never upserts an unknown existing id', async () => {
    send.mockResolvedValue(response({ error: { code: 'NOT_FOUND' } }, 404));
    await expect(store.update(SNAPSHOT, SNAPSHOT.content)).rejects.toMatchObject({
      kind: 'not-found',
      writeOutcome: 'rejected',
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1].method).toBe('PUT');
  });

  it.each([401, 403, 409, 503])('classifies controlled HTTP %s without retry', async (status) => {
    send.mockResolvedValue(response({ error: { code: 'SYNTHETIC' } }, status));
    await expect(store.update(SNAPSHOT, SNAPSHOT.content)).rejects.toMatchObject({
      status,
      writeOutcome: status === 503 ? 'unknown' : 'rejected',
    });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('treats a lost write response as unknown with no fallback', async () => {
    const write = jest.spyOn(Storage.prototype, 'setItem');
    send.mockRejectedValue(new Error('synthetic lost response'));
    await expect(store.create(SNAPSHOT.content)).rejects.toMatchObject({
      kind: 'network',
      writeOutcome: 'unknown',
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(write).not.toHaveBeenCalled();
    write.mockRestore();
  });

  it('treats invalid success response as unknown', async () => {
    send.mockResolvedValue(
      response({ ...SNAPSHOT, content: { ...SNAPSHOT.content, published: true } }, 201)
    );
    await expect(store.create(SNAPSHOT.content)).rejects.toBeInstanceOf(DraftTransportError);
    await expect(store.create(SNAPSHOT.content)).rejects.toMatchObject({ writeOutcome: 'unknown' });
  });

  it('fails before a request when session or token is missing', async () => {
    session.requireEditorSession.mockRejectedValue(new Error());
    await expect(store.create(SNAPSHOT.content)).rejects.toMatchObject({
      writeOutcome: 'not-sent',
      kind: 'token',
    });
    session.requireEditorSession.mockResolvedValue(undefined);
    session.token.mockResolvedValue(null);
    await expect(store.remove(SNAPSHOT)).rejects.toMatchObject({
      writeOutcome: 'not-sent',
      kind: 'token',
    });
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    '',
    '/api/topic-views',
    'https://u:p@synthetic.example/api/topic-views',
    'https://synthetic.example/api/topic-views?',
    'https://synthetic.example/api/topic-views#',
    'https://synthetic.example/api/topic-views/',
    null,
  ])('fails closed for configured invalid address %s', async (baseUrl) => {
    const invalid = new EditorialViewStore(baseUrl, session, send);
    await expect(invalid.list()).rejects.toMatchObject({ kind: 'input' });
    expect(send).not.toHaveBeenCalled();
  });

  it('keeps protected repository separate from the public local store', async () => {
    TestBed.configureTestingModule({
      providers: [
        ...PROVIDERS,
        {
          provide: Auth,
          useValue: { ...session, readerToken: session.token, accessEpoch: () => 0 },
        },
        { provide: EnvConfig, useValue: { topicViewsApiUrl: url } },
      ],
    });
    expect(TestBed.inject(EDITORIAL_VIEW_STORE)).toBeInstanceOf(EditorialViewStore);
    localStorage.clear();
    const previousFetch = globalThis.fetch;
    const fetch = jest.fn().mockResolvedValue(response([]));
    globalThis.fetch = fetch;
    await expect(TestBed.inject(VIEW_STORE).all()).resolves.toEqual([]);
    expect(fetch.mock.calls[0][0]).toBe(url + '/published');
    globalThis.fetch = previousFetch;
    expect(TestBed.inject(VIEW_STORE)).not.toBe(TestBed.inject(EDITORIAL_VIEW_STORE));
  });
});

describe('Publikationsvertrag', () => {
  const url = 'https://synthetic.example/api/topic-views';
  const session = { token: async () => 'synthetic-token', requireEditorSession: async () => {} };
  it('liest veröffentlichte Envelopes zum Überarbeiten', async () => {
    const published = {
      ...SNAPSHOT,
      publication: {
        version: 2,
        desiredPublic: true,
        snapshot: {
          revision: REV,
          content: { ...SNAPSHOT.content, published: true, isPublic: true },
        },
      },
    };
    const store = new EditorialViewStore(
      url,
      session,
      jest.fn().mockResolvedValue(response([published]))
    );
    expect((await store.list())[0].publication.snapshot?.content.published).toBe(true);
  });
  it('trennt gewünschte Sichtbarkeit vom unveröffentlichten Arbeitsstand', async () => {
    const send = jest.fn().mockResolvedValue(response({ ...SNAPSHOT, revision: NEXT }));
    const store = new EditorialViewStore(url, session, send);
    await store.update(SNAPSHOT, { ...SNAPSHOT.content, published: true, isPublic: true });
    expect(JSON.parse(send.mock.calls[0][1].body).content).toMatchObject({
      published: false,
      isPublic: false,
    });
  });
  it('veröffentlicht explizit mit gespeicherter Revision und akzeptiert 200', async () => {
    const send = jest.fn().mockResolvedValue(
      response({
        ...SNAPSHOT,
        revision: NEXT,
        publication: {
          version: 2,
          desiredPublic: true,
          snapshot: {
            revision: NEXT,
            content: { ...SNAPSHOT.content, published: true, isPublic: true },
          },
        },
      })
    );
    const store = new EditorialViewStore(url, session, send);
    const publish = store as unknown as {
      publication(s: DraftSnapshot, published: boolean, isPublic: boolean): Promise<DraftSnapshot>;
    };
    expect((await publish.publication(SNAPSHOT, true, true)).revision).toBe(NEXT);
    expect(send.mock.calls[0][0]).toBe(url + '/' + ID + '/publication');
    expect(JSON.parse(send.mock.calls[0][1].body)).toEqual({
      version: 2,
      content: SNAPSHOT.content,
      expectedRevision: REV,
      published: true,
      isPublic: true,
    });
  });
  it('erhält serverseitige Pflichtfelder als abgewiesenen Ausgang', async () => {
    const send = jest
      .fn()
      .mockResolvedValue(
        response({ error: { code: 'PUBLICATION_INVALID', fields: ['question'] } }, 400)
      );
    const store = new EditorialViewStore(url, session, send);
    const publish = store as unknown as {
      publication(s: DraftSnapshot, published: boolean, isPublic: boolean): Promise<DraftSnapshot>;
    };
    await expect(publish.publication(SNAPSHOT, true, false)).rejects.toMatchObject({
      kind: 'publication-invalid',
      writeOutcome: 'rejected',
      fields: ['question'],
    });
  });
});
