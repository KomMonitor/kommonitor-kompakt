import { Component, computed, input, output } from '@angular/core';
import type { Indicator } from 'app/models/domain.models';
import { indicatorFields } from 'app/util/indicator-fields';

@Component({
  selector: 'app-info-hint',
  template: `
    @if (metadata(); as entry) {
      @if (entry.fields.length) {
        <button
          type="button"
          class="trigger"
          [attr.popovertarget]="popoverId"
          [attr.aria-label]="'Metadaten zu ' + entry.name"
        >
          <span aria-hidden="true">i</span>
        </button>
        <div popover="auto" [id]="popoverId" class="metadata-card">
          <strong>{{ entry.name }}</strong>
          <dl>
            @for (field of summary(); track field.key) {
              <dt>{{ field.key === 'update' ? 'Stand der Aktualisierung' : field.label }}</dt>
              <dd>{{ field.text }}</dd>
            }
          </dl>
          @if (!inlineDetails()) {
            <button
              type="button"
              [attr.popovertarget]="popoverId"
              popovertargetaction="hide"
              (click)="showAll.emit(entry.id)"
            >
              Alle Metadaten
            </button>
          }
        </div>
      }
    }
  `,
  styles: `
    .trigger {
      display: inline-grid;
      place-items: center;
      width: 48px;
      height: 48px;
      min-width: 48px;
      min-height: 48px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--kommonitor-text);
      font:
        bold 1rem Georgia,
        serif;
      cursor: pointer;
    }
    .trigger > span {
      display: grid;
      place-items: center;
      width: 1.5rem;
      aspect-ratio: 1;
      box-sizing: border-box;
      border: 1px solid currentColor;
      border-radius: 50%;
    }
    .metadata-card {
      box-sizing: border-box;
      width: min(28rem, calc(100vw - 2rem));
      max-height: min(26rem, 75vh);
      overflow: auto;
      padding: 1rem;
      color: var(--text);
      background: var(--surface);
      border: 1px solid var(--border-strong);
      border-radius: var(--radius);
      box-shadow: 0 4px 20px rgb(0 0 0 / 16%);
      overflow-wrap: anywhere;
      font-size: 1rem;
    }
    @supports (position-area: bottom) {
      .metadata-card {
        position-area: bottom span-right;
        position-try-fallbacks:
          flip-block,
          flip-inline,
          flip-block flip-inline;
        margin: 0.3rem 0;
      }
    }
    dt {
      font-weight: 600;
    }
    dd {
      margin: 0 0 0.5rem;
      white-space: pre-line;
    }
  `,
})
export class InfoHint {
  private static nextId = 0;
  protected readonly popoverId = 'indicator-info-' + InfoHint.nextId++;
  readonly indicator = input<Indicator>();
  readonly inlineDetails = input(false);
  readonly showAll = output<string>();
  protected readonly metadata = computed(() => {
    const indicator = this.indicator();
    return indicator && indicatorFields(indicator);
  });
  protected readonly summary = computed(() => {
    const fields = this.metadata()?.fields ?? [];
    if (this.inlineDetails()) return fields;
    const summary = fields.filter(({ key }) => ['description', 'source', 'update'].includes(key));
    return summary.length ? summary : fields.slice(0, 1);
  });
}
