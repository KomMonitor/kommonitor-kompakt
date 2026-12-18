import { Injectable, signal } from '@angular/core';
import Keycloak from 'keycloak-js';
import { inject } from '@angular/core';
import { EnvConfig } from 'app/services/env-config/env-config.service';
import { withRequestTimeout } from '../http/request-timeout';

/**
 * Authentication against Keycloak.
 *
 * The application supports two session states.
 *
 *  - **Signed out**, occasional users see the published topic views. The
 *    data layer then uses the public endpoints of the Data Management API.
 *    That is the low-threshold route: no account, no password, two clicks
 *    to an answer.
 *  - **Signed in**, protected content is added, and whoever holds the right
 *    role may edit topic views.
 *
 * The password is typed into Keycloak's own interface, never into ours.
 * This application only ever sees the token.
 */

const ADMIN_ROLE = 'kommonitor-creator';
const RESOURCE_ROLES = ['client-resources-creator', 'unit-resources-creator'];
// Includes silent SSO, whose postMessage wait has no timeout in keycloak-js.
const INIT_TIMEOUT_MS = 10000;

/** Realm resource roles separate the organisation from the right at the last dot. */
function managedOrganizations(roles: readonly string[]): string[] {
  return [
    ...new Set(
      roles.flatMap((role) => {
        const dot = role.lastIndexOf('.');
        return dot > 0 && role.slice(0, dot).trim() && RESOURCE_ROLES.includes(role.slice(dot + 1))
          ? [role.slice(0, dot)]
          : [];
      })
    ),
  ];
}

/**
 * May someone holding these roles edit topic views?
 *
 * Pulled out as a pure function so the decision can be tested without a
 * browser and without a Keycloak session.
 */
export function mayEdit(roles: readonly string[]): boolean {
  return roles.includes(ADMIN_ROLE) || managedOrganizations(roles).length > 0;
}

export class SessionRequiredError extends Error {
  constructor() {
    super(
      'Ihre Sitzung erlaubt diese Änderung nicht. Melden Sie sich erneut mit einem berechtigten Zugang an. Ihre Eingaben bleiben erhalten.'
    );
  }
}

@Injectable({ providedIn: 'root' })
export class Auth {
  private readonly env = inject(EnvConfig);
  private keycloak: Keycloak | null = null;
  private ready = false;
  private blocked = true;
  private revision = 0;
  private startGeneration = 0;

  readonly accessEpoch = signal(0);
  private accessSignature = '';
  private readingBlocked = false;

  private accessChanged(signature: string): void {
    if (signature === this.accessSignature) return;
    this.accessSignature = signature;
    this.accessEpoch.update((value) => value + 1);
  }

  /** A failed authenticated session must never silently become anonymous. */
  async readerToken(): Promise<string | null> {
    const token = await this.token();
    if (this.readingBlocked) throw new SessionRequiredError();
    return token;
  }

  readonly signedIn = signal(false);
  readonly name = signal<string | null>(null);
  readonly canEdit = signal(false);
  readonly globalAdmin = signal(false);
  readonly ownerOrganizations = signal<string[]>([]);
  readonly unreachable = signal(false);
  readonly error = signal<string | null>(null);
  readonly logoutFailed = signal(false);

