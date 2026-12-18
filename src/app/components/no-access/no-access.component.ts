import { Component, effect, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Auth } from 'app/services/auth/auth.service';

/**
 * Explains the required role when someone opens the editorial area without it.
 */
@Component({
  selector: 'app-no-access',
  imports: [RouterLink],
  templateUrl: './no-access.component.html',
  styleUrls: ['./no-access.component.scss'],
})
export class NoAccess {
  protected readonly auth = inject(Auth);
  private readonly router = inject(Router);

  constructor() {
    // Continue after sign-in. Keycloak returns the browser to the page that started it.
    effect(() => {
      if (this.auth.canEdit()) {
        void this.router.navigate(['/redaktion']);
      }
    });
  }
}
