import { Component, input, output } from '@angular/core';

@Component({
  selector: 'app-editor-step-navigation',
  template: `
    <nav class="ui-panel steps" aria-label="Bearbeitungsschritte">
      <ol>
        @for (title of steps(); track title; let index = $index) {
          <li>
            <button
              type="button"
              [attr.aria-current]="current() === index ? 'step' : null"
              [class.haupt]="current() === index"
              (click)="choose.emit(index)"
            >
              {{ index + 1 }}. {{ title }}
            </button>
          </li>
        }
      </ol>
    </nav>
  `,
  styles: `
    :host {
      display: block;
    }
    nav {
      padding: var(--editor-inset, 16px) var(--page-gutter, 16px);
      margin: 0 calc(-1 * var(--page-gutter, 16px)) 16px;
      border-inline: 0;
      border-radius: 0;
    }
    ol {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      grid-auto-rows: 1fr;
      list-style: none;
      padding: 0;
      margin: 0;
      gap: var(--editor-space, 8px);
    }
    li {
      display: grid;
      min-width: 0;
    }
    button {
      min-width: 0;
      width: 100%;
    }
    @media (max-width: 760px) {
      ol {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
  `,
})
export class EditorStepNavigation {
  readonly steps = input.required<readonly string[]>();
  readonly current = input.required<number>();
  readonly choose = output<number>();
}
