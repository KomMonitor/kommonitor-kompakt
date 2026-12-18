import { normalizeTopicView } from 'app/models/topic-view.contract';
import type { TopicView } from 'app/models/topic-view.models';
import { EditorialMediaClient } from './editorial-media-client';
import { RequestTimeoutError, withRequestTimeout } from '../http/request-timeout';

export interface DraftSnapshot {
  id: string;
  revision: string;
  ownerId: string;
  permissions: { orgId: string; level: 'viewer' | 'editor' | 'creator' }[];
  content: TopicView;
  publication: {
    version: 2;
    desiredPublic: boolean;
    snapshot: { revision: string; content: TopicView } | null;
  };
}

type FailureKind =
  | 'publication-invalid'
  | 'owner-organization'
  | 'input'
  | 'token'
  | 'network'
  | 'timeout'
  | 'invalid-response'
  | 'conflict'
  | 'auth'
  | 'forbidden'
  | 'not-found'
  | 'request'
  | 'unavailable';
type WriteOutcome = 'not-applicable' | 'not-sent' | 'rejected' | 'unknown';

export class DraftTransportError extends Error {
  constructor(
    readonly kind: FailureKind,
    readonly writeOutcome: WriteOutcome = 'not-applicable',
    readonly status: number | null = null,
    readonly fields: string[] = []
  ) {
    super(
      kind === 'timeout'
        ? 'Das Zeitlimit für die zentralen Entwürfe wurde überschritten. Ihre Eingaben bleiben erhalten. Bitte laden Sie die Liste erneut.'
        : kind === 'publication-invalid'
          ? 'Die Veröffentlichung ist unvollständig. Prüfen Sie die markierten Pflichtangaben. Ihre Eingaben bleiben erhalten.'
          : kind === 'owner-organization'
            ? 'Wählen Sie eine Eigentümerorganisation für den neuen zentralen Entwurf. Ihre Eingaben bleiben erhalten.'
            : kind === 'conflict'
              ? 'Der zentrale Entwurf wurde inzwischen geändert. Ihre Eingaben bleiben erhalten. Prüfen Sie Ihre Eingaben. Verwerfen Sie die Bearbeitung nur bewusst. Aktualisieren Sie danach die zentrale Liste und öffnen Sie die Ansicht erneut.'
              : writeOutcome === 'unknown'
                ? 'Die Schreibbestätigung fehlt. Der Vorgang kann auf dem Server bereits wirksam sein. Ihre Eingaben bleiben erhalten. Nicht erneut speichern oder löschen. Prüfen Sie nach bewusster Beendigung der Bearbeitung die zentrale Liste. Bei neuer Anlage muss der Vorgang vor einer weiteren Anlage geklärt werden.'
                : ['token', 'auth', 'forbidden'].includes(kind)
                  ? 'Ihre Sitzung erlaubt den Zugriff auf zentrale Entwürfe nicht. Melden Sie sich erneut mit einem berechtigten Zugang an. Ihre Eingaben bleiben erhalten.'
                  : kind === 'input'
                    ? 'Die zentrale Entwurfsadresse oder die übergebenen Daten sind ungültig. Prüfen Sie die Konfiguration. Ihre Eingaben bleiben erhalten.'
                    : 'Die zentralen Entwürfe sind derzeit nicht verfügbar oder die Antwort ist ungültig. Ihre Eingaben bleiben erhalten. Prüfen Sie den Dienst und laden Sie die Liste erneut.'
    );
  }
}

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const uuid = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

/**
 * Typed editorial client without retries, storage or ambient identity.
 * Snapshots belong to callers; listing never replaces an opened revision.
 */
export class EditorialViewStore {
  readonly media: EditorialMediaClient;
  constructor(
    private readonly baseUrl: unknown,
    private readonly session: {
      token(): Promise<string | null>;
      requireEditorSession(): Promise<void>;
    },
    private readonly fetchImplementation: typeof fetch = (...args) => globalThis.fetch(...args)
  ) {
    this.media = new EditorialMediaClient(baseUrl, session, fetchImplementation);
  }

  async list(): Promise<DraftSnapshot[]> {
    const value = await this.send('GET');
    if (!Array.isArray(value)) throw new DraftTransportError('invalid-response');
    const snapshots = value.map((entry) => this.snapshot(entry));
    if (new Set(snapshots.map((entry) => entry.id)).size !== snapshots.length)
      throw new DraftTransportError('invalid-response');
    return snapshots;
  }

  async get(id: string): Promise<DraftSnapshot> {
    this.input(uuid(id));
    return this.snapshot(await this.send('GET', id), id);
  }

