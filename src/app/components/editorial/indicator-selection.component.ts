import { Component, computed, input, output, signal, effect, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import type { Indicator, SpatialLevel, Topic } from 'app/models/domain.models';
import {
  indicatorTopicIds,
  indicatorUnavailableReason,
  resolveIndicator,
} from 'app/util/indicator-selection';
import { metadataDisplayText } from 'app/util/metadata-display';
import { metadataText } from 'app/services/data-management/indicator-metadata.adapter';
import { formatDate } from 'app/util/date-display';
import { IndicatorSearch } from './indicator-search.component';

export interface IndicatorSelection {
  key: string | number;
  name: string;
  id: string;
}

@Component({
  selector: 'app-indicator-selection',
  imports: [IndicatorSearch, NgTemplateOutlet],
  templateUrl: './indicator-selection.component.html',
  styleUrl: './indicator-selection.component.scss',
})
export class IndicatorSelectionPanel {
  private readonly search = viewChild(IndicatorSearch);
  focusSearch() {
    this.search()?.focusAndDismiss();
  }
  readonly topicField = input('');
  readonly spatialLevels = input<readonly SpatialLevel[]>();
  readonly spatialLevel = input<string>();
  readonly year = input<number>();
  readonly companionBlocked = input<string | null>(null);
  protected readonly allTopics = signal(false);
  protected readonly scope = computed(() =>
    this.topicField() ? indicatorTopicIds(this.topics(), this.topicField()) : null
  );
  protected readonly searchScope = computed(() => (this.allTopics() ? null : this.scope()));
  constructor() {
    effect(() => {
      this.topicField();
      this.resetKey();
      this.allTopics.set(false);
    });
  }
  readonly selections = input.required<readonly IndicatorSelection[]>();
  readonly leadSelectionKey = input<string | number | null>(null);
  protected readonly leadEntry = computed(() =>
    this.entries().find((entry) => entry.key === this.leadSelectionKey())
  );
  protected readonly companionEntries = computed(() =>
    this.entries().filter((entry) => entry.key !== this.leadSelectionKey())
  );
  readonly indicators = input.required<readonly Indicator[]>();
  readonly topics = input<readonly Topic[]>([]);
  readonly excludedIds = input<readonly string[]>([]);
  readonly error = input<string | null>(null);
  readonly resetKey = input(0);
  readonly selectionChange = output<Indicator | null>();
  readonly remove = output<number>();
  protected readonly entries = computed(() =>
    this.selections().map((selection, index) => {
      const indicator = resolveIndicator(
        this.indicators(),
        selection.name,
        selection.id || undefined
      );
      const metadata = indicator?.metadata;
      const fields = indicator
        ? [
            ['Beschreibung', metadata?.description],
            ['Was bedeuten hohe/niedrige Werte?', indicator.interpretation],
            ['Berechnung', metadata?.method ?? indicator.method],
            ['Datengrundlage', metadata?.basis],
            ['Quelle', metadata?.source ?? indicator.source],
            ['Aktualisierung', metadata?.update],
            ['Hinweise', metadata?.notes],
            ['Raumebenen', indicator.spatialLevels.join(', ')],
            [
              'Stichtage der Quelle',
              indicator.applicableDates?.map((date) => formatDate(date)).join(', '),
            ],
            [
              'Klassen der Quelle',
              indicator.categories
                ?.map((category) => `${category.value} = ${category.label}`)
                .join('; '),
            ],
            ['Verfügbare Jahre', [...indicator.years].sort((a, b) => a - b).join(', ')],
          ].flatMap(([label, value]) => {
            const display = metadataDisplayText(metadataText(value));
            const text =
              label === 'Aktualisierung'
                ? display
                    .split('\n')
                    .map((line) => formatDate(line))
                    .join('\n')
                : display;
            return text ? [{ label, text }] : [];
          })
        : [];
      return {
        ...selection,
        index,
        indicator,
        fields,
        unavailable: indicator
          ? indicatorUnavailableReason(
              indicator,
              this.spatialLevels(),
              this.spatialLevel(),
              this.year()
            )
          : null,
        outsideTopic: indicator && this.scope() && !this.scope()!.has(indicator.topicId ?? ''),
        topic: this.topicPaths().get(indicator?.topicId ?? ''),
      };
    })
  );
  private readonly topicPaths = computed(() => {
    const paths = new Map<string, string>();
    const visit = (topics: readonly Topic[], parents: string[]) => {
      for (const topic of topics) {
        const path = [...parents, topic.name];
        if (topic.resource === 'indicator') paths.set(topic.id, path.join(' / '));
        visit(topic.children, path);
      }
    };
    visit(this.topics(), []);
    return paths;
  });
}
