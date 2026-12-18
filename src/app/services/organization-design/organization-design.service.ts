import { Injectable, inject } from '@angular/core';
import { Auth, SessionRequiredError } from '../auth/auth.service';
import { EnvConfig } from '../env-config/env-config.service';
import { withRequestTimeout } from '../http/request-timeout';
import {
  designSnapshot,
  organizationDesign,
  type DesignSnapshot,
  type OrganizationDesign,
} from './organization-design';

export class OrganizationDesignError extends Error {
  constructor(
    readonly status: number | null,
    readonly uncertain = false
  ) {
    super(
      status === 409
        ? 'Das Design wurde inzwischen geändert. Die aktuelle Serverversion wird geladen.'
        : status === 401 || status === 403
          ? 'Für diese Organisation benötigen Sie Organisationsadministrationsrechte. Melden Sie sich mit einem berechtigten Zugang an.'
          : status === 404 || status === 501
            ? 'Die Serverfunktion für Organisationsdesign ist nicht verfügbar. Die Installation muss diese Funktion bereitstellen.'
            : uncertain
              ? 'Die Speicherbestätigung fehlt. Laden Sie den Serverstand neu, bevor Sie erneut ändern.'
              : 'Das Organisationsdesign konnte nicht geladen werden. Prüfen Sie die Verbindung und laden Sie erneut.'
    );
  }
}
export interface ManagedDesignOrganizations {
  organizations: string[];
  globalAdmin: boolean;
}
@Injectable({ providedIn: 'root' })
export class OrganizationDesignService {
  private readonly env = inject(EnvConfig);
  private readonly auth = inject(Auth);
  async organizations(): Promise<ManagedDesignOrganizations> {
    const value = await this.request('/organization-designs', true);
    if (!value || typeof value !== 'object') throw new OrganizationDesignError(null);
    const record = value as Record<string, unknown>;
    if (
      !Array.isArray(record['organizations']) ||
      !record['organizations'].every((item) => typeof item === 'string' && !!item.trim()) ||
      typeof record['globalAdmin'] !== 'boolean'
    )
      throw new OrganizationDesignError(null);
    return {
      organizations: [...new Set(record['organizations'] as string[])],
      globalAdmin: record['globalAdmin'],
    };
  }
  async get(organization: string): Promise<DesignSnapshot> {
    return designSnapshot(
      await this.request('/organization-designs/' + encodeURIComponent(organization), true)
    );
  }
  async save(
    organization: string,
    expectedRevision: string | null,
    design: OrganizationDesign
  ): Promise<DesignSnapshot> {
    const validated = organizationDesign(design);
    try {
      return designSnapshot(
        await this.request(
          '/organization-designs/' + encodeURIComponent(organization),
          true,
          'PUT',
          { expectedRevision, design: validated }
        )
      );
    } catch (error) {
      if (error instanceof OrganizationDesignError) throw error;
      throw new OrganizationDesignError(null, true);
    }
  }
  async reset(organization: string, expectedRevision: string | null): Promise<DesignSnapshot> {
    try {
      return designSnapshot(
        await this.request(
          '/organization-designs/' + encodeURIComponent(organization),
          true,
          'DELETE',
          { expectedRevision }
        )
      );
    } catch (error) {
      if (error instanceof OrganizationDesignError) throw error;
      throw new OrganizationDesignError(null, true);
    }
  }
  async forView(id: string, draft: boolean): Promise<DesignSnapshot> {
    return designSnapshot(
      await this.request(
        '/topic-views/' + (draft ? '' : 'published/') + encodeURIComponent(id) + '/design',
        draft
      )
    );
  }
  private async request(
    path: string,
    authenticated: boolean,
    method = 'GET',
    body?: unknown
  ): Promise<unknown> {
    let url: URL;
    try {
      url = new URL(this.env.topicViewsApiUrl as string);
      if (
        url.pathname !== '/api/topic-views' ||
        !['http:', 'https:'].includes(url.protocol) ||
        url.username ||
        url.password ||
        url.search ||
        url.hash
      )
        throw Error();
      url.pathname = '/api' + path;
    } catch {
      throw new OrganizationDesignError(501);
    }
    let sent = false;
    try {
      return await withRequestTimeout(async (signal) => {
        const token = await this.auth.readerToken();
        if (authenticated && !token) throw new OrganizationDesignError(401);
        if (token && !/^[A-Za-z0-9\-._~+/]+=*$/.test(token)) throw new OrganizationDesignError(401);
        const epoch = this.auth.accessEpoch();
        signal.throwIfAborted();
        sent = true;
        const response = await fetch(url, {
          method,
          headers: {
            ...(token ? { Authorization: 'Bearer ' + token } : {}),
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
          cache: 'no-store',
          credentials: 'omit',
          redirect: 'error',
          referrerPolicy: 'no-referrer',
          signal,
        });
        if (epoch !== this.auth.accessEpoch()) throw new OrganizationDesignError(401);
        if (!response.ok) throw new OrganizationDesignError(response.status);
        if (!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') || ''))
          throw Error();
        const value: unknown = await response.json();
        if (epoch !== this.auth.accessEpoch()) throw new OrganizationDesignError(401);
        return value;
      }, 'Organisationsdesign');
    } catch (error) {
      if (error instanceof OrganizationDesignError) throw error;
      if (error instanceof SessionRequiredError) throw new OrganizationDesignError(401);
      throw new OrganizationDesignError(null, sent && method !== 'GET');
    }
  }
}