  async create(
    view: TopicView,
    ownerOrganization?: string,
    publish = false
  ): Promise<DraftSnapshot> {
    const content: Record<string, unknown> = {
      ...normalizeTopicView(view),
      schemaVersion: 1,
      published: false,
      isPublic: false,
    };
    delete content['id'];
    return this.snapshot(
      await this.send('POST', undefined, {
        version: 2,
        content,
        ownerOrganization,
        published: publish,
        isPublic: !!view.isPublic,
      }),
      undefined,
      true,
      publish
    );
  }

  async update(snapshot: DraftSnapshot, view: TopicView): Promise<DraftSnapshot> {
    this.input(uuid(snapshot.id) && uuid(snapshot.revision) && snapshot.id === view.id, true);
    const content = normalizeTopicView({
      ...view,
      schemaVersion: 1,
      published: false,
      isPublic: false,
    });
    const result = this.snapshot(
      await this.send('PUT', snapshot.id, {
        version: 2,
        content,
        expectedRevision: snapshot.revision,
        isPublic: !!view.isPublic,
      }),
      snapshot.id,
      true,
      undefined
    );
    if (result.revision === snapshot.revision)
      throw new DraftTransportError('invalid-response', 'unknown');
    return result;
  }

  async publication(
    snapshot: DraftSnapshot,
    published: boolean,
    isPublic = false,
    view: TopicView = snapshot.content
  ): Promise<DraftSnapshot> {
    this.input(uuid(snapshot.id) && uuid(snapshot.revision), true);
    const result = this.snapshot(
      await this.send('POST', snapshot.id + '/publication', {
        version: 2,
        expectedRevision: snapshot.revision,
        published,
        isPublic: published && isPublic,
        ...(published
          ? { content: normalizeTopicView({ ...view, published: false, isPublic: false }) }
          : {}),
      }),
      snapshot.id,
      true
    );
    if (
      result.revision === snapshot.revision ||
      !!result.publication.snapshot !== published ||
      (published && result.publication.snapshot?.content.isPublic !== isPublic)
    )
      throw new DraftTransportError('invalid-response', 'unknown');
    return result;
  }

  async remove(snapshot: DraftSnapshot): Promise<void> {
    this.input(uuid(snapshot.id) && uuid(snapshot.revision), true);
    const value = await this.send('DELETE', snapshot.id, { expectedRevision: snapshot.revision });
    if (
      !record(value) ||
      Object.keys(value).sort().join(',') !== 'deleted,id' ||
      value['id'] !== snapshot.id ||
      value['deleted'] !== true
    )
      throw new DraftTransportError('invalid-response', 'unknown');
  }

  private input(condition: boolean, write = false): void {
    if (!condition) throw new DraftTransportError('input', write ? 'not-sent' : 'not-applicable');
  }

  private snapshot(
    value: unknown,
    id?: string,
    write = false,
    expectedPublication?: boolean
  ): DraftSnapshot {
    try {
      if (
        !record(value) ||
        Object.keys(value).sort().join(',') !==
          'content,id,ownerId,permissions,publication,revision' ||
        !uuid(value['id']) ||
        !uuid(value['revision']) ||
        (id !== undefined && value['id'] !== id) ||
        typeof value['ownerId'] !== 'string' ||
        !value['ownerId'].trim() ||
        !Array.isArray(value['permissions']) ||
        !value['permissions'].every(
          (p: unknown) =>
            record(p) &&
            Object.keys(p).sort().join(',') === 'level,orgId' &&
            typeof p['orgId'] === 'string' &&
            ['viewer', 'editor', 'creator'].includes(p['level'] as string)
        ) ||
        !record(value['content']) ||
        value['content']['id'] !== value['id'] ||
        value['content']['schemaVersion'] !== 1 ||
        value['content']['published'] !== false ||
        value['content']['isPublic'] !== false ||
        !record(value['publication']) ||
        Object.keys(value['publication']).sort().join(',') !== 'desiredPublic,snapshot,version' ||
        value['publication']['version'] !== 2 ||
        typeof value['publication']['desiredPublic'] !== 'boolean'
      )
        throw Error();
      const publication = value['publication'];
      const snapshot = publication['snapshot'];
      if (
        snapshot !== null &&
        (!record(snapshot) ||
          Object.keys(snapshot).sort().join(',') !== 'content,revision' ||
          !uuid(snapshot['revision']) ||
          !record(snapshot['content']) ||
          snapshot['content']['id'] !== value['id'] ||
          snapshot['content']['schemaVersion'] !== 1 ||
          snapshot['content']['published'] !== true ||
          typeof snapshot['content']['isPublic'] !== 'boolean')
      )
        throw Error();
      if (expectedPublication !== undefined && !!snapshot !== expectedPublication) throw Error();
      return {
        ...value,
        content: normalizeTopicView(value['content']),
        publication: {
          version: 2,
          desiredPublic: publication['desiredPublic'],
          snapshot:
            snapshot === null
              ? null
              : {
                  revision: snapshot['revision'],
                  content: normalizeTopicView(snapshot['content']),
                },
        },
      } as unknown as DraftSnapshot;
    } catch {
      throw new DraftTransportError('invalid-response', write ? 'unknown' : 'not-applicable');
    }
  }

