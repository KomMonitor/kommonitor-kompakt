import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { Auth } from 'app/services/auth/auth.service';
import type { CentralMediaReference } from 'app/models/topic-view.models';
import { CENTRAL_MEDIA_CLIENT } from 'app/services/view-store/editorial-media-client';

/** Owns one authenticated blob and its object URL for the lifetime of this display. */
@Component({
  selector: 'app-central-image',
  template: `
    @if (!failed() && source(); as url) {
      <img
        [class.thumbnail]="thumbnail()"
        [src]="url"
        [alt]="altText()"
        (error)="failed.set(true)"
      />
    }
    @if (!source() || failed()) {
      <p class="media-state" role="status">
        {{
          failed()
            ? 'Das zentrale Bild konnte nicht geladen werden.'
            : 'Das zentrale Bild wird geladen.'
        }}
      </p>
      <p>{{ altText() || 'Eine Textalternative ist noch nicht hinterlegt.' }}</p>
    }
  `,
  styles: [
    `
      :host {
        display: block;
        min-width: 0;
        overflow-wrap: anywhere;
      }
      img {
        display: block;
        max-width: 100%;
        max-height: 400px;
        object-fit: contain;
      }
      .media-state {
        color: var(--text-muted);
      }
      .thumbnail {
        max-height: 160px;
      }
    `,
  ],
})
export class CentralImage {
  readonly reference = input.required<CentralMediaReference>();
  readonly viewId = input.required<string>();
  readonly altText = input('');
  readonly thumbnail = input(false);
  private readonly client = inject(CENTRAL_MEDIA_CLIENT, { optional: true });
  protected readonly source = signal<string | null>(null);
  protected readonly failed = signal(false);
  private readonly key = computed(() =>
    JSON.stringify([this.viewId(), this.reference().mediaId, this.reference().contentType])
  );

  private readonly auth = inject(Auth);

  constructor() {
    effect((cleanup) => {
      this.auth.accessEpoch?.();
      const [viewId, mediaId, contentType] = JSON.parse(this.key()) as string[];
      let active = true;
      let url: string | null = null;
      this.source.set(null);
      this.failed.set(false);
      cleanup(() => {
        active = false;
        if (url) URL.revokeObjectURL(url);
      });
      if (!this.client) {
        this.failed.set(true);
        return;
      }
      void this.client
        .load(viewId, { kind: 'central', mediaId, contentType })
        .then((blob) => {
          if (!active) return;
          url = URL.createObjectURL(blob);
          this.source.set(url);
        })
        .catch(() => {
          if (active) this.failed.set(true);
        });
    });
  }
}
