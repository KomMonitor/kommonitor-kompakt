import { Component } from '@angular/core';
import { INITIAL_RANKING_COUNT, SERIES_GEOMETRY } from 'app/util/data-view-geometry';

@Component({
  selector: 'app-map-structure',
  template: `
    <div class="map" aria-label="Kartenaufbau ohne Daten">
      <p class="level-single preview-slot">Raumebene des gewählten Indikators</p>
      <div class="indicator-choice">
        <div class="choice-summary">
          <strong>Indikator auf der Karte</strong>
          <span>Ausgewählte Datenquelle</span>
        </div>
      </div>
      <h3 class="preview-line block-subtitle">Name des Indikators</h3>
      <p class="reference preview-line">Raumebene und Datenstand</p>
      <div class="surface preview-map-surface">
        <span>Hier erscheint die räumliche Verteilung.</span>
      </div>
      <div class="legend map-legend-group">
        <div class="legend-block">
          <h4>Legende</h4>
          <ul class="legend-rows" aria-label="Platzhalter für die spätere Legende">
            @for (slot of legendSlots; track slot) {
              <li>
                <span class="field" aria-hidden="true"></span
                ><span class="spread">Wertebereich / Klasse</span><span class="count">Gebiete</span>
              </li>
            }
          </ul>
        </div>
      </div>
      <div class="map-data-tools">
        <p class="caveat preview-line">Hier wird die Einfärbung der Karte erklärt.</p>
        <p class="preview-disclosure">Karte als PNG speichern, sobald Daten vorliegen.</p>
      </div>
    </div>
  `,
  styleUrls: [
    '../map/map.component.scss',
    '../map-choices/map-choices.component.scss',
    '../map/map-support.component.scss',
    './data-structure-preview.component.scss',
  ],
})
export class MapStructurePreview {
  protected readonly legendSlots = [0, 1, 2, 3, 4];
}

@Component({
  selector: 'app-ranking-structure',
  template: `
    <div class="ranking" aria-label="Gebietsvergleich ohne Daten">
      <h3 class="preview-line block-subtitle">Name des Indikators</h3>
      <p class="reference preview-line">Raumebene, Datenstand und Einheit</p>
      <p class="selection-count preview-line">Gebiete mit verfügbaren Werten</p>
      <div class="bar" aria-hidden="true">
        @for (row of rows; track row) {
          <div class="row">
            <span class="name">Gebiet</span>
            <span class="track"></span>
            <span class="number-big">—</span>
          </div>
        }
      </div>
      <p class="preview-disclosure">Daten und Export</p>
    </div>
  `,
  styleUrls: ['../ranking/ranking.component.scss', './data-structure-preview.component.scss'],
})
export class RankingStructurePreview {
  protected readonly rows = Array.from({ length: INITIAL_RANKING_COUNT }, (_, index) => index);
}

@Component({
  selector: 'app-series-structure',
  template: `
    <div class="timeseries" aria-label="Zeitverlaufsaufbau ohne Daten">
      <h3 class="preview-line block-subtitle">Name des Indikators</h3>
      <p class="reference preview-line">Gebiet, Raumebene und Einheit</p>
      <svg
        class="figure"
        [attr.viewBox]="'0 0 ' + geometry.width + ' ' + geometry.height"
        aria-hidden="true"
      >
        <line
          [attr.x1]="geometry.padding.links"
          [attr.y1]="geometry.padding.high"
          [attr.x2]="geometry.padding.links"
          [attr.y2]="geometry.height - geometry.padding.low"
          class="axis"
        />
        <line
          [attr.x1]="geometry.padding.links"
          [attr.y1]="geometry.height - geometry.padding.low"
          [attr.x2]="geometry.width - geometry.padding.rechts"
          [attr.y2]="geometry.height - geometry.padding.low"
          class="axis"
        />
      </svg>
      <p class="preview-disclosure">Daten und Export</p>
    </div>
  `,
  styleUrls: ['../timeseries/timeseries.component.scss', './data-structure-preview.component.scss'],
})
export class SeriesStructurePreview {
  protected readonly geometry = SERIES_GEOMETRY;
}
