import { SpatialLevelPreference } from 'app/services/spatial-level-preference.service';
import { Component, effect, inject, input, signal } from '@angular/core';
import { DATA_MANAGEMENT } from 'app/app.providers';
import type { Dataset } from 'app/models/domain.models';
import type { TopicView } from 'app/models/topic-view.models';
import { Auth } from 'app/services/auth/auth.service';
import { InstallationDefaults } from 'app/services/installation-defaults/installation-defaults.service';
import { resolveIndicator } from 'app/util/indicator-selection';
import { selectSpatialLevel, spatialReplacementNotice } from 'app/util/spatial-selection';
import { EditorBlockPreview } from '../editorial/editor-block-preview.component';

/** Created by the overview's viewport defer, without a map instance or retained data cache. */
@Component({
  selector: 'app-topic-map-preview',
  imports: [EditorBlockPreview],
  template: `
    @if (loading()) {
      <!-- Same height as the loaded card: map, then level, indicator and source lines. -->
      <div class="loading-preview" role="status" aria-live="polite" aria-busy="true">
        <div class="shimmer" aria-hidden="true"></div>
        <div class="shimmer line level" aria-hidden="true"></div>
        <div class="shimmer line name" aria-hidden="true"></div>
        <div class="shimmer line origin" aria-hidden="true"></div>
        <p class="visually-hidden">Kartenvorschau wird geladen.</p>
      </div>
    } @else if (dataset()?.rows?.length === 0) {
      <p class="empty-preview">Keine Daten für die Kartenvorschau vorhanden.</p>
    } @else {
      <app-editor-block-preview
        block="map"
        [centeredMap]="true"
        [view]="view()"
        [dataset]="dataset()"
        [year]="year()"
        [status]="status()"
      />
    }
    @if (dataset(); as data) {
      @if (levelNotice(); as notice) {
        <p class="level-notice" role="status">{{ notice }}</p>
      }
      <p class="indicator">{{ data.indicator.name }}</p>
      <p class="source">
        Quelle {{ data.indicator.source || data.indicator.metadata?.source || 'nicht angegeben' }}
      </p>
    }
  `,
  styles: [
    `
      :host {
        display: block;
        min-height: 208px;
        overflow-wrap: anywhere;
      }
      p {
        margin: 6px 0 0;
        font-size: 14px;
        line-height: 1.4;
      }
      .loading-preview {
        /* Column flow keeps the line margins from collapsing. */
        display: flex;
        flex-direction: column;
        text-align: center;
        color: var(--text-muted);
      }
      .shimmer {
        height: 160px;
        border-radius: var(--radius-panel);
        background: linear-gradient(
          100deg,
          var(--border) 20%,
          var(--surface) 45%,
          var(--border) 70%
        );
        background-size: 220% 100%;
        animation: preview-shimmer 1.4s linear infinite;
      }
      /* Each bar sits centred in the line box of the text it stands for. */
      .shimmer.line {
        height: 12px;
        border-radius: 6px;
      }
      .shimmer.level {
        width: 40%;
        margin: 4.5px 0;
      }
      .shimmer.name {
        width: 85%;
        margin: 9.8px 0 3.8px;
      }
      .shimmer.origin {
        width: 60%;
        margin: 9.8px 0 3.8px;
      }
      @keyframes preview-shimmer {
        from {
          background-position: 100% 0;
        }
        to {
          background-position: -100% 0;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .shimmer {
          animation: none;
        }
      }
      .indicator {
        font-weight: 600;
      }
      .source {
        color: var(--text-muted);
      }
    `,
  ],
})
export class TopicMapPreview {
  readonly view = input.required<TopicView>();
  private readonly data = inject(DATA_MANAGEMENT);
  private readonly preference = inject(SpatialLevelPreference);
  private readonly defaults = inject(InstallationDefaults);
  private readonly auth = inject(Auth);
  protected readonly dataset = signal<Dataset | null>(null);
  protected readonly year = signal(0);
  protected readonly loading = signal(true);
  protected readonly status = signal('Kartenvorschau wird geladen.');
  protected readonly levelNotice = signal<string | null>(null);

  constructor() {
    effect((onCleanup) => {
      const view = this.view();
      const epoch = this.auth.accessEpoch();
      let active = true;
      onCleanup(() => {
        active = false;
      });
      const current = () => active && this.view() === view && this.auth.accessEpoch() === epoch;
      this.loading.set(true);
      this.dataset.set(null);
      this.levelNotice.set(null);
      this.status.set('Kartenvorschau wird geladen.');
      void this.load(view, current);
    });
  }

  private async load(view: TopicView, current: () => boolean) {
    try {
      if (!view.leadIndicator.trim() && !view.leadIndicatorId) throw new Error('No indicator');
      const indicators = await this.data.indicators();
      if (!current()) return;
      const indicator = resolveIndicator(indicators, view.leadIndicator, view.leadIndicatorId);
      if (!indicator) throw new Error('Unavailable indicator');
      const levels = await this.data.spatialLevels();
      if (!current()) return;
      const fallback = await this.defaults.spatialLevel();
      if (!current()) return;
      const remembered = this.preference.read();
      const level = selectSpatialLevel(levels, indicator, [
        remembered,
        view.spatialLevel,
        fallback,
      ]);
      const year =
        view.year && indicator.years.includes(view.year) ? view.year : indicator.years.at(-1);
      if (!level || !year) throw new Error('Unavailable level or year');
      const dataset = await this.data.dataset(indicator.id, level.id, year, true);
      if (!current()) return;
      this.year.set(year);
      this.dataset.set(dataset);
      this.levelNotice.set(
        spatialReplacementNotice(remembered === level.name ? null : view.spatialLevel, level)
      );
    } catch {
      if (current()) this.status.set('Kartenvorschau derzeit nicht verfügbar.');
    } finally {
      if (current()) this.loading.set(false);
    }
  }
}
