import { DesignContext } from 'app/services/organization-design/design-context.service';
import { VIEW_EXPORT_AUTHORIZATION } from 'app/services/view-store/published-view-store';
import { Auth } from 'app/services/auth/auth.service';
import { Component, inject, input, signal, OnDestroy, ElementRef } from '@angular/core';
import { bounded, downloadPng, pngBlob } from 'app/util/image-export';

@Component({
  selector: 'app-image-export',
  template: `
    <button type="button" [attr.aria-disabled]="pending()" (click)="save()">
      {{ pending() ? 'Bild wird erstellt' : error() ? label() + ' - Erneut versuchen' : label() }}
    </button>
    <span role="status">{{
      pending() ? 'Bild wird erstellt.' : done() ? 'PNG wurde erstellt.' : ''
    }}</span>
    <p role="alert">{{ error() }}</p>
  `,
  styles: `
    :host {
      display: block;
      margin-top: 1rem;
    }
    span {
      margin-left: 0.6rem;
      font-size: 0.85rem;
      color: var(--text-muted);
    }
    p {
      color: var(--poor);
      margin: 0.4rem 0 0;
    }
    p:empty {
      display: none;
    }
  `,
})
export class ImageExport implements OnDestroy {
  private readonly authorize = inject(VIEW_EXPORT_AUTHORIZATION, { optional: true });
  private readonly auth = inject(Auth);
  private readonly designs = inject(DesignContext);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly label = input.required<string>();
  readonly state = input.required<() => unknown>();
  readonly capture = input.required<(current: () => boolean) => Promise<HTMLCanvasElement>>();
  protected readonly pending = signal(false);
  protected readonly error = signal('');
  protected readonly done = signal(false);
  private destroyed = false;

  protected async save(): Promise<void> {
    if (this.pending()) return;
    const before = this.state()();
    const accessEpoch = this.auth.accessEpoch();
    const design = this.designs.forElement(this.element.nativeElement);
    let active = true;
    const current = () =>
      active &&
      accessEpoch === this.auth.accessEpoch() &&
      design === this.designs.forElement(this.element.nativeElement) &&
      !this.destroyed &&
      this.state()() === before;
    this.pending.set(true);
    this.error.set('');
    this.done.set(false);
    try {
      if (this.authorize) await this.authorize();
      if (!current())
        throw new Error(
          'Die Zugriffsrechte oder die Ansicht wurden geändert. Bitte erneut öffnen.'
        );
      const canvas = await bounded(
        this.capture()(current),
        15000,
        'Die Bilderstellung dauert zu lange. Bitte erneut versuchen.'
      );
      const blob = await pngBlob(canvas);
      if (!current()) throw new Error('Die Darstellung wurde geändert. Bitte erneut exportieren.');
      if (this.authorize) await this.authorize();
      if (!current())
        throw new Error(
          'Die Zugriffsrechte oder die Ansicht wurden geändert. Bitte erneut öffnen.'
        );
      downloadPng(blob);
      this.done.set(true);
    } catch (error) {
      this.error.set(
        error instanceof Error
          ? error.message
          : 'Das Bild konnte nicht erstellt werden. Bitte erneut versuchen.'
      );
    } finally {
      active = false;
      this.pending.set(false);
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
  }
}
