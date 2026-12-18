import { Component, input, output } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import type { SpatialLevel } from 'app/models/domain.models';

/** One indicator the reader may draw on the map; null id is the lead indicator. */
export interface MapChoice {
  id: string | null;
  name: string;
  lead: boolean;
}

/**
 * Spatial unit and indicator selectors above the map.
 *
 * This component owns its styles. The topic view handles the selection.
 */
@Component({
  selector: 'app-map-choices',
  imports: [NgTemplateOutlet],
  templateUrl: './map-choices.component.html',
  styleUrl: './map-choices.component.scss',
})
export class MapChoices {
  readonly compact = input(false);
  readonly controls = input<'all' | 'levels' | 'indicators'>('all');
  readonly indicatorExpanded = input(false);
  readonly indicatorExpandedChange = output<boolean>();
  readonly levels = input.required<readonly SpatialLevel[]>();
  readonly currentLevel = input<string | undefined>();
  readonly choices = input.required<readonly MapChoice[]>();
  readonly shownId = input<string | null>(null);

  readonly levelChange = output<string>();
  readonly indicatorChange = output<string | null>();
}
