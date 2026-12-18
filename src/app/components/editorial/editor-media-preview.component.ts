import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import type { Media } from 'app/models/topic-view.models';
import { mediaUrl } from 'app/util/media-url';
import { VideoCaptions } from '../topic-media/video-captions';

/** Remote requests require a deliberate preview action. */
@Component({
  selector: 'app-editor-media-preview',
  providers: [VideoCaptions],
  template: `
    @if (localImage(); as image) {
      <img
        [src]="image"
        [alt]="media().altText || 'Vorschau der ausgewählten Bilddatei'"
        (error)="failed.set(true)"
      />
    } @else if (source(); as url) {
      @if (!active()) {
        <button type="button" (click)="load()">Vorschau laden</button>
        <p>Die Vorschau verbindet Ihren Browser mit der angegebenen Quelle.</p>
      } @else {
        @switch (media().kind ?? 'image') {
          @case ('external') {
            <iframe
              [src]="frameSource()"
              title="Vorschau des weiterführenden Links"
              sandbox="allow-scripts"
              referrerpolicy="no-referrer"
              (error)="failed.set(true)"
            ></iframe>
            <p>Manche Seiten erlauben keine eingebettete Vorschau. Öffnen Sie dann die Quelle.</p>
          }
          @case ('video') {
            <video
              [src]="url"
              controls
              preload="metadata"
              aria-label="Videovorschau"
              (error)="failed.set(true)"
            >
              @if (captionTrack.source(); as track) {
                <track
                  [src]="track"
                  kind="captions"
                  srclang="de"
                  label="Deutsch"
                  default
                  (error)="captionTrack.failed.set(true)"
                />
              }
            </video>
            @if (captionTrack.failed()) {
              <p role="status">
                Die Untertitel sind nicht verfügbar. Prüfen Sie die Untertiteladresse.
              </p>
            }
          }
          @default {
            <img [src]="url" [alt]="media().altText" (error)="failed.set(true)" />
          }
        }
      }
      <p>
        <a [href]="url" target="_blank" rel="noopener noreferrer">Quelle in neuem Fenster öffnen</a>
      </p>
    }
    @if (failed()) {
      <p role="status">Die Vorschau ist nicht verfügbar. Prüfen Sie Quelle und Dateiformat.</p>
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    img,
    video,
    iframe {
      display: block;
      width: 100%;
      max-height: 20rem;
      object-fit: contain;
    }
    iframe {
      height: 20rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
    }
    p {
      font-size: 0.875rem;
      line-height: 1.5;
    }
  `,
})
export class EditorMediaPreview {
  readonly media = input.required<Media>();
  readonly localImage = input<string | null>(null);
  protected readonly captionTrack = inject(VideoCaptions);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly loaded = signal('');
  protected readonly failed = signal(false);
  protected readonly source = computed(() => mediaUrl(this.media().source));
  protected readonly captions = computed(() => mediaUrl(this.media().captionsFile));
  private readonly key = computed(() =>
    JSON.stringify([this.media().kind, this.source(), this.captions()])
  );
  protected readonly active = computed(() => this.loaded() === this.key());
  protected readonly frameSource = computed(() => {
    const source = this.source();
    // SafeResourceUrl is created only after explicit consent for this exact validated source.
    return this.active() && source ? this.sanitizer.bypassSecurityTrustResourceUrl(source) : null;
  });
  constructor() {
    effect(() => {
      this.key();
      this.localImage();
      this.loaded.set('');
      this.failed.set(false);
      this.captionTrack.prepare(null);
    });
  }
  protected load() {
    if (!this.source()) return;
    this.failed.set(false);
    this.loaded.set(this.key());
    this.captionTrack.prepare(this.media().kind === 'video' ? this.captions() : null);
  }
}
