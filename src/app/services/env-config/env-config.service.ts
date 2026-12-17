import { installationDesign, applyInstallationDesign } from './installation-design';
import { Injectable } from '@angular/core';
import { withRequestTimeout } from '../http/request-timeout';

/**
 * Runtime configuration of one installation.
 *
 * Everything that differs between the cities running this application. It is
 * read at runtime, never baked into the bundle, so one built artefact serves
 * every installation — the same approach the Web Client takes with its
 * `window.__env`.
 */
export interface AppConfig {
  design?: unknown;
  /** Data Management API, e.g. "http://localhost:8085". */
  dataManagementUrl: string;
  /**
   * Keycloak, e.g. "http://keycloak:8080".
   *
   * Must be reachable under the same name the containers use among
   * themselves, otherwise the issuer in the token does not match and Data
   * Management answers HTTP 401. In the reference environment the entry
   * "127.0.0.1 keycloak" in /etc/hosts takes care of that.
   */
  keycloakUrl: string;
  keycloakRealm: string;
  keycloakClientId: string;
  /** Client Config service, supplying installation defaults. May be empty. */
  clientConfigUrl: string;
  /** Who the data belongs to, shown as the source under every view. */
  dataSource: string;
  /** Intended address. Reachability and deployment are unverified. */
  intendedProductUrl?: string;
  /** Explicit central topic endpoint. No fallback, missing or invalid values fail closed. */
  topicViewsApiUrl?: string;
}

/**
 * What applies when no configuration can be loaded.
 *
 * These are the addresses of the local reference environment. A deployed
 * installation always overrides them through config/app-config.json. Central
 * topic storage deliberately has no fallback and requires an explicit address.
 */
const FALLBACK: AppConfig = {
  dataManagementUrl: 'http://localhost:8085',
  keycloakUrl: 'http://keycloak:8080',
  keycloakRealm: 'kommonitor',
  keycloakClientId: 'kommonitor-web-client',
  clientConfigUrl: 'http://localhost:8088',
  dataSource: 'Referenzumgebung',
};

/**
 * Holds the runtime configuration and hands it out typed.
 *
 * Nothing reads the raw configuration object directly; everything goes
 * through the getters here, so a change to the file format touches one
 * place only.
 */
@Injectable({ providedIn: 'root' })
export class EnvConfig {
  private config: AppConfig = FALLBACK;
  private designConfig = installationDesign(undefined);
  get design() {
    return this.designConfig;
  }

  /**
   * Loads config/app-config.json before the application renders.
   *
   * Deliberately forgiving: a missing or broken file leaves the fallback in
   * place and logs a warning rather than stopping the application. Central
   * topic storage remains closed without its explicitly configured address.
   */
  async load(): Promise<void> {
    try {
      const config = await withRequestTimeout(async (signal) => {
        const response = await fetch(new URL('config/app-config.json', document.baseURI), {
          cache: 'no-cache',
          signal,
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return (await response.json()) as Partial<AppConfig>;
      }, 'Installationskonfiguration');
      this.config = { ...FALLBACK, ...config };
      this.designConfig = installationDesign(this.config.design);
      applyInstallationDesign(this.designConfig, document.documentElement);
      for (const warning of this.designConfig.warnings) console.warn(warning);
    } catch (e) {
      console.warn('app-config.json konnte nicht geladen werden, Vorgaben gelten:', e);
    }
  }

  get dataManagementUrl(): string {
    return this.config.dataManagementUrl;
  }

  get keycloakUrl(): string {
    return this.config.keycloakUrl;
  }

  get keycloakRealm(): string {
    return this.config.keycloakRealm;
  }

  get keycloakClientId(): string {
    return this.config.keycloakClientId;
  }

  get clientConfigUrl(): string {
    return this.config.clientConfigUrl;
  }

  get dataSource(): string {
    return this.config.dataSource;
  }

  get topicViewsApiUrl(): string | undefined {
    return this.config.topicViewsApiUrl;
  }

  get intendedProductUrl(): string {
    return this.config.intendedProductUrl || 'Nicht konfiguriert';
  }
}
