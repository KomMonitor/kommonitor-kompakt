import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app.component';
import { Auth } from './services/auth/auth.service';
import { OrganizationDesignService } from './services/organization-design/organization-design.service';

describe('Organization design in the header', () => {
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

  it('shows no link anonymously and does not request permissions', async () => {
    const fixture = await mount();
    expect(link(fixture)).toBeNull();
    expect(organizations).not.toHaveBeenCalled();
  });
  it('hides the link from editors without design permission', async () => {
    signedIn.set(true);
    const fixture = await mount();
    expect(organizations).toHaveBeenCalledTimes(1);
    expect(link(fixture)).toBeNull();
  });
  it.each([organizationAdmin, { organizations: [], globalAdmin: true }])(
    'shows the link for server-confirmed design permissions %j',
    async (rights) => {
      signedIn.set(true);
      organizations.mockResolvedValue(rights);
      expect(link(await mount())).not.toBeNull();
    }
  );
  it('updates login, logout and identity changes and discards old responses', async () => {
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
  it('hides the link when permission checks fail', async () => {
    signedIn.set(true);
    organizations.mockRejectedValue(new Error('Unavailable'));
    expect(link(await mount())).toBeNull();
  });
});