  /** Public pages never require a full-page login redirect at startup. */
  async start(): Promise<void> {
    const generation = ++this.startGeneration;
    this.keycloak = null;
    this.ready = false;
    this.blocked = false;
    this.readingBlocked = false;
    this.revision++;
    this.reset();
    this.error.set(null);
    this.unreachable.set(false);
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const k = new Keycloak({
        url: this.env.keycloakUrl,
        realm: this.env.keycloakRealm,
        clientId: this.env.keycloakClientId,
      });
      this.keycloak = k;
      const current = () => this.keycloak === k && generation === this.startGeneration;
      k.onAuthSuccess = k.onAuthRefreshSuccess = () => {
        if (current() && this.ready && !this.blocked) this.apply();
      };
      k.onAuthError = () => {
        if (current())
          this.fail(
            'Die Anmeldung ist fehlgeschlagen. Bitte versuchen Sie es erneut.',
            !this.ready
          );
      };
      k.onAuthRefreshError = () => {
        if (current())
          this.fail('Ihre Sitzung konnte nicht erneuert werden. Bitte melden Sie sich erneut an.');
      };
      k.onAuthLogout = () => {
        if (current()) {
          this.readingBlocked = true;
          this.blocked = true;
          this.revision++;
          this.reset();
        }
      };
      k.onTokenExpired = () => {
        if (current() && !this.blocked) {
          // Suspend UI rights while refreshing, retaining the access identity until
          // the refreshed claims or a failure establish a real access change.
          this.reset(true);
          void this.token();
        }
      };
      await Promise.race([
        k.init({
          onLoad: 'check-sso',
          pkceMethod: 'S256',
          checkLoginIframe: false,
          silentCheckSsoRedirectUri: new URL('silent-check-sso.html', document.baseURI).href,
          silentCheckSsoFallback: false,
        }),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(
            () => reject(new Error('Keycloak initialization timed out')),
            INIT_TIMEOUT_MS
          );
        }),
      ]);
      if (!current()) return;
      this.ready = true;
      this.apply();
    } catch {
      if (generation !== this.startGeneration) return;
      this.fail(
        'Die Anmeldung ist derzeit nicht erreichbar. Öffentliche Themenansichten bleiben verfügbar.',
        true
      );
      this.unreachable.set(true);
    } finally {
      clearTimeout(timeout);
    }
  }

  /** A failed initialization can be retried explicitly without reloading public pages. */
  async signIn(): Promise<void> {
    if (!this.ready) await this.start();
    if (!this.ready || !this.keycloak) return;
    const base = new URL('.', document.baseURI);
    const back =
      location.pathname === new URL('kein-zugriff', base).pathname
        ? new URL('redaktion', base).href
        : location.href;
    try {
      this.error.set(null);
      await this.keycloak.login({ redirectUri: back });
    } catch {
      this.fail('Die Anmeldung ist fehlgeschlagen. Bitte versuchen Sie es erneut.');
    }
  }

  async signOut(): Promise<void> {
    const k = this.keycloak;
    this.blocked = true;
    this.revision++;
    this.reset();
    this.error.set(null);
    this.logoutFailed.set(false);
    this.readingBlocked = false;
    try {
      // Keep the ID token until Keycloak has constructed its logout request.
      await k?.logout({ redirectUri: new URL('.', document.baseURI).href });
    } catch {
      this.logoutFailed.set(true);
      this.error.set(
        'Die Abmeldung beim Anmeldedienst ist fehlgeschlagen. Lokal ist Ihr Zugang gesperrt. Versuchen Sie die Abmeldung erneut.'
      );
    } finally {
      k?.clearToken();
      this.readingBlocked = false;
      this.accessChanged('anonymous');
    }
  }

  /** Refresh failures discard all local rights, including on transient network errors. */
  async token(): Promise<string | null> {
    const k = this.keycloak;
    if (!this.ready || this.blocked || !k?.authenticated) return null;
    const revision = this.revision;
    try {
      await withRequestTimeout(() => k.updateToken(30), 'Sitzungserneuerung', INIT_TIMEOUT_MS);
      if (revision !== this.revision || this.blocked || this.keycloak !== k) return null;
      if (!this.valid()) {
        this.fail('Ihre Sitzung ist abgelaufen. Bitte melden Sie sich erneut an.');
        return null;
      }
      this.apply();
      return k.token ?? null;
    } catch {
      if (revision === this.revision)
        this.fail('Ihre Sitzung konnte nicht erneuert werden. Bitte melden Sie sich erneut an.');
      return null;
    }
  }

  /** Also checked at the mutation boundary, after the editor has already been opened. */
  async requireEditorSession(): Promise<void> {
    if (!(await this.token()) || !this.canEdit()) throw new SessionRequiredError();
  }

  private valid(): boolean {
    const k = this.keycloak;
    if (this.blocked || !k?.authenticated || !k.token || !Number.isFinite(k.tokenParsed?.exp))
      return false;
    try {
      return !k.isTokenExpired();
    } catch {
      return false;
    }
  }

  private reset(preserveAccess = false): void {
    if (!preserveAccess) this.accessChanged(this.readingBlocked ? 'blocked' : 'anonymous');
    this.signedIn.set(false);
    this.name.set(null);
    this.canEdit.set(false);
    this.globalAdmin.set(false);
    this.ownerOrganizations.set([]);
  }

  private fail(message: string, discardAdapter = false): void {
    const k = this.keycloak;
    if (discardAdapter) {
      this.keycloak = null;
      this.ready = false;
      this.startGeneration++;
    }
    this.blocked = true;
    this.readingBlocked = !discardAdapter;
    this.revision++;
    this.reset();
    k?.clearToken();
    this.error.set(message);
  }

  private apply(): void {
    if (!this.valid()) {
      this.reset();
      return;
    }
    const content = this.keycloak?.tokenParsed;
    this.readingBlocked = false;
    this.accessChanged(
      JSON.stringify([
        content?.sub,
        content?.realm_access,
        content?.resource_access,
        content?.['groups'],
      ])
    );
    this.signedIn.set(true);
    const name = content?.['name'] ?? content?.['preferred_username'];
    this.name.set(typeof name === 'string' ? name : 'Angemeldet');
    const realmRoles = content?.realm_access?.roles;
    const roles = Array.isArray(realmRoles)
      ? realmRoles.filter((role): role is string => typeof role === 'string')
      : [];
    const organizations = managedOrganizations(roles);
    const groups: unknown = content?.['groups'];
    if (roles.includes(ADMIN_ROLE) && Array.isArray(groups)) {
      for (const group of groups) {
        if (typeof group !== 'string') continue;
        const organization = group.slice(group.lastIndexOf('/') + 1);
        if (organization.trim()) organizations.push(organization);
      }
    }
    this.canEdit.set(mayEdit(roles));
    this.globalAdmin.set(roles.includes(ADMIN_ROLE));
    this.ownerOrganizations.set([...new Set(organizations)]);
    this.error.set(null);
  }
}
