import { Component, input, output } from '@angular/core';
import type { Thresholds } from 'app/util/thresholds';

@Component({
  selector: 'app-rating-choice',
  template: `
    <fieldset>
      <legend>Bewertung</legend>
      <div class="segments">
        @for (choice of choices; track choice.value) {
          <label>
            <input
              type="radio"
              name="guenstig"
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
  styleUrl: './rating-choice.component.scss',
})
export class RatingChoice {
  readonly value = input.required<Thresholds['favourable']>();
  readonly selection = output<Thresholds['favourable']>();
  protected readonly choices = [
    { value: 'low', label: 'Niedrige Werte günstig' },
    { value: 'none', label: 'Neutral' },
    { value: 'high', label: 'Hohe Werte günstig' },
  ] as const;
}
