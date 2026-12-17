import { Component, computed, ElementRef, input, viewChildren } from '@angular/core';
import type { Indicator } from 'app/models/domain.models';
import { indicatorFields } from 'app/util/indicator-fields';

@Component({
  selector: 'app-indicator-metadata',
  templateUrl: './indicator-metadata.component.html',
  styleUrl: './indicator-metadata.component.scss',
})
export class IndicatorMetadataView {
  readonly indicators = input.required<readonly Indicator[]>();
  private readonly sections = viewChildren<ElementRef<HTMLDetailsElement>>('metadataSection');

  protected readonly entries = computed(() => this.indicators().map(indicatorFields));
  /** Open and focus the chosen indicator, including names containing CSS metacharacters. */
  focusIndicator(id: string): void {
    const section = this.sections().find((ref) => ref.nativeElement.dataset['indicatorId'] === id);
    if (!section) return;
    const element = section.nativeElement;
    element.open = true;
    element.querySelector('summary')?.focus();
    element.scrollIntoView({ block: 'start' });
  }
}
