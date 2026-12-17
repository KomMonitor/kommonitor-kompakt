/**
 * Access to the KomMonitor Data Management API.
 *
 * Four quirks of that API are handled here once and for all, so they do not
 * surface anywhere else:
 *
 *  1. The base path is /management/, not the root.
 *  2. The Accept header must read "application/json, text/plain, *\/*".
 *     With "application/json" alone, fetching indicator values answers
 *     HTTP 406; with no header at all, other endpoints answer HTTP 500 with
 *     an empty body. The cause is "application/octed-stream" in the API
 *     description, a typo for "octet".
 *  3. Area properties are called ID and NAME, upper case.
 *  4. Some POST calls answer HTTP 200 with an empty body.
 *
 * Many reads exist under both /management/ (requiring a login) and
 * /management/public/. Some reads, such as topics, only exist publicly.
 * Without a token, or for an explicitly public read, the client takes the
 * public route without sending an access token.
 */

import { withRequestTimeout } from '../http/request-timeout';

export interface ClientSettings {
  /** Base address of the installation, e.g. "http://localhost:8085". */
  baseUrl: string;
  /** Supplies a valid access token, or null for anonymous access. */
  token?: () => Promise<string | null> | string | null;
  /** Export authorization must reach the server instead of a browser cache. */
  cache?: RequestCache;
  /** Separates requests across login and access-right changes. */
  accessEpoch?: () => number;
}

/** An API error, carrying enough context to trace it. */
export class ApiError extends Error {
  readonly status: number;
  readonly path: string;

  constructor(status: number, path: string, message: string) {
    super(`${message} (HTTP ${status}, ${path})`);
    this.name = 'ApiError';
    this.status = status;
    this.path = path;
  }
}

const ACCEPT = 'application/json, text/plain, */*';
// Metadata consists only of JSON values. Keep callers from mutating shared entries.
const copyMetadata = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export class KomMonitorClient {
  private readonly base: string;
  private readonly settings: ClientSettings;
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private readonly metadata = new Map<string, { value: unknown; expires: number }>();
  private epoch: number | undefined;
  private catalogGeneration = 0;

  constructor(settings: ClientSettings) {
    this.settings = settings;
    // Strip any trailing slash so paths stay unambiguous.
    this.base = settings.baseUrl.replace(/\/+$/, '') + '/management';
  }

  invalidateCatalogs(): void {
    this.metadata.clear();
    this.inFlight.clear();
    this.catalogGeneration++;
    this.epoch = this.settings.accessEpoch?.();
  }

  /** Public routes never send a token. Metadata hits still check the current reader. */
  async fetch<T, Raw = T>(
    path: string,
    options: { public?: boolean; metadata?: boolean } = {},
    map: (raw: Raw) => T = (raw) => raw as unknown as T
  ): Promise<T> {
    if (this.epoch !== this.settings.accessEpoch?.()) this.invalidateCatalogs();
    const headers: Record<string, string> = { Accept: ACCEPT };
    const reader = options.public ? null : await this.settings.token?.();
    if (this.epoch !== this.settings.accessEpoch?.()) this.invalidateCatalogs();
    const epoch = this.settings.accessEpoch?.();
    const generation = this.catalogGeneration;
    const t = options.public ? null : reader;
    if (t) headers['Authorization'] = `Bearer ${t}`;

    // Without a token go through the public endpoints, otherwise HTTP 401.
    const url = `${this.base}${t ? '' : '/public'}${path}`;
    // Authenticated callers obtain their own valid token before joining a request.
    // Only pending reads are shared; export authorization always reaches the server.
    const read = async () => {
      const value = map(await this.read<Raw>(url, headers));
      if (epoch !== this.settings.accessEpoch?.())
        throw new ApiError(401, path, 'Der Zugriff wurde geändert');
      return value;
    };
    if (this.settings.cache === 'no-store') return read();
    for (const [entryKey, entry] of this.metadata) {
      if (entry.expires <= Date.now()) this.metadata.delete(entryKey);
    }
    const key = JSON.stringify([url, reader ?? null, epoch]);
    const cached = options.metadata ? this.metadata.get(key) : undefined;
    if (cached && cached.expires > Date.now()) {
      if (options.public) {
        await this.settings.token?.();
        if (
          epoch !== this.settings.accessEpoch?.() ||
          generation !== this.catalogGeneration ||
          cached.expires <= Date.now()
        )
          return this.fetch(path, options, map);
      }
      return copyMetadata(cached.value) as T;
    }
    if (cached) this.metadata.delete(key);
    const pending = this.inFlight.get(key);
    if (pending) return (options.metadata ? copyMetadata(await pending) : await pending) as T;
    const request = read()
      .then((value) => {
        if (
          options.metadata &&
          generation === this.catalogGeneration &&
          epoch === this.settings.accessEpoch?.()
        )
          this.metadata.set(key, { value: copyMetadata(value), expires: Date.now() + 60_000 });
        return value;
      })
      .finally(() => {
        if (this.inFlight.get(key) === request) this.inFlight.delete(key);
      });
    this.inFlight.set(key, request);
    return request;
  }

  private async read<T>(url: string, headers: Record<string, string>): Promise<T> {
    return withRequestTimeout(async (signal) => {
      const response = await fetch(url, {
        headers,
        signal,
        ...(this.settings.cache ? { cache: this.settings.cache } : {}),
      });

      if (!response.ok) {
        let text = response.statusText;
        try {
          const body = await response.text();
          if (body) text = body.slice(0, 300);
        } catch {
          // Body not readable, the status text will do
        }
        throw new ApiError(response.status, url.slice(this.base.length), text);
      }

      const raw = await response.text();
      if (!raw) return [] as unknown as T; // empty body, see quirk 4
      return JSON.parse(raw) as T;
    }, 'Datenabruf');
  }
}
