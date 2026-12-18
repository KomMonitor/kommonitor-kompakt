import { Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Auth } from 'app/services/auth/auth.service';
import { EnvConfig } from 'app/services/env-config/env-config.service';
import { Build } from 'app/services/build-info/build-info.service';
import { OrganizationDesignService } from 'app/services/organization-design/organization-design.service';

/**
 * Application shell with a sign-in header and an outlet for the current route.
 * See app.routes.ts.
 */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss'],
})
export class App {
  protected readonly auth = inject(Auth);
  protected readonly env = inject(EnvConfig);
  protected readonly build = inject(Build);
  private readonly organizationDesign = inject(OrganizationDesignService);
  private readonly designAccess = signal<{ epoch: number; allowed: boolean } | null>(null);
  protected readonly canAdministerDesign = computed(
    () =>
      this.auth.signedIn() &&
      this.designAccess()?.epoch === this.auth.accessEpoch() &&
      this.designAccess()?.allowed === true
  );

  constructor() {
    effect((onCleanup) => {
      const epoch = this.auth.accessEpoch();
      this.designAccess.set(null);
      if (!this.auth.signedIn()) return;
      let active = true;
      onCleanup(() => {
        active = false;
      });
      void this.organizationDesign.organizations().then(
        (rights) => {
          if (active && epoch === this.auth.accessEpoch() && this.auth.signedIn())
            this.designAccess.set({
              epoch,
              allowed: rights.globalAdmin || rights.organizations.length > 0,
            });
        },
        () => {
          // Missing or failed rights confirmation keeps the administrative link hidden.
        }
      );
    });
  }

  protected logoFallback(event: Event): void {
    const image = event.target as HTMLImageElement;
    if (!image.src.endsWith('/kommonitor-logo.png'))
      image.src = new URL('kommonitor-logo.png', document.baseURI).href;
  }

  protected focusMainContent(event: Event, main: HTMLElement): void {
    event.preventDefault();
    main.focus();
  }
}
