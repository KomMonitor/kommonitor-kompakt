import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { appConfig } from 'app/app.config';
import { EnvConfig } from 'app/services/env-config/env-config.service';
import { Build } from 'app/services/build-info/build-info.service';

// SSO includes iframe messaging as well as network requests. Simulate the
// unavailable adapter explicitly so this initializer test stays deterministic.
jest.mock('keycloak-js', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({
    init: jest.fn().mockRejectedValue(new Error('kein Anmeldedienst im Test')),
    clearToken: jest.fn(),
  })),
}));

/**
 * Tests application startup.
 *
 * The initializer loads configuration before sign-in. Both services must be injected
 * before the first await. Afterwards, Angular has no injection context and throws NG0203,
 * leaving the app blank even if the build succeeds.
 */
describe('Application startup', () => {
  afterEach(() => jest.restoreAllMocks());
  beforeEach(() => {
    // Stub both calls to avoid network access. Each call handles its own errors.
    global.fetch = jest.fn().mockRejectedValue(new Error('kein Netz im Test'));
    TestBed.configureTestingModule({ providers: [...appConfig.providers] });
  });

  it('completes without injection errors', async () => {
    // donePromise rejects with NG0203 if the initializer fails.
    await expect(TestBed.inject(ApplicationInitStatus).donePromise).resolves.not.toThrow();
  });

  it('does not wait for the optional build marker before the first render', async () => {
    jest.spyOn(Build.prototype, 'load').mockImplementation(() => new Promise(() => {}));
    let ready = false;
    const pending = TestBed.inject(ApplicationInitStatus).donePromise.then(() => {
      ready = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(ready).toBe(true);
    await pending;
  });

  it('falls back to the defaults when no configuration is reachable', async () => {
    await TestBed.inject(ApplicationInitStatus).donePromise;
    expect(TestBed.inject(EnvConfig).dataManagementUrl).toMatch(/^https?:\/\//);
  });
});
