import { Component, ElementRef, input, viewChild } from '@angular/core';
import type { Indicator } from 'app/models/domain.models';
import { IndicatorMetadataView } from 'app/components/indicator-metadata/indicator-metadata.component';

/** One row of the data basis table, derived by the topic view. */
export interface DataBasisRow {
  id: string;
  role: string;
  name: string;
  unit: string;
  spatialLevel: string;
  year: number | string;
  period: string;
  areas: string;
  interpretation?: string;
}

/**
 * Data sources at the bottom of the topic view.
 *
 * This component owns its styles. PDF export and tests locate the section by its
 * data-basis class.
 */
@Component({
  selector: 'app-data-basis',
  imports: [IndicatorMetadataView],
  templateUrl: './data-basis.component.html',
  styleUrl: './data-basis.component.scss',
})
export class DataBasis {
  readonly rows = input.required<readonly DataBasisRow[]>();
  readonly indicators = input.required<readonly Indicator[]>();

  private readonly details = viewChild.required<ElementRef<HTMLDetailsElement>>('datengrundlage');
  private readonly metadata = viewChild(IndicatorMetadataView);

  /** Expand the data sources and focus the indicator or summary. */
  show(indicatorId: string | undefined): void {
    const el = this.details().nativeElement;
    el.open = true;
    const metadata = this.metadata();
    if (indicatorId && metadata) {
      metadata.focusIndicator(indicatorId);
    } else {
      el.querySelector('summary')?.focus();
      el.scrollIntoView({ block: 'start' });
    }
  }
}
