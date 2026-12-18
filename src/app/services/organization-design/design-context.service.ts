import { Injectable, inject } from '@angular/core';
import { EnvConfig } from '../env-config/env-config.service';
import { installationDesign, type InstallationDesign } from '../env-config/installation-design';

/** Context belongs to a rendered subtree, never to the installation shell. */
@Injectable({ providedIn: 'root' })
export class DesignContext {
  private readonly env = inject(EnvConfig);
  private readonly fallback = installationDesign(undefined);
  private readonly designs = new WeakMap<HTMLElement, InstallationDesign>();
  set(root: HTMLElement, design: InstallationDesign): void {
    this.designs.set(root, design);
  }
  remove(root: HTMLElement): void {
    this.designs.delete(root);
  }
  forElement(element: HTMLElement): InstallationDesign {
    for (let node: HTMLElement | null = element; node; node = node.parentElement) {
      const design = this.designs.get(node);
      if (design) return design;
    }
    return this.env.design ?? this.fallback;
  }
}
