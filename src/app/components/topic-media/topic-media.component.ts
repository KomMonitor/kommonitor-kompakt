import { Component, Input, OnChanges, inject } from '@angular/core';
import type { Media } from 'app/models/topic-view.models';
import { mediaUrl } from 'app/util/media-url';
import { CentralImage } from './central-image.component';
import { VideoCaptions } from './video-captions';

/** Owns playback failures and the URL boundary for every viewer and preview. */
@Component({
  selector: 'app-topic-media',
  imports: [CentralImage],
  providers: [VideoCaptions],
  templateUrl: './topic-media.component.html',
  styleUrl: './topic-media.component.scss',
})
export class TopicMedia implements OnChanges {
  @Input({ required: true }) media!: Media;
  @Input() viewId = '';
  protected readonly captionTrack = inject(VideoCaptions);
  protected source: string | null = null;
  protected captions: string | null = null;
  protected failed = false;
  protected sessions: string[] = [];

  ngOnChanges() {
    const key = JSON.stringify([
      this.media.kind,
      this.media.source,
      this.media.captionsFile,
      !!this.media.media,
    ]);
    if (this.sessions[0] === key) return;
    this.source = mediaUrl(this.media.source);
    this.captions = mediaUrl(this.media.captionsFile);
    this.failed = false;
    this.captionTrack.prepare(
      this.source && this.media.kind === 'video' && !this.media.media ? this.captions : null
    );
    // Recreate native playback and track state when addresses change, including after failure.
    this.sessions = [key];
  }
}
