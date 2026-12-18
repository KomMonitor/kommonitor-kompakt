import { Component, input, output } from '@angular/core';

@Component({
  selector: 'app-visibility-choice',
  template: `
    <fieldset [disabled]="disabled()" aria-describedby="visibility-help">
      <legend>Sichtbarkeit</legend>
      <p id="visibility-help">
        Organisation erfordert eine Anmeldung mit Berechtigung für die Eigentümerorganisation.
        Öffentlich ist ohne Anmeldung sichtbar. Eine geänderte Sichtbarkeit gilt erst nach dem
        Veröffentlichen.
      </p>
      <div class="segments">
        @for (choice of choices; track choice.value) {
          <label>
            <input
              type="radio"
              name="sichtbarkeit"
              [value]="choice.value"
              [checked]="value() === choice.value"
              (change)="selection.emit(choice.value)"
            />
            <span>{{ choice.label }}</span>
          </label>
        }
      </div>
    </fieldset>
  `,
  styleUrl: './visibility-choice.component.scss',
})
export class VisibilityChoice {
  readonly value = input.required<boolean>();
  readonly disabled = input(false);
  readonly selection = output<boolean>();
  protected readonly choices = [
    { value: false, label: 'Organisation' },
    { value: true, label: 'Öffentlich' },
  ] as const;
}
