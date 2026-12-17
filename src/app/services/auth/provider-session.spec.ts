import { TestBed } from '@angular/core/testing';
import Keycloak from 'keycloak-js';
import { Auth } from './auth.service';
import { EnvConfig } from '../env-config/env-config.service';
import { DATA_MANAGEMENT, EDITORIAL_VIEW_STORE, PROVIDERS, VIEW_STORE } from 'app/app.providers';
import { PublishedViewStore } from '../view-store/published-view-store';

jest.mock('keycloak-js', () => ({ __esModule: true, default: jest.fn() }));

describe('Personal login and central storage provider boundaries', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  function setup(
    authenticated = false,
    topicViewsApiUrl: string | undefined = 'https://config.example.test/api/topic-views'
  ) {
    const adapter = {
      authenticated,
      token: authenticated ? 'synthetic-personal-token' : undefined,
      tokenParsed: {
        exp: Math.floor(Date.now() / 1000) + 300,
        sub: 'personal-editor',
        realm_access: { roles: ['city.client-resources-creator'] },
      },
      init: jest.fn().mockResolvedValue(authenticated),
      isTokenExpired: jest.fn().mockReturnValue(false),
      updateToken: jest.fn().mockResolvedValue(false),
      login: jest.fn().mockResolvedValue(undefined),
      logout: jest.fn().mockResolvedValue(undefined),
      clearToken: jest.fn(),
    } as unknown as Keycloak;
    jest.mocked(Keycloak).mockImplementation(() => adapter);
    TestBed.configureTestingModule({
      providers: [
        ...PROVIDERS,
        {
          provide: EnvConfig,
          useValue: {
            topicViewsApiUrl,
            dataManagementUrl: 'https://api.example.test',
            keycloakUrl: 'https://auth.example.test',
            keycloakRealm: 'city',
            keycloakClientId: 'compact',
          },
        },
      ],
    });
    const send = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => [],
      text: async () => '[]',
    });
    global.fetch = send;
    return { auth: TestBed.inject(Auth), adapter, send };
  }

  it('uses Keycloak login and never grants editing before a personal session exists', async () => {
    const { auth, adapter, send } = setup();
    await auth.start();
    await auth.signIn();
    expect(adapter.login).toHaveBeenCalled();
    expect(auth.signedIn()).toBe(false);
    expect(auth.canEdit()).toBe(false);
    await expect(TestBed.inject(EDITORIAL_VIEW_STORE)!.list()).rejects.toThrow();
    await TestBed.inject(DATA_MANAGEMENT).indicators();
    await TestBed.inject(VIEW_STORE).all();
    for (const [, options] of send.mock.calls)
      expect(options.headers.Authorization).toBeUndefined();
    await auth.signOut();
    expect(adapter.logout).toHaveBeenCalled();
  });

  it('sends personal access tokens to central drafts and respects logout', async () => {
    const { auth, send } = setup(true);
    await auth.start();
    expect(auth.canEdit()).toBe(true);
    expect(auth.ownerOrganizations()).toEqual(['city']);
    await TestBed.inject(EDITORIAL_VIEW_STORE)!.list();
    expect(send).toHaveBeenCalledWith(
      'https://config.example.test/api/topic-views',
      expect.objectContaining({
        headers: { Authorization: 'Bearer synthetic-personal-token' },
      })
    );
    await auth.signOut();
    expect(auth.canEdit()).toBe(false);
    expect(await auth.token()).toBeNull();
    await expect(TestBed.inject(EDITORIAL_VIEW_STORE)!.list()).rejects.toThrow();
  });

  it('fails closed without central configuration and preserves existing browser drafts', async () => {
    const { auth, send } = setup(true, '');
    await auth.start();
    localStorage.setItem('kommonitor-kompakt-ansichten-v1', 'existing-browser-drafts');
    const before = localStorage.getItem('kommonitor-kompakt-ansichten-v1');
    expect(TestBed.inject(VIEW_STORE)).toBeInstanceOf(PublishedViewStore);
    await expect(TestBed.inject(VIEW_STORE).all()).rejects.toThrow('Installationskonfiguration');
    await expect(TestBed.inject(EDITORIAL_VIEW_STORE)!.list()).rejects.toThrow('Konfiguration');
    expect(send).not.toHaveBeenCalled();
    expect(localStorage.getItem('kommonitor-kompakt-ansichten-v1')).toBe(before);
    localStorage.removeItem('kommonitor-kompakt-ansichten-v1');
  });

  it('gibt warme Metadaten nach dem Abmelden nicht mehr aus', async () => {
    const { auth, send } = setup(true);
    await auth.start();
    const data = TestBed.inject(DATA_MANAGEMENT);
    await data.indicators();
    await data.topics();
    await data.indicators();
    expect(send).toHaveBeenCalledTimes(2);
    await auth.signOut();
    await expect(data.indicators()).resolves.toEqual([]);
    await expect(data.topics()).resolves.toEqual([]);
    expect(send).toHaveBeenCalledTimes(4);
    expect(
      send.mock.calls
        .slice(2)
        .every(([url, options]) => url.includes('/public/') && !options.headers.Authorization)
    ).toBe(true);
  });
});
