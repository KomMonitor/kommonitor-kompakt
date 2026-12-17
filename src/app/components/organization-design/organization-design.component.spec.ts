import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Auth } from 'app/services/auth/auth.service';
import { EnvConfig } from 'app/services/env-config/env-config.service';
import { installationDesign } from 'app/services/env-config/installation-design';
import {
  OrganizationDesignError,
  OrganizationDesignService,
} from 'app/services/organization-design/organization-design.service';
import { OrganizationDesignSettings } from './organization-design.component';

describe('Organisationsdesign-Einstellungen', () => {
  const base = installationDesign(undefined);
  let api: { organizations: jest.Mock; get: jest.Mock; save: jest.Mock; reset: jest.Mock };
  const epoch = signal(1),
    signedIn = signal(true);
  beforeEach(() => {
    epoch.set(1);
    signedIn.set(true);
    api = {
      organizations: jest.fn(async () => ({
        organizations: ['Stadt', 'Kreis'],
        globalAdmin: false,
      })),
      get: jest.fn(async () => ({ revision: null, design: null })),
      save: jest.fn(),
      reset: jest.fn(),
    };
    TestBed.configureTestingModule({
      imports: [OrganizationDesignSettings],
      providers: [
        provideRouter([]),
        { provide: Auth, useValue: { accessEpoch: epoch, signedIn, canEdit: () => true } },
        { provide: EnvConfig, useValue: { design: base } },
        { provide: OrganizationDesignService, useValue: api },
      ],
    });
  });
  const setup = async () => {
    const fixture = TestBed.createComponent(OrganizationDesignSettings);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const select = host.querySelector<HTMLSelectElement>('[name="organization"]')!;
    const load = () => {
      Array.from(host.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'Design laden')!
        .click();
    };
    const choose = async (org = 'Stadt') => {
      select.value = org;
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      load();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    return { fixture, host, select, choose, load };
  };
  it('wählt keine erste Organisation automatisch und zeigt alle elf Farbwerte im Formular', async () => {
    const { host, select, choose } = await setup();
    expect(select.value).toBe('');
    expect(api.get).not.toHaveBeenCalled();
    await choose();
    expect(host.querySelectorAll('input[type="color"]').length).toBe(11);
    expect(host.textContent).toContain('Installationsstandard');
  });
  it('speichert nur expliziten Organisationskontext und geladene Revision', async () => {
    const { host, choose, fixture } = await setup();
    await choose();
    api.save.mockResolvedValue({ revision: 'new', design: null });
    host
      .querySelector<HTMLFormElement>('form')!
      .dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.save.mock.calls[0].slice(0, 2)).toEqual(['Stadt', null]);
    expect(host.textContent).toContain('gespeichert');
  });
  it('lädt bei Konflikt den Serverstand neu und überschreibt ihn nicht', async () => {
    const { host, choose, fixture } = await setup();
    await choose();
    api.save.mockRejectedValue(new OrganizationDesignError(409));
    api.get.mockResolvedValue({
      revision: 'other',
      design: {
        name: 'Neu vom Server',
        subtitle: '',
        logo: '',
        font: 'system',
        tokens: base.tokens,
      },
    });
    host.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.save).toHaveBeenCalledTimes(1);
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(host.querySelector<HTMLInputElement>('[name="name"]')?.value).toBe('Neu vom Server');
    expect(host.textContent).toContain('inzwischen geändert');
  });
  it('entfernt Design und Rechte bei Sitzungswechsel', async () => {
    const { host, choose, fixture } = await setup();
    await choose();
    signedIn.set(false);
    epoch.set(2);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(host.querySelector('form')).toBeNull();
    expect(host.textContent).toContain('Anmelden');
    signedIn.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(host.querySelector<HTMLSelectElement>('[name="organization"]')?.value).toBe('');
    expect(host.querySelector('form')).toBeNull();
    expect(api.organizations).toHaveBeenCalledTimes(2);
  });
  it('erhält Auswahl, Revision und Eingaben während Tokenauffrischung bei gleicher Zugriffsepoche', async () => {
    api.get.mockResolvedValue({ revision: 'loaded-revision', design: null });
    const { host, choose, fixture } = await setup();
    await choose('Kreis');
    const name = host.querySelector<HTMLInputElement>('[name="name"]')!;
    name.value = 'Ungespeicherte Gestaltung';
    name.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();

    // Auth.onTokenExpired calls reset(true), temporarily hiding rights without changing identity.
    signedIn.set(false);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(host.querySelector('form')).toBeNull();
    signedIn.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(epoch()).toBe(1);
    expect(host.querySelector<HTMLSelectElement>('[name="organization"]')?.value).toBe('Kreis');
    expect(host.querySelector<HTMLInputElement>('[name="name"]')?.value).toBe(
      'Ungespeicherte Gestaltung'
    );
    expect(api.organizations).toHaveBeenCalledTimes(1);
    expect(api.get).toHaveBeenCalledTimes(1);
    api.save.mockResolvedValue({ revision: 'saved-revision', design: null });
    host.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    expect(api.save).toHaveBeenCalledWith(
      'Kreis',
      'loaded-revision',
      expect.objectContaining({ name: 'Ungespeicherte Gestaltung' })
    );
  });
  it('liefert bei alter API keine falsche Speicherbestätigung', async () => {
    api.get.mockRejectedValue(new OrganizationDesignError(404));
    const { host, choose } = await setup();
    await choose();
    expect(host.textContent).toContain('Serverfunktion');
    expect(host.querySelector('form')).toBeNull();
  });
});
