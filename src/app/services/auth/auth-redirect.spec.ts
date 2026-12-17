import { TestBed } from '@angular/core/testing';
import Keycloak from 'keycloak-js';
import { Auth } from './auth.service';
import { EnvConfig } from 'app/services/env-config/env-config.service';

jest.mock('keycloak-js', () => ({ __esModule: true, default: jest.fn() }));

describe('Anmelderücksprung im Installationsunterpfad', () => {
  it('erhält den Installationsunterpfad bei Zugriffssperre und Abmeldung', async () => {
    const login = jest.fn().mockResolvedValue(undefined);
    const logout = jest.fn().mockResolvedValue(undefined);
    jest
      .mocked(Keycloak)
      .mockImplementation(
        () =>
          ({ init: async () => false, login, logout, clearToken: jest.fn() }) as unknown as Keycloak
      );
    TestBed.configureTestingModule({ providers: [{ provide: EnvConfig, useValue: {} }] });
    const base = jest
      .spyOn(document, 'baseURI', 'get')
      .mockReturnValue(`${location.origin}/kompakt/`);
    const original = location.href;
    try {
      const auth = TestBed.inject(Auth);
      await auth.start();
      history.replaceState({}, '', '/kompakt/kein-zugriff?grund=rolle');
      await auth.signIn();
      expect(login).toHaveBeenLastCalledWith({
        redirectUri: `${location.origin}/kompakt/redaktion`,
      });
      history.replaceState({}, '', '/kompakt/ansicht/test?jahr=2025#daten');
      await auth.signIn();
      expect(login).toHaveBeenLastCalledWith({ redirectUri: location.href });
      await auth.signOut();
      expect(logout).toHaveBeenCalledWith({ redirectUri: `${location.origin}/kompakt/` });
    } finally {
      history.replaceState({}, '', original);
      base.mockRestore();
    }
  });

  it('führt die Zugriffssperre zur Redaktion und erhält andere Rücksprungziele', async () => {
    const login = jest.fn().mockResolvedValue(undefined);
    jest
      .mocked(Keycloak)
      .mockImplementation(() => ({ init: async () => false, login }) as unknown as Keycloak);
    TestBed.configureTestingModule({ providers: [{ provide: EnvConfig, useValue: {} }] });
    const auth = TestBed.inject(Auth);
    const original = location.href;
    try {
      await auth.start();
      history.replaceState({}, '', '/kein-zugriff');
      auth.signIn();
      expect(login).toHaveBeenLastCalledWith({ redirectUri: `${location.origin}/redaktion` });
      history.replaceState({}, '', '/ansicht/test?jahr=2025#daten');
      auth.signIn();
      expect(login).toHaveBeenLastCalledWith({ redirectUri: location.href });
    } finally {
      history.replaceState({}, '', original);
    }
  });
});
