import { Injectable, inject } from '@angular/core';
import { EnvConfig } from 'app/services/env-config/env-config.service';
import { withRequestTimeout } from '../http/request-timeout';

/**
 * Defaults the installation has already chosen for its Web Client.
 *
 * KomMonitor keeps them in the Client Config service, among them the
 * spatial level the client starts on (initialSpatialUnitName). We adopt
 * them instead of putting a second setting beside them: whoever configured
 * "Stadtteilebene" in KomMonitor gets it here too.
 *
 * The Client Config serves a JavaScript file, not structured data, so the
 * value is read out of the text. If the service is unreachable, no default
 * applies and the application carries on.
 */
@Injectable({ providedIn: 'root' })
export class InstallationDefaults {
  private readonly env = inject(EnvConfig);
  private fetched: Promise<string | null> | null = null;

  /** Name of the spatial level the installation starts on, or null. */
  spatialLevel(): Promise<string | null> {
    this.fetched ??= this.fetch();
    return this.fetched;
  }

  private async fetch(): Promise<string | null> {
    if (!this.env.clientConfigUrl) return null;
    try {
      return await withRequestTimeout(async (signal) => {
        const response = await fetch(`${this.env.clientConfigUrl}/config/client-app-config`, {
          signal,
        });
        if (!response.ok) return null;
        const text = await response.text();
        return /initialSpatialUnitName\s*=\s*"([^"]*)"/.exec(text)?.[1] || null;
      }, 'Installationsvorgaben');
    } catch {
      return null;
    }
  }
}
