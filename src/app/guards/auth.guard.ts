import { inject } from '@angular/core';
import { Router, type CanActivateFn, type CanDeactivateFn } from '@angular/router';
import { Auth } from 'app/services/auth/auth.service';

/**
 * Lets only those into the editorial area who may edit it.
 *
 * This guard is convenience, not security. The real enforcement happens in
 * KomMonitor on write: without the right role the API rejects the request,
 * no matter what the interface shows.
 */
export const canEdit: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  try {
    await auth.requireEditorSession();
    return true;
  } catch {
    return router.createUrlTree(['/kein-zugriff']);
  }
};

/** Components that want to be asked before being left. */
export interface Leavable {
  canLeave(): boolean | Promise<boolean>;
}

/**
 * Stops navigation when the editorial area holds unsaved changes.
 *
 * Applies to every way out of the page: a link, the back button, the
 * internal navigation. Reload and closing use the native beforeunload warning.
 */
export const nothingUnsaved: CanDeactivateFn<Leavable> = (komponente) => komponente.canLeave();
