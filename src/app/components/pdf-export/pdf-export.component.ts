import { DesignContext } from 'app/services/organization-design/design-context.service';
import { VIEW_EXPORT_AUTHORIZATION } from 'app/services/view-store/published-view-store';
import { Auth } from 'app/services/auth/auth.service';
import { Component, ElementRef, inject, input, OnDestroy, signal } from '@angular/core';
import { bounded } from 'app/util/image-export';
import { createPdf, downloadPdf } from 'app/util/pdf-export';

@Component({
  selector: 'app-pdf-export',
  template: `
    <button type="button" [attr.aria-disabled]="pending()" (click)="prepare()">
      {{ pending() ? 'PDF wird erstellt' : 'PDF herunterladen' }}
    </button>
    <span role="status" aria-live="polite">{{
      pending() ? 'PDF wird lokal erstellt.' : status()
    }}</span>
    <p role="alert">{{ error() }}</p>
  `,
  styles: `
    :host {
      display: inline-block;
    }
    span {
      margin-left: 0.6rem;
      font-size: 0.85rem;
    }
    p[role='alert'] {
      color: var(--poor);
      margin: 0.4rem 0;
    }
    p:empty {
      display: none;
    }
  `,
})
export class PdfExport implements OnDestroy {
  private readonly providedAuthorize = inject(VIEW_EXPORT_AUTHORIZATION, { optional: true });
  private readonly auth = inject(Auth);
  private readonly designs = inject(DesignContext);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly source = input.required<HTMLElement>();
  readonly state = input.required<() => unknown>();
  readonly notes = input<readonly string[]>([]);
  /** An external control uses the source view's same authorization boundary. */
  readonly authorize = input<(() => Promise<void>) | null>(null);
  protected readonly pending = signal(false);
  protected readonly error = signal('');
  protected readonly status = signal('');
  private observer?: MutationObserver;
  private generation = 0;
  private destroyed = false;

  protected async prepare(): Promise<void> {
    if (this.pending()) return;
    this.discard();
    const generation = ++this.generation;
    const root = this.source();
    const state = this.state()();
    const accessEpoch = this.auth.accessEpoch();
    const design = this.designs.forElement(root);
    let dirty = false;
    const relevant = (records: MutationRecord[]) =>
      records.some((record) => {
        const target =
          record.target instanceof Element ? record.target : record.target.parentElement;
        if (
          record.type === 'attributes' &&
          record.attributeName === 'style' &&
          target instanceof HTMLImageElement &&
          target.matches('app-map .surface img.leaflet-tile')
        ) {
          // mapImage draws loaded tiles at full opacity. Leaflet's arrival fade changes
          // no captured pixels; placement, size, source and every other style stay guarded.
          const before = document.createElement('img').style;
          const after = document.createElement('img').style;
          before.cssText = record.oldValue ?? '';
          after.cssText = target.style.cssText;
          before.removeProperty('opacity');
          after.removeProperty('opacity');
          if (before.cssText === after.cssText) return false;
        }
        return (
          !target ||
          (!this.element.nativeElement.contains(target) &&
            !target.closest('app-image-export') &&
            // mapImage captures tiles and overlay SVGs, never these transient UI panes.
            !target.closest(
              'app-map .surface .leaflet-tooltip-pane, app-map .surface .leaflet-popup-pane'
            ))
        );
      });
    const current = () => {
      if (this.observer && relevant(this.observer.takeRecords())) dirty = true;
      return (
        !dirty &&
        accessEpoch === this.auth.accessEpoch() &&
        design === this.designs.forElement(root) &&
        !this.destroyed &&
        generation === this.generation &&
        this.state()() === state
      );
    };
    this.observer = new MutationObserver((records) => {
      if (relevant(records)) dirty = true;
    });
    this.observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeOldValue: true,
    });
    this.pending.set(true);
    this.error.set('');
    this.status.set('');
    try {
      const authorize = this.authorize() ?? this.providedAuthorize;
      if (authorize) await authorize();
      if (!current())
        throw new Error(
          'Die Zugriffsrechte oder die Ansicht wurden geändert. Bitte erneut öffnen.'
        );
      const blob = await bounded(
        createPdf(root, current, this.notes(), design),
        15000,
        'Die PDF-Erstellung dauert zu lange. Bitte erneut versuchen.'
      );
      if (!current())
        throw new Error('Die Darstellung wurde geändert. Bitte die PDF erneut herunterladen.');
      if (authorize) await authorize();
      if (!current())
        throw new Error(
          'Die Zugriffsrechte oder die Ansicht wurden geändert. Bitte erneut öffnen.'
        );
      downloadPdf(blob, root.querySelector('h1')?.textContent || 'Themenansicht');
      this.status.set('PDF erstellt. Der Download wurde gestartet.');
    } catch (error) {
      if (!this.destroyed)
        this.error.set(
          error instanceof Error
            ? error.message
            : 'Die PDF konnte nicht erstellt werden. Bitte erneut versuchen.'
        );
    } finally {
      if (generation === this.generation) this.discard();
      if (!this.destroyed) this.pending.set(false);
    }
  }

  private discard(): void {
    this.generation++;
    this.observer?.disconnect();
    this.observer = undefined;
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.discard();
  }
}
