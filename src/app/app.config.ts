import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';

import { routes } from 'app/app.routes';
import { PROVIDERS } from 'app/app.providers';
import { Auth } from 'app/services/auth/auth.service';
import { EnvConfig } from 'app/services/env-config/env-config.service';
import { Build } from 'app/services/build-info/build-info.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      // Address segments such as :id arrive directly as component inputs.
      withComponentInputBinding(),
      // Scroll to the top on navigation, back to the old spot on return.
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled' })
    ),
    ...PROVIDERS,
    // The configuration has to be in place before anything reads an
    // address, so this initializer runs first and the others await it.
    provideAppInitializer(() => {
      // Both services must be injected synchronously: after the first await
      // the injection context is gone and inject() throws NG0203.
      const env = inject(EnvConfig);
      const auth = inject(Auth);
      const build = inject(Build);
      return (async () => {
        await env.load();
        // The optional provenance marker must not delay the first render.
        void build.load();
        // Check for an existing session before the first paint, otherwise
        // the signed-in state flashes in late.
        await auth.start();
      })();
    }),
  ],
};
