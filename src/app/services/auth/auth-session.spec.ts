import { TestBed } from '@angular/core/testing';
import Keycloak from 'keycloak-js';
import { Auth } from './auth.service';
import { EnvConfig } from 'app/services/env-config/env-config.service';

jest.mock('keycloak-js', () => ({ __esModule: true, default: jest.fn() }));

describe('Keycloak session lifecycle with synthetic tokens', () => {
  let auth: Auth;
  let adapter: Keycloak;
  let expired: boolean;

  beforeEach(() => {
    expired = false;
    adapter = {
      authenticated: true,
      token: 'synthetic-access-token',
      tokenParsed: {
        exp: Math.floor(Date.now() / 1000) + 300,
        name: 'Testredaktion',
        realm_access: { roles: ['Kreis.unit-resources-creator'] },
      },
      init: jest.fn().mockResolvedValue(true),
      isTokenExpired: jest.fn(() => expired),
      updateToken: jest.fn().mockResolvedValue(false),
      clearToken: jest.fn(() => {
        adapter.authenticated = false;
        adapter.token = undefined;
        adapter.onAuthLogout?.();
      }),
      login: jest.fn().mockResolvedValue(undefined),
      logout: jest.fn().mockResolvedValue(undefined),
    } as unknown as Keycloak;
    jest.mocked(Keycloak).mockImplementation(() => adapter);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: EnvConfig,
          useValue: {
            keycloakUrl: 'https://auth.example.test',
            keycloakRealm: 'testrealm',
            keycloakClientId: 'testclient',
          },
        },
      ],
    });
    auth = TestBed.inject(Auth);
  });

  const organizations = () => auth.ownerOrganizations();

  it('times out a hanging token refresh and blocks late permissions', async () => {
    jest.useFakeTimers();
    try {
      await auth.start();
      let finish!: (value: boolean) => void;
      jest.mocked(adapter.updateToken).mockReturnValue(
        new Promise((resolve) => {
          finish = resolve;
        })
      );
      let settled = false;
      const result = auth.readerToken().catch((error: unknown) => {
        settled = true;
        return error;
      });
      await jest.advanceTimersByTimeAsync(10000);
      expect(settled).toBe(true);
      expectClosed();
      expect(auth.error()).toContain('erneuert');
      finish(true);
      adapter.onAuthRefreshSuccess?.();
      expectClosed();
      expect(await result).toBeInstanceOf(Error);
    } finally {
      jest.useRealTimers();
    }
  });

  it('derives distinct organizations from the final path segment and ignores groups without an admin role', async () => {
    adapter.tokenParsed!.realm_access = {
      roles: [
        'Kreis.mit.Punkt.unit-resources-creator',
        'Kreis.mit.Punkt.client-resources-creator',
        'Andere.client-resources-creator',
        '.unit-resources-creator',
        'Lesende.unit-users-creator',
      ],
    };
    adapter.tokenParsed!['groups'] = ['/Fremde/Gruppe'];
    await auth.start();
    expect(organizations()).toEqual(['Kreis.mit.Punkt', 'Andere']);
    expect(auth.globalAdmin()).toBe(false);
  });

  it('adds an admin groups’ final path segments and discards candidates on logout', async () => {
    adapter.tokenParsed!.realm_access = {
      roles: ['kommonitor-creator', 'Kreis.unit-resources-creator'],
    };
    adapter.tokenParsed!['groups'] = ['/Verbund/Kreis', '/Verbund/Stadt.mit.Punkt', '', 42];
    await auth.start();
    expect(organizations()).toEqual(['Kreis', 'Stadt.mit.Punkt']);
    expect(auth.globalAdmin()).toBe(true);
    await auth.signOut();
    expect(organizations()).toEqual([]);
    expect(auth.globalAdmin()).toBe(false);
  });

  it('has no candidates for an admin without groups or resource roles', async () => {
    adapter.tokenParsed!.realm_access = { roles: ['kommonitor-creator'] };
    await auth.start();
    expect(auth.canEdit()).toBe(true);
    expect(auth.globalAdmin()).toBe(true);
    expect(organizations()).toEqual([]);
  });

  it('revokes reader access on a group change and blocks an expired reader', async () => {
    await auth.start();
    const reader = auth as unknown as {
      accessEpoch(): number;
      readerToken(): Promise<string | null>;
    };
    const epoch = reader.accessEpoch();
    adapter.tokenParsed!['groups'] = ['/Andere'];
    adapter.onAuthRefreshSuccess?.();
    expect(reader.accessEpoch()).not.toBe(epoch);
    expired = true;
    await expect(reader.readerToken()).rejects.toThrow();
  });

  function expectClosed() {
    expect(auth.signedIn()).toBe(false);
    expect(auth.canEdit()).toBe(false);
    expect(auth.globalAdmin()).toBe(false);
    expect(auth.name()).toBeNull();
  }

  function freshAdapter(): Keycloak {
    const fresh = {
      ...adapter,
      init: jest.fn().mockResolvedValue(true),
      login: jest.fn().mockResolvedValue(undefined),
      clearToken: jest.fn(() => {
        fresh.authenticated = false;
        fresh.token = undefined;
        fresh.onAuthLogout?.();
      }),
    } as unknown as Keycloak;
    jest.mocked(Keycloak).mockImplementation(() => fresh);
    return fresh;
  }

  it('closes a never-resolving initialization after ten seconds', async () => {
    jest.useFakeTimers();
    try {
      jest.mocked(adapter.init).mockReturnValue(new Promise(() => {}));
      const started = auth.start();
      let finished = false;
      void started.then(() => (finished = true));
      await jest.advanceTimersByTimeAsync(9999);
      expect(finished).toBe(false);
      await jest.advanceTimersByTimeAsync(1);
      expect(finished).toBe(true);
      await started;
      expectClosed();
      expect(auth.unreachable()).toBe(true);
      expect(await auth.token()).toBeNull();
      expect(adapter.clearToken).toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('discards late responses after a timeout and retries sign-in with a new adapter', async () => {
    jest.useFakeTimers();
    try {
      let resolve!: (value: boolean) => void;
      jest.mocked(adapter.init).mockReturnValue(new Promise((done) => (resolve = done)));
      const fresh = freshAdapter();
      jest.mocked(Keycloak).mockImplementationOnce(() => adapter);
      const started = auth.start();
      await jest.advanceTimersByTimeAsync(10000);
      await started;
      expectClosed();
      adapter.authenticated = true;
      adapter.token = 'late-synthetic-token';
      adapter.onAuthSuccess?.();
      resolve(true);
      await Promise.resolve();
      expectClosed();
      await auth.signIn();
      expect(fresh.init).toHaveBeenCalledTimes(1);
      expect(fresh.login).toHaveBeenCalledTimes(1);
      expect(adapter.login).not.toHaveBeenCalled();
      expect(auth.canEdit()).toBe(true);
      expect(auth.unreachable()).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it.each(['resolve', 'reject'] as const)(
    'ignores the old init-%s and callbacks after a valid parallel restart',
    async (answer) => {
      let resolve!: (value: boolean) => void;
      let reject!: (reason: Error) => void;
      jest.mocked(adapter.init).mockReturnValue(
        new Promise((done, fail) => {
          resolve = done;
          reject = fail;
        })
      );
      const old = auth.start();
      const fresh = freshAdapter();
      await auth.start();
      expect(auth.canEdit()).toBe(true);
      if (answer === 'resolve') resolve(true);
      else reject(new Error('old network failure'));
      await old;
      adapter.onAuthSuccess?.();
      adapter.onAuthRefreshSuccess?.();
      adapter.onAuthError?.();
      adapter.onAuthRefreshError?.();
      adapter.onAuthLogout?.();
      adapter.onTokenExpired?.();
      expect(auth.canEdit()).toBe(true);
      expect(auth.error()).toBeNull();
      expect(auth.unreachable()).toBe(false);
      expect(fresh.clearToken).not.toHaveBeenCalled();
      expect(await auth.token()).toBe('synthetic-access-token');
    }
  );

  it('uses runtime configuration and silent SSO checking without a full-page fallback', async () => {
    await auth.start();
    expect(Keycloak).toHaveBeenCalledWith({
      url: 'https://auth.example.test',
      realm: 'testrealm',
      clientId: 'testclient',
    });
    expect(adapter.init).toHaveBeenCalledWith(
      expect.objectContaining({
        onLoad: 'check-sso',
        pkceMethod: 'S256',
        silentCheckSsoFallback: false,
        silentCheckSsoRedirectUri: `${location.origin}/silent-check-sso.html`,
      })
    );
    expect(auth.canEdit()).toBe(true);
  });

  it('blocks seemingly present tokens after initialization failures', async () => {
    jest.mocked(adapter.init).mockRejectedValue(new Error('network'));
    await auth.start();
    expectClosed();
    expect(await auth.token()).toBeNull();
    expect(adapter.login).not.toHaveBeenCalled();
  });

  it('blocks after refresh failures despite stale authentication and does not sign in automatically', async () => {
    await auth.start();
    jest.mocked(adapter.updateToken).mockRejectedValue(new Error('network'));
    expect(await auth.token()).toBeNull();
    expectClosed();
    expect(adapter.clearToken).toHaveBeenCalled();
    expect(adapter.login).not.toHaveBeenCalled();
  });

  it('does not release missing or expired tokens after an apparent refresh', async () => {
    await auth.start();
    expired = true;
    expect(await auth.token()).toBeNull();
    expectClosed();
  });

  it.each(['token', 'expiry'] as const)(
    'does not release a session without %s',
    async (missing) => {
      if (missing === 'token') adapter.token = undefined;
      else adapter.tokenParsed!.exp = undefined;
      await auth.start();
      expectClosed();
      expect(await auth.token()).toBeNull();
    }
  );

  it('handles a session change and checks current roles before write actions', async () => {
    await auth.start();
    adapter.tokenParsed!.realm_access = { roles: ['kommonitor-viewer'] };
    adapter.onAuthSuccess?.();
    expect(auth.signedIn()).toBe(true);
    expect(auth.canEdit()).toBe(false);
    expect(auth.globalAdmin()).toBe(false);
    await expect(auth.requireEditorSession()).rejects.toThrow('Sitzung');
    adapter.tokenParsed!.realm_access = { roles: ['Kreis.unit-resources-creator'] };
    adapter.onAuthRefreshSuccess?.();
    await expect(auth.requireEditorSession()).resolves.toBeUndefined();
  });

  it('blocks immediately on expiry and adopts current roles after a successful refresh', async () => {
    await auth.start();
    let resolve!: (value: boolean) => void;
    jest.mocked(adapter.updateToken).mockReturnValue(
      new Promise((done) => {
        resolve = done;
      })
    );
    adapter.onTokenExpired?.();
    expectClosed();
    adapter.tokenParsed!.realm_access = { roles: ['kommonitor-viewer'] };
    resolve(true);
    await new Promise((done) => setTimeout(done, 0));
    expect(auth.signedIn()).toBe(true);
    expect(auth.canEdit()).toBe(false);
    expect(auth.globalAdmin()).toBe(false);
  });

  it('keeps the access identity after a successful expiry refresh and blocks write access meanwhile', async () => {
    await auth.start();
    const epoch = auth.accessEpoch();
    let finish!: (value: boolean) => void;
    jest.mocked(adapter.updateToken).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    adapter.onTokenExpired?.();
    expectClosed();
    expect(auth.accessEpoch()).toBe(epoch);
    adapter.token = 'synthetic-renewed-token';
    finish(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(auth.canEdit()).toBe(true);
    expect(auth.accessEpoch()).toBe(epoch);
  });

  it('continues to revoke the access identity after a failed expiry refresh', async () => {
    await auth.start();
    const epoch = auth.accessEpoch();
    jest.mocked(adapter.updateToken).mockRejectedValueOnce(new Error('synthetic failure'));
    adapter.onTokenExpired?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expectClosed();
    expect(auth.accessEpoch()).not.toBe(epoch);
    await expect(auth.readerToken()).rejects.toThrow();
  });

  it.each(['onAuthError', 'onAuthRefreshError', 'onAuthLogout'] as const)(
    'blocks on %s',
    async (callback) => {
      await auth.start();
      adapter[callback]?.();
      expectClosed();
      expect(await auth.token()).toBeNull();
    }
  );

  it('handles rejected sign-in and sign-out promises without releasing a session', async () => {
    await auth.start();
    jest.mocked(adapter.login).mockRejectedValue(new Error('login'));
    await expect(auth.signIn()).resolves.toBeUndefined();
    expectClosed();
    expect(auth.error()).toContain('Anmeldung');
    jest.mocked(adapter.logout).mockRejectedValue(new Error('logout'));
    await expect(auth.signOut()).resolves.toBeUndefined();
    expectClosed();
    expect(auth.error()).toContain('Abmeldung');
  });

  it('does not let a refresh arriving after sign-out reopen the session', async () => {
    await auth.start();
    let resolve!: (value: boolean) => void;
    jest.mocked(adapter.updateToken).mockReturnValue(
      new Promise((done) => {
        resolve = done;
      })
    );
    const pending = auth.token();
    await auth.signOut();
    adapter.authenticated = true;
    adapter.token = 'late-synthetic-token';
    adapter.onAuthRefreshSuccess?.();
    resolve(true);
    expect(await pending).toBeNull();
    expectClosed();
  });
});
