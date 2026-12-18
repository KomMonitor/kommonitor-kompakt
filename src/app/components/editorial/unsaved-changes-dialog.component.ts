import {
  afterNextRender,
  Component,
  ElementRef,
  inject,
  input,
  OnDestroy,
  output,
  viewChild,
} from '@angular/core';

@Component({
  selector: 'app-unsaved-changes-dialog',
  template: `
    <dialog
      #dialog
      aria-labelledby="leave-title"
      aria-describedby="leave-description"
      tabindex="-1"
      (cancel)="cancel($event)"
      (click)="backdrop($event)"
      (keydown)="keepFocus($event)"
    >
      <button
        type="button"
        class="icon-button close"
        aria-label="Dialog schließen"
        (click)="decide('stay')"
      >
        <svg
          aria-hidden="true"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
        >
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
      <h2 id="leave-title">
        {{
          publicationVisibility()
            ? 'Ansicht veröffentlichen?'
            : removalLabel()
              ? removalLabel() + ' entfernen?'
              : 'Ungespeicherte Änderungen'
        }}
      </h2>
      <p id="leave-description">
        @if (publicationVisibility()) {
          Ich habe den aktuellen Inhalt fachlich geprüft und gebe ihn für
          {{ publicationVisibility() }} frei. Das Prüfdatum wird bei erfolgreicher Veröffentlichung
          automatisch gesetzt.
        } @else if (removalLabel()) {
          Der Block wird aus der Seite entfernt. Seine Inhalte bleiben erhalten. Sie können ihn
          unter Hinzufügen wiederherstellen.
        } @else {
          Möchten Sie Ihre Änderungen vor dem Verlassen als Entwurf speichern oder verwerfen?
        }
      </p>
      <p class="tools">
        @if (publicationVisibility()) {
          <button type="button" data-cancel-removal (click)="decide('stay')">Abbrechen</button>
          <button type="button" class="haupt" (click)="decide('save')">
            Jetzt veröffentlichen
          </button>
        } @else if (removalLabel()) {
          <button type="button" data-cancel-removal (click)="decide('stay')">Abbrechen</button>
          <button type="button" class="gefahr" (click)="decide('discard')">Entfernen</button>
        } @else {
          <button type="button" class="haupt" (click)="decide('save')">Speichern</button>
          <button type="button" class="gefahr" (click)="decide('discard')">Verwerfen</button>
        }
      </p>
    </dialog>
  `,
  styles: `
    dialog {
      box-sizing: border-box;
      width: min(30rem, calc(100vw - 2rem));
      max-height: calc(100dvh - 2rem);
      overflow: auto;
      padding: 1.5rem;
      border: 1px solid var(--border, #d1d5db);
      border-radius: var(--radius, 0.5rem);
      color: var(--text, #1f2937);
      background: var(--surface, #fff);
    }
    dialog::backdrop {
      background: rgb(0 0 0 / 40%);
    }
    h2 {
      margin: 0 2rem 1rem 0;
      font-size: 1.25rem;
    }
    p {
      line-height: 1.5;
    }
    .close {
      position: absolute;
      right: 0.75rem;
      top: 0.75rem;
    }
    .tools {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 0.75rem;
      margin-bottom: 0;
    }
  `,
})
export class UnsavedChangesDialog implements OnDestroy {
  readonly removalLabel = input('');
  readonly publicationVisibility = input('');
  readonly decision = output<'save' | 'discard' | 'stay'>();
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly previousFocus = inject(ElementRef).nativeElement.ownerDocument
    .activeElement as HTMLElement | null;
  private decided = false;

  constructor() {
    afterNextRender(() => {
      this.dialog().nativeElement.showModal();
      if (this.removalLabel() || this.publicationVisibility())
        this.dialog()
          .nativeElement.querySelector<HTMLButtonElement>('[data-cancel-removal]')
          ?.focus();
    });
  }

  protected cancel(event: Event) {
    event.preventDefault();
    this.decide('stay');
  }

  protected keepFocus(event: KeyboardEvent) {
    if (event.key !== 'Tab') return;
    const dialog = this.dialog().nativeElement;
    const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
    const first = buttons[0];
    const last = buttons.at(-1);
    if (!first || !last) return;
    const active = dialog.ownerDocument.activeElement;
    if (event.shiftKey && (active === first || active === dialog)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || active === dialog)) {
      event.preventDefault();
      first.focus();
    }
  }

  protected backdrop(event: MouseEvent) {
    const dialog = this.dialog().nativeElement;
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (
      event.clientX < bounds.left ||
      event.clientX > bounds.right ||
      event.clientY < bounds.top ||
      event.clientY > bounds.bottom
    )
      this.decide('stay');
  }

  protected decide(choice: 'save' | 'discard' | 'stay') {
    if (this.decided) return;
    this.decided = true;
    this.dialog().nativeElement.close();
    this.decision.emit(choice);
  }

  ngOnDestroy() {
    if (this.dialog().nativeElement.open) this.dialog().nativeElement.close();
    if (this.previousFocus?.isConnected) this.previousFocus.focus();
  }
}
