import { Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class SpatialLevelPreference {
  private readonly key = 'kommonitor-kompakt.spatial-level';
  private current: string | null = null;

  read(): string | null {
    if (this.current) return this.current;
    try {
      return localStorage.getItem(this.key);
    } catch {
      return null;
    }
  }

  save(level: string): void {
    this.current = level;
    try {
      localStorage.setItem(this.key, level);
    } catch {
      // Retain the selection for this session when storage is disabled.
    }
  }
}
