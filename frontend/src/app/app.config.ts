import { ApplicationConfig, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { PreloadAllModules, provideRouter, withComponentInputBinding, withPreloading, withViewTransitions } from '@angular/router';
import { initializeApplication } from '@application/bootstrap';
import { scrollToTopOnPageChange, snapshotPath } from '@core/routing/page-change';
import { provideInfrastructure } from '@infrastructure/provide-infrastructure';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withViewTransitions({
        skipInitialTransition: true,
        onViewTransitionCreated: ({ transition, from, to }) => {
          // A newer navigation aborts the running transition; that is expected, not an error.
          transition.ready.catch(() => undefined);
          transition.finished.catch(() => undefined);
          transition.updateCallbackDone.catch(() => undefined);
          // Only the query changed (e.g. another folder in the files card): no page fade.
          if (snapshotPath(from) === snapshotPath(to)) transition.skipTransition();
        },
      }),
      // Scrolling is handled by scrollToTopOnPageChange: to the top only when the page itself changes.
      withPreloading(PreloadAllModules),
    ),
    provideInfrastructure(),
    provideAppInitializer(initializeApplication),
    provideAppInitializer(scrollToTopOnPageChange),
  ],
};
