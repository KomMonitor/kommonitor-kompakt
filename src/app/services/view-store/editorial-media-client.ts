import { InjectionToken } from '@angular/core';
import type { CentralMediaReference } from 'app/models/topic-view.models';
import { RequestTimeoutError, withRequestTimeout } from '../http/request-timeout';

export const MAX_MEDIA_BYTES = 5 * 1024 * 1024;
export const MEDIA_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export interface MediaMetadata {
  id: string;
  viewId: string;
  contentType: string;
  size: number;
  createdAt: string;
}

export class MediaTransportError extends Error {
  constructor(
    readonly status: number | null,
    readonly uncertain = false,
    readonly code = ''
  ) {
    super(
      code === 'TIMEOUT'
        ? 'Das Zeitlimit für den Bildabruf wurde überschritten. Bitte versuchen Sie es erneut.'
        : uncertain
          ? (status === 503 ? 'Die zentrale Bildablage ist derzeit nicht verfügbar. ' : '') +
            'Der Ausgang des Bilduploads ist ungewiss. Die Datei kann bereits gespeichert sein. Nicht erneut hochladen. Laden Sie den Serverstand bewusst neu und prüfen Sie den Vorgang.'
          : status === 401
            ? 'Ihre Sitzung erlaubt den Bildzugriff nicht. Bitte erneut anmelden.'
            : status === 404
              ? 'Bild oder Ansicht fehlt oder Sie haben keine Berechtigung.'
              : status === 409 && code === 'MEDIA_LIMIT'
                ? 'Die maximale Anzahl an Bildern für diese Ansicht ist erreicht.'
                : status === 413
                  ? 'Das Bild ist zu groß. Erlaubt sind höchstens 5 MiB; die Servergrenze bleibt maßgeblich.'
                  : status === 415
                    ? 'Bitte ein gültiges PNG-, JPEG- oder WebP-Bild auswählen.'
                    : status === 503
                      ? 'Die zentrale Bildablage ist derzeit nicht verfügbar. Bitte später erneut versuchen.'
                      : 'Das zentrale Bild konnte nicht verarbeitet werden. Bitte Sitzung und Konfiguration prüfen.'
    );
  }
}

export function validateMediaFile(file: Blob): void {
  if (!MEDIA_TYPES.includes(file.type as (typeof MEDIA_TYPES)[number]))
    throw new MediaTransportError(415);
  if (file.size > MAX_MEDIA_BYTES) throw new MediaTransportError(413);
}

const uuid = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

/** No retries, cookies, URL tokens or ambient identity. Owned by the editorial store. */
export class EditorialMediaClient {
  constructor(
    private readonly baseUrl: unknown,
    private readonly session: {
      token(): Promise<string | null>;
      requireEditorSession(): Promise<void>;
    },
    private readonly send: typeof fetch = (...args) => globalThis.fetch(...args)
  ) {}

  async upload(viewId: string, file: File): Promise<MediaMetadata> {
    validateMediaFile(file);
    const response = await this.request(viewId, undefined, file);
    try {
      if (!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') || ''))
        throw Error();
      const value: MediaMetadata = await response.json();
      if (
        !value ||
        !uuid(value.id) ||
        value.viewId !== viewId ||
        value.contentType !== file.type ||
        value.size !== file.size ||
        typeof value.createdAt !== 'string' ||
        !Number.isFinite(Date.parse(value.createdAt))
      )
        throw Error();
      return value;
    } catch {
      throw new MediaTransportError(response.status, true);
    }
  }

  async load(viewId: string, reference: CentralMediaReference): Promise<Blob> {
    try {
      return await withRequestTimeout(async (signal) => {
        const response = await this.request(viewId, reference.mediaId, undefined, signal);
        return this.readBlob(response, reference);
      }, 'Bildabruf');
    } catch (error) {
      if (error instanceof RequestTimeoutError)
        throw new MediaTransportError(null, false, 'TIMEOUT');
      throw error;
    }
  }

  private async readBlob(response: Response, reference: CentralMediaReference): Promise<Blob> {
    try {
      if (
        !MEDIA_TYPES.includes(reference.contentType as (typeof MEDIA_TYPES)[number]) ||
        response.headers.get('content-type') !== reference.contentType
      )
        throw Error();
      const blob = await response.blob();
      if (blob.type !== reference.contentType || blob.size > MAX_MEDIA_BYTES) throw Error();
      return blob;
    } catch {
      throw new MediaTransportError(response.status);
    }
  }

  private async request(
    viewId: string,
    mediaId?: string,
    file?: File,
    signal?: AbortSignal
  ): Promise<Response> {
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
        url.pathname !== '/api/topic-views' ||
        !uuid(viewId) ||
        (mediaId !== undefined && !uuid(mediaId))
      )
        throw Error();
    } catch {
      throw new MediaTransportError(null);
    }
    let token: string | null;
    try {
      await this.session.requireEditorSession();
      token = await this.session.token();
      if (!token || !/^[A-Za-z0-9\-._~+/]+=*$/.test(token)) throw Error();
    } catch {
      throw new MediaTransportError(401);
    }
    let response: Response;
    try {
      signal?.throwIfAborted();
      response = await this.send(`${this.baseUrl}/${viewId}/media${mediaId ? `/${mediaId}` : ''}`, {
        method: file ? 'POST' : 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          ...(file ? { 'Content-Type': file.type } : {}),
        },
        ...(file ? { body: file } : {}),
        redirect: 'error',
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        ...(signal ? { signal } : {}),
      });
    } catch {
      throw new MediaTransportError(null, !!file);
    }
    if (response.status !== (file ? 201 : 200)) {
      let code = '';
      try {
        const value: unknown = await response.json();
        if (value && typeof value === 'object' && 'code' in value && typeof value.code === 'string')
          code = value.code;
      } catch {
        /* Never expose server text or browser errors. */
      }
      throw new MediaTransportError(
        response.status,
        !!file && (response.status >= 500 || response.status < 400),
        code
      );
    }
    return response;
  }
}

/** Provided only below the editorial component; the public local viewer has no client. */
export const CENTRAL_MEDIA_CLIENT = new InjectionToken<Pick<EditorialMediaClient, 'load'> | null>(
  'Zentrale Bildablage'
);
