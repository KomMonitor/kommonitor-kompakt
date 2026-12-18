import { InjectionToken } from '@angular/core';
import { normalizeTopicView } from 'app/models/topic-view.contract';
import type { CentralMediaReference, TopicView } from 'app/models/topic-view.models';
import { MAX_MEDIA_BYTES, MEDIA_TYPES } from './editorial-media-client';
import { RequestTimeoutError, withRequestTimeout } from '../http/request-timeout';

export const VIEW_EXPORT_AUTHORIZATION = new InjectionToken<() => Promise<void>>(
  'Aktuellen Leserstand prüfen'
);

export interface ReaderSession {
  token(): Promise<string | null>;
  accessEpoch?(): number;
}

export class PublishedReadError extends Error {
  constructor(
    readonly status: number | null = null,
    configuration = false,
    readonly timedOut = false
  ) {
    super(
      timedOut
        ? 'Das Zeitlimit für die Themenansichten wurde überschritten. Bitte versuchen Sie es erneut.'
        : configuration
          ? 'Die Adresse der zentralen Themenablage fehlt oder ist ungültig. Prüfen Sie die Installationskonfiguration.'
          : status === 404
            ? 'Diese Themenansicht ist nicht verfügbar.'
            : status === 401 || status === 403
              ? 'Ihre Sitzung erlaubt diesen Zugriff nicht. Bitte melden Sie sich erneut an.'
              : 'Die Themenansichten sind derzeit nicht verfügbar. Bitte versuchen Sie es erneut.'
    );
  }
}

const uuid = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

/** Read-only central port. Only concurrent list reads share their transport. */
export class PublishedViewStore {
  private readonly listsInFlight = new Map<string, Promise<unknown>>();
  constructor(
    private readonly baseUrl: unknown,
    private readonly session: ReaderSession,
    private readonly send: typeof fetch = (...args) => globalThis.fetch(...args)
  ) {}

  async all(): Promise<TopicView[]> {
    const value = await this.json('', true);
    if (!Array.isArray(value)) throw new PublishedReadError();
    const views = value.map((entry) => this.content(entry));
    if (new Set(views.map((view) => view.id)).size !== views.length) throw new PublishedReadError();
    return views;
  }

  async get(id: string): Promise<TopicView | null> {
    if (!uuid(id)) return null;
    try {
      return this.content(await this.json('/' + id), id);
    } catch (error) {
      if (error instanceof PublishedReadError && error.status === 404) return null;
      throw error;
    }
  }

  async load(viewId: string, reference: CentralMediaReference): Promise<Blob> {
    if (!uuid(viewId) || !uuid(reference.mediaId)) throw new PublishedReadError();
    return this.request(`/${viewId}/media/${reference.mediaId}`, async (response) => {
      if (
        !MEDIA_TYPES.includes(reference.contentType as (typeof MEDIA_TYPES)[number]) ||
        response.headers.get('content-type') !== reference.contentType
      )
        throw new PublishedReadError();
      const epoch = this.session.accessEpoch?.();
      const blob = await response.blob();
      if (epoch !== this.session.accessEpoch?.()) throw new PublishedReadError(401);
      if (blob.type !== reference.contentType || blob.size > MAX_MEDIA_BYTES)
        throw new PublishedReadError();
      return blob;
    });
  }

  // Public access cannot be promoted to any mutation, including local writes.
  async save(): Promise<void> {
    throw new PublishedReadError(403);
  }
  async remove(): Promise<void> {
    throw new PublishedReadError(403);
  }
  async reset(): Promise<void> {
    throw new PublishedReadError(403);
  }

  private content(value: unknown, id?: string): TopicView {
    try {
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error();
      const envelope = value as Record<string, unknown>;
      if (
        Object.keys(envelope).sort().join(',') !== 'content,id,revision' ||
        !uuid(envelope['id']) ||
        !uuid(envelope['revision']) ||
        (id && envelope['id'] !== id)
      )
        throw Error();
      const view = normalizeTopicView(envelope['content']);
      if (view.id !== envelope['id'] || view.schemaVersion !== 1 || view.published !== true)
        throw Error();
      return view;
    } catch {
      throw new PublishedReadError();
    }
  }

  private async json(path: string, shareList = false): Promise<unknown> {
    return this.request(
      path,
      async (response) => {
        try {
          if (!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') || ''))
            throw Error();
          const epoch = this.session.accessEpoch?.();
          const value: unknown = await response.json();
          if (epoch !== this.session.accessEpoch?.()) throw new PublishedReadError(401);
          return value;
        } catch (error) {
          if (error instanceof PublishedReadError) throw error;
          throw new PublishedReadError();
        }
      },
      shareList
    );
  }

  private async request<T>(
    path: string,
    consume: (response: Response) => Promise<T>,
    shareList = false
  ): Promise<T> {
    try {
      const url = new URL(this.baseUrl as string);
      if (
        typeof this.baseUrl !== 'string' ||
        url.href !== this.baseUrl ||
        !['http:', 'https:'].includes(url.protocol) ||
        url.username ||
        url.password ||
        this.baseUrl.includes('?') ||
        this.baseUrl.includes('#') ||
        url.pathname !== '/api/topic-views'
      )
        throw Error();
    } catch {
      throw new PublishedReadError(null, true);
    }
    try {
      return await withRequestTimeout(async (signal) => {
        const token = await this.session.token();
        signal.throwIfAborted();
        if (token !== null && !/^[A-Za-z0-9\-._~+/]+=*$/.test(token))
          throw new PublishedReadError(401);
        const epoch = this.session.accessEpoch?.();
        const key = JSON.stringify([token, epoch]);
        if (shareList) {
          const pending = this.listsInFlight.get(key);
          if (pending) return pending as Promise<T>;
        }
        const read = async () => {
          const response = await this.send(`${this.baseUrl}/published${path}`, {
            method: 'GET',
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            cache: 'no-store',
            credentials: 'omit',
            redirect: 'error',
            referrerPolicy: 'no-referrer',
            signal,
          });
          if (epoch !== this.session.accessEpoch?.()) throw new PublishedReadError(401);
          if (response.status !== 200) throw new PublishedReadError(response.status);
          return consume(response);
        };
        if (!shareList) return read();
        const clear = () => {
          if (this.listsInFlight.get(key) === pending) this.listsInFlight.delete(key);
        };
        const pending = read().finally(() => {
          clear();
          signal.removeEventListener('abort', clear);
        });
        this.listsInFlight.set(key, pending);
        signal.addEventListener('abort', clear, { once: true });
        return pending;
      }, 'Themenansichten');
    } catch (error) {
      if (error instanceof RequestTimeoutError) throw new PublishedReadError(null, false, true);
      if (error instanceof PublishedReadError) throw error;
      throw new PublishedReadError();
    }
  }
}
