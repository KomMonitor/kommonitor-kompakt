import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app.component';
import { Auth } from './services/auth/auth.service';
import { OrganizationDesignService } from './services/organization-design/organization-design.service';

describe('Organisationsdesign im Header', () => {
  const signedIn = signal(false);
  const accessEpoch = signal(0);
  const organizations = jest.fn();
  const noRights = { organizations: [], globalAdmin: false };
  const organizationAdmin = { organizations: ['Stadt'], globalAdmin: false };

  beforeEach(() => {
    signedIn.set(false);
    accessEpoch.set(0);
    organizations.mockReset().mockResolvedValue(noRights);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: Auth,
          useValue: {
            signedIn,
            accessEpoch,
            canEdit: () => true,
            name: () => 'Redaktion',
            logoutFailed: () => false,
            error: () => null,
          },
        },
        { provide: OrganizationDesignService, useValue: { organizations } },
      ],
    });
  });

  async function mount() {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }
  const link = (fixture: { nativeElement: HTMLElement }) =>
    fixture.nativeElement.querySelector('a[href="/einstellungen/design"]');

  it('zeigt anonym keinen Link und fragt keine Rechte ab', async () => {
    const fixture = await mount();
    expect(link(fixture)).toBeNull();
    expect(organizations).not.toHaveBeenCalled();
  });
  it('blendet für Redaktion ohne Designrecht den Link aus', async () => {
    signedIn.set(true);
    const fixture = await mount();
    expect(organizations).toHaveBeenCalledTimes(1);
    expect(link(fixture)).toBeNull();
  });
  it.each([organizationAdmin, { organizations: [], globalAdmin: true }])(
    'zeigt den Link für serverseitig bestätigte Designrechte %j',
    async (rights) => {
      signedIn.set(true);
      organizations.mockResolvedValue(rights);
      expect(link(await mount())).not.toBeNull();
    }
  );
  it('aktualisiert Login, Logout und Identitätswechsel und verwirft alte Antworten', async () => {
    const fixture = await mount();
    organizations.mockResolvedValue(organizationAdmin);
    signedIn.set(true);
    accessEpoch.set(1);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(link(fixture)).not.toBeNull();
    let finish!: (value: typeof organizationAdmin) => void;
    organizations.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    accessEpoch.set(2);
    fixture.detectChanges();
    expect(link(fixture)).toBeNull();
    organizations.mockResolvedValue(noRights);
    accessEpoch.set(3);
    fixture.detectChanges();
    finish(organizationAdmin);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(link(fixture)).toBeNull();
    organizations.mockResolvedValue(organizationAdmin);
    accessEpoch.set(4);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(link(fixture)).not.toBeNull();
    signedIn.set(false);
    accessEpoch.set(5);
    fixture.detectChanges();
    expect(link(fixture)).toBeNull();
    expect(organizations).toHaveBeenCalledTimes(4);
  });
  it('verbirgt den Link bei Fehlern der Rechteabfrage', async () => {
    signedIn.set(true);
    organizations.mockRejectedValue(new Error('Unavailable'));
    expect(link(await mount())).toBeNull();
  });
});