  private async send(method: string, id?: string, body?: unknown): Promise<unknown> {
    // Writes retain their outcome contract and are never automatically retried.
    if (method !== 'GET') return this.sendRequest(method, id, body);
    try {
      return await withRequestTimeout(
        (signal) => this.sendRequest(method, id, body, signal),
        'Zentrale Entwürfe'
      );
    } catch (error) {
      if (error instanceof RequestTimeoutError) throw new DraftTransportError('timeout');
      throw error;
    }
  }

  private async sendRequest(
    method: string,
    id?: string,
    body?: unknown,
    signal?: AbortSignal
  ): Promise<unknown> {
    const write = method !== 'GET';
    let serialized: string | undefined;
    try {
      const url = new URL(this.baseUrl as string);
      this.input(
        typeof this.baseUrl === 'string' &&
          url.href === this.baseUrl &&
          !this.baseUrl.includes('?') &&
          !this.baseUrl.includes('#') &&
          ['http:', 'https:'].includes(url.protocol) &&
          !url.username &&
          !url.password &&
          !url.search &&
          !url.hash &&
          url.pathname === '/api/topic-views',
        write
      );
      if (body !== undefined) serialized = JSON.stringify(body);
    } catch {
      throw new DraftTransportError('input', write ? 'not-sent' : 'not-applicable');
    }
    let token: string | null;
    try {
      await this.session.requireEditorSession();
      token = await this.session.token();
      if (!token || !/^[A-Za-z0-9\-._~+/]+=*$/.test(token)) throw Error();
    } catch {
      throw new DraftTransportError('token', write ? 'not-sent' : 'not-applicable');
    }
    let response: Response;
    try {
      signal?.throwIfAborted();
      response = await this.fetchImplementation(
        `${this.baseUrl}${id === undefined ? '' : `/${id}`}`,
        {
          method,
          headers: {
            Authorization: `Bearer ${token}`,
            ...(write ? { 'Content-Type': 'application/json' } : {}),
          },
          ...(write ? { body: serialized } : {}),
          redirect: 'error',
          credentials: 'omit',
          cache: 'no-store',
          referrerPolicy: 'no-referrer',
          ...(signal ? { signal } : {}),
        }
      );
    } catch {
      throw new DraftTransportError('network', write ? 'unknown' : 'not-applicable');
    }
    const uncertain = write ? 'unknown' : 'not-applicable';
    let value: unknown;
    try {
      if (!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') || ''))
        throw Error();
      value = await response.json();
    } catch {
      throw new DraftTransportError('invalid-response', uncertain, response.status);
    }
    if (response.status !== (method === 'POST' && !id ? 201 : 200)) {
      if (
        response.status === 400 &&
        record(value) &&
        record(value['error']) &&
        value['error']['code'] === 'PUBLICATION_INVALID' &&
        Array.isArray(value['error']['fields']) &&
        value['error']['fields'].every((field: unknown) => typeof field === 'string')
      )
        throw new DraftTransportError(
          'publication-invalid',
          'rejected',
          400,
          value['error']['fields'] as string[]
        );
      if (
        response.status === 400 &&
        record(value) &&
        (value['code'] === 'OWNER_ORGANIZATION_REQUIRED' ||
          (record(value['error']) && value['error']['code'] === 'OWNER_ORGANIZATION_REQUIRED'))
      )
        throw new DraftTransportError(
          'owner-organization',
          write ? 'rejected' : 'not-applicable',
          response.status
        );
      if (
        response.status < 400 ||
        response.status > 599 ||
        !record(value) ||
        Object.keys(value).length !== 1 ||
        !record(value['error']) ||
        Object.keys(value['error']).length !== 1 ||
        typeof value['error']['code'] !== 'string' ||
        !/^[A-Z][A-Z_]{0,63}$/.test(value['error']['code'])
      )
        throw new DraftTransportError('invalid-response', uncertain, response.status);
      const status = response.status;
      const kind =
        status === 409
          ? 'conflict'
          : status === 401
            ? 'auth'
            : status === 403
              ? 'forbidden'
              : status === 404
                ? 'not-found'
                : status >= 500
                  ? 'unavailable'
                  : 'request';
      throw new DraftTransportError(
        kind,
        write ? (status >= 500 ? 'unknown' : 'rejected') : 'not-applicable',
        status
      );
    }
    return value;
  }
}
