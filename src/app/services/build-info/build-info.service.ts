import { Injectable, signal } from '@angular/core';
import { withRequestTimeout } from '../http/request-timeout';

export interface BuildInfo {
  revision: string;
  sourceDigest: string;
  workingTree: string;
}

@Injectable({ providedIn: 'root' })
export class Build {
  private readonly marker = signal<BuildInfo | null>(null);

  get info(): BuildInfo | null {
    return this.marker();
  }

  set info(value: BuildInfo | null) {
    this.marker.set(value);
  }

  async load(): Promise<void> {
    this.info = null;
    try {
      const info = await withRequestTimeout(
        async (signal) => {
          const response = await fetch(new URL('build-info.json', document.baseURI), {
            cache: 'no-cache',
            signal,
          });
          return response.ok ? ((await response.json()) as BuildInfo) : null;
        },
        'Buildkennzeichnung',
        3000
      );
      if (info && /^[a-f0-9]{64}$/.test(info.sourceDigest) && typeof info.revision === 'string') {
        this.info = info;
      }
    } catch {
      // An ng build without a prepared marker remains unverified.
    }
  }
}
