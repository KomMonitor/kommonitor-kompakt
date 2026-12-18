import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgTemplateOutlet } from '@angular/common';
import { TopicView as Darstellung } from 'app/components/topic-view/topic-view.component';
import { VIEW_STORE, EDITORIAL_VIEW_STORE, DATA_MANAGEMENT } from 'app/app.providers';
import type { TopicView } from 'app/models/topic-view.models';
import { Auth } from 'app/services/auth/auth.service';
import { CENTRAL_MEDIA_CLIENT } from 'app/services/view-store/editorial-media-client';
import { PublishedViewStore } from 'app/services/view-store/published-view-store';
import { ViewContractError } from 'app/models/topic-view.contract';

/**
 * Page for a single topic view.
 *
 * The URL provides the view ID so that shared links, bookmarks, reloads, and browser
 * history work.
 */
@Component({
  selector: 'app-view-page',
  providers: [
    {
      provide: CENTRAL_MEDIA_CLIENT,
      useFactory: () => {
        const store = inject(VIEW_STORE);
        return store instanceof PublishedViewStore ? store : null;
      },
    },
  ],
  host: { '(window:focus)': 'refreshVisible()', '(document:visibilitychange)': 'refreshVisible()' },
  imports: [Darstellung, RouterLink, NgTemplateOutlet],
  templateUrl: './view-page.component.html',
  styleUrls: ['./view-page.component.scss'],
})
export class ViewPage {
  /** Bound to the :id route parameter by withComponentInputBinding. */
  readonly id = input.required<string>();

  protected readonly data = inject(DATA_MANAGEMENT);
  private readonly store = inject(VIEW_STORE);
  private readonly editorial = inject(EDITORIAL_VIEW_STORE);
  protected readonly editable = signal(false);

  protected readonly all = signal<TopicView[] | null>(null);
  protected readonly loadError = signal<string | null>(null);

  protected readonly view = computed(() =>
    this.all()?.find((a) => a.id === this.id() && a.published !== false)
  );

  private readonly auth = inject(Auth);
  private generation = 0;
  private loadInFlight = false;

  constructor() {
    effect((cleanup) => {
      this.id();
      this.auth.accessEpoch();
      this.auth.canEdit?.();
      this.editable.set(false);
      this.all.set(null);
      this.loadError.set(null);
      this.loadInFlight = false;
      untracked(() => void this.reload());
      cleanup(() => {
        this.generation++;
      });
    });
  }

  protected readonly authorizeExport = async (): Promise<void> => {
    const input = this.view();
    const generation = this.generation;
    const epoch = this.auth.accessEpoch();
    if (!input) throw new Error('Die Themenansicht ist nicht verfügbar.');
    if (!this.store.get) return;
    try {
      const current = await this.store.get(input.id);
      if (
        generation !== this.generation ||
        epoch !== this.auth.accessEpoch() ||
        !current ||
        JSON.stringify(current) !== JSON.stringify(input)
      ) {
        if (generation === this.generation) this.all.set(current ? [current] : []);
        throw new Error();
      }
    } catch {
      if (generation === this.generation) this.all.set([]);
      throw new Error(
        'Die Themenansicht ist nicht mehr unverändert verfügbar. Öffnen Sie sie erneut, bevor Sie exportieren.'
      );
    }
  };

  protected refreshVisible(): void {
    if (document.visibilityState !== 'hidden') void this.reload();
  }

  protected async reload(): Promise<void> {
    if (this.loadInFlight) return;
    this.loadInFlight = true;
    const generation = ++this.generation;
    const epoch = this.auth.accessEpoch();
    const id = this.id();
    try {
      const views = this.store.get
        ? [await this.store.get(id)].filter((view): view is TopicView => view !== null)
        : await this.store.all();
      if (generation !== this.generation || epoch !== this.auth.accessEpoch() || id !== this.id())
        return;
      // An unchanged DTO must not restart the child's data and map effects.
      if (JSON.stringify(views) !== JSON.stringify(this.all())) this.all.set(views);
      this.loadError.set(null);
      if (this.auth.canEdit?.() && views.length) {
        let permitted = !this.editorial;
        if (this.editorial) {
          try {
            await this.editorial.get(id);
            permitted = true;
          } catch {
            permitted = false;
          }
        }
        if (generation === this.generation && epoch === this.auth.accessEpoch() && id === this.id())
          this.editable.set(permitted);
      } else this.editable.set(false);
    } catch (error) {
      if (generation === this.generation && epoch === this.auth.accessEpoch() && id === this.id()) {
        this.all.set([]);
        this.editable.set(false);
        this.loadError.set(
          error instanceof ViewContractError
            ? error.message
            : 'Die Themenansicht ist derzeit nicht verfügbar. Bitte versuchen Sie es erneut oder melden Sie sich mit einem berechtigten Zugang an.'
        );
      }
    } finally {
      if (generation === this.generation) this.loadInFlight = false;
    }
  }
}
