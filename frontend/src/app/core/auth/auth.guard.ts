import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthorizationService } from '@application/auth/authorization.service';
import { SessionStore } from '@application/state/session.store';
import { firstAllowedLink } from './permission.guard';

/** The app itself: only for a signed-in employee who has already chosen their own password. */
export const requireSignIn: CanActivateFn = () => {
  const session = inject(SessionStore);
  const router = inject(Router);
  if (!session.isSignedIn()) return router.createUrlTree(['/login']);
  if (session.mustChangePassword()) return router.createUrlTree(['/change-password']);
  return true;
};

/** The sign-in page: a signed-in employee goes straight to their first screen instead. */
export const redirectIfSignedIn: CanActivateFn = () => {
  const session = inject(SessionStore);
  const router = inject(Router);
  if (!session.isSignedIn()) return true;
  if (session.mustChangePassword()) return router.createUrlTree(['/change-password']);
  return router.parseUrl(firstAllowedLink(inject(AuthorizationService)));
};

/**
 * The change-password page: any signed-in employee (from the user menu), and the only page while the password must change. The name
 * stays for the routes that already use it.
 */
export const requirePasswordChange: CanActivateFn = () => {
  const session = inject(SessionStore);
  const router = inject(Router);
  return session.isSignedIn() || router.createUrlTree(['/login']);
};
