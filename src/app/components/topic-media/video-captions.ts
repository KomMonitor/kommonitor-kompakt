import { DOCUMENT, DestroyRef, Injectable, inject, signal } from '@angular/core';

@Injectable()
export class VideoCaptions {
  private readonly document = inject(DOCUMENT);
  private request?: AbortController;
  private objectUrl?: string;
  readonly source = signal<string | null>(null);
  readonly failed = signal(false);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.release());
  }

  prepare(address: string | null) {
    this.release();
    this.source.set(null);
    this.failed.set(false);
    if (!address) return;

    const url = new URL(address, this.document.baseURI);
    if (url.origin === this.document.location.origin) {
      this.source.set(address);
    } else {
      const request = new AbortController();
      this.request = request;
      void this.loadExternal(url, request.signal);
    }
  }

  private async loadExternal(url: URL, signal: AbortSignal) {
    try {
      // Setting crossorigin on the video would also require CORS from the video source.
      const response = await fetch(url, {
        mode: 'cors',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal,
      });
      if (!response.ok) throw new Error('WebVTT request failed');
      const file = await response.blob();
      if (signal.aborted) return;
      this.objectUrl = URL.createObjectURL(file);
      this.source.set(this.objectUrl);
    } catch {
      if (!signal.aborted) this.failed.set(true);
    }
  }

  private release() {
    this.request?.abort();
    this.request = undefined;
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = undefined;
    }
  }
}
