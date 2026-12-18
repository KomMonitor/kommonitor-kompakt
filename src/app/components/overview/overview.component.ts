import { indicatorTopicFields } from 'app/util/topic-fields';
import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Auth } from 'app/services/auth/auth.service';
import { RouterLink } from '@angular/router';
import { DATA_MANAGEMENT, VIEW_STORE } from 'app/app.providers';
import type { Indicator, Topic } from 'app/models/domain.models';
import type { TopicView } from 'app/models/topic-view.models';
import {
  byTopicField,
  facetsOf,
  matching,
  topicFieldFacets,
  topicFieldResolver,
  withFacets,
  withSelected,
  withTopicFields,
} from 'app/components/overview/grouping';
import { TopicMapPreview } from './topic-map-preview.component';

type FacetGroup = 'topic' | 'cohort' | 'situation';

/**
 * The home page shows all published topic views as tiles.
 *
 * Each tile opens its view directly. Drafts are available in the editor.
 */
@Component({
  selector: 'app-overview',
  host: {
    '(window:focus)': 'refreshVisible()',
    '(document:visibilitychange)': 'refreshVisible()',
    '(document:click)': 'closeOnOutsideClick($event)',
    '(document:keydown.escape)': 'closeOnEscape($event)',
  },
  imports: [RouterLink, TopicMapPreview],
  templateUrl: './overview.component.html',
  styleUrls: ['./overview.component.scss'],
})
export class Overview {
  private readonly store = inject(VIEW_STORE);
  private readonly data = inject(DATA_MANAGEMENT);

  /** KomMonitor's topic tree and indicators determine the topics of the views. */
  private readonly topics = signal<Topic[]>([]);
  private readonly indicators = signal<Indicator[]>([]);

  protected readonly all = signal<TopicView[]>([]);
  protected readonly suche = signal('');
  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');
  private readonly retryButton = viewChild<ElementRef<HTMLButtonElement>>('retryButton');
  private loadInFlight = false;
  private loadGeneration = 0;
  protected readonly auth = inject(Auth);

  constructor() {
    effect((cleanup) => {
      this.auth.accessEpoch();
      this.all.set([]);
      this.loading.set(true);
      this.loadInFlight = false;
      untracked(() => void this.loadCatalog());
      cleanup(() => {
        this.loadGeneration++;
      });
    });
  }

  /** Each attempt reads the store afresh and handles synchronous and asynchronous failures. */
  protected refreshVisible(): void {
    if (document.visibilityState !== 'hidden') void this.loadCatalog();
  }

  protected async loadCatalog() {
    if (this.loadInFlight) return;
    this.loadInFlight = true;
    const generation = ++this.loadGeneration;
    const epoch = this.auth.accessEpoch();
    if (!this.all().length) this.loading.set(true);
    try {
      const [catalog, reference] = await Promise.all([this.store.all(), this.loadReference()]);
      if (generation !== this.loadGeneration || epoch !== this.auth.accessEpoch()) return;
      this.topics.set(reference.topics);
      this.indicators.set(reference.indicators);
      const previous = new Map(this.all().map((view) => [view.id, view]));
      const next = catalog
        .filter((view) => view.published !== false)
        .map((view) => {
          const old = previous.get(view.id);
          return old && JSON.stringify(old) === JSON.stringify(view) ? old : view;
        });
      if (
        next.length !== this.all().length ||
        next.some((view, index) => view !== this.all()[index])
      ) {
        this.all.set(next);
      }
      // Remove selections that no longer exist in a fresh catalog.
      const fields = new Set(topicFieldFacets(next, this.topicFieldOf(), []).map((f) => f.value));
      const cohorts = new Set(facetsOf(next, 'ageCohorts').map((facet) => facet.value));
      const situations = new Set(facetsOf(next, 'lifeSituations').map((facet) => facet.value));
      this.topicFields.set(new Set([...this.topicFields()].filter((value) => fields.has(value))));
      this.cohorts.set(new Set([...this.cohorts()].filter((value) => cohorts.has(value))));
      this.situations.set(new Set([...this.situations()].filter((value) => situations.has(value))));
      const retry = this.retryButton()?.nativeElement;
      if (retry && retry.ownerDocument.activeElement === retry) {
        this.searchInput()?.nativeElement.focus();
      }
      this.loadFailed.set(false);
    } catch {
      if (generation !== this.loadGeneration || epoch !== this.auth.accessEpoch()) return;
      this.all.set([]);
      this.loadFailed.set(true);
    } finally {
      if (generation === this.loadGeneration) {
        this.loadInFlight = false;
        this.loading.set(false);
      }
    }
  }

  /**
   * Without the topic tree every view lands in "Weitere Fragen"; the
   * overview itself stays usable.
   */
  private async loadReference(): Promise<{ topics: Topic[]; indicators: Indicator[] }> {
    try {
      const [topics, indicators] = await Promise.all([this.data.topics(), this.data.indicators()]);
      return { topics, indicators };
    } catch {
      return { topics: [], indicators: [] };
    }
  }

  /** The KomMonitor topic for each view and the order of the topics. */
  protected readonly topicFieldOf = computed(() =>
    topicFieldResolver(this.topics(), this.indicators())
  );
  private readonly topicOrder = computed(() => indicatorTopicFields(this.topics()));

  /** Selected topics, audiences and life situations. An empty selection applies no filter. */
  protected readonly topicFields = signal<ReadonlySet<string>>(new Set());
  protected readonly cohorts = signal<ReadonlySet<string>>(new Set());
  protected readonly situations = signal<ReadonlySet<string>>(new Set());

  /**
   * Filter options derived from the topic views.
   *
   * Each group offers terms from views that match the other two groups
   * and counts only those views.
   * Selected terms remain visible so they can be cleared.
   */
  protected readonly topicFieldOptions = computed(() =>
    withSelected(
      topicFieldFacets(
        withFacets(this.all(), this.cohorts(), this.situations()),
        this.topicFieldOf(),
        this.topicOrder()
      ),
      this.topicFields()
    )
  );
  protected readonly cohortFacets = computed(() =>
    withSelected(
      facetsOf(withFacets(this.byTopicFields(), new Set(), this.situations()), 'ageCohorts'),
      this.cohorts()
    )
  );
  protected readonly situationFacets = computed(() =>
    withSelected(
      facetsOf(withFacets(this.byTopicFields(), this.cohorts(), new Set()), 'lifeSituations'),
      this.situations()
    )
  );
  private readonly byTopicFields = computed(() =>
    withTopicFields(this.all(), this.topicFields(), this.topicFieldOf())
  );

  protected readonly filtered = computed(() =>
    matching(
      withTopicFields(
        withFacets(this.all(), this.cohorts(), this.situations()),
        this.topicFields(),
        this.topicFieldOf()
      ),
      this.suche(),
      this.topicFieldOf()
    )
  );
  protected readonly groups = computed(() =>
    byTopicField(this.filtered(), this.topicFieldOf(), this.topicOrder())
  );

  protected readonly openFacet = signal<FacetGroup | null>(null);
  private readonly filterBar = viewChild<ElementRef<HTMLElement>>('filterBar');
  protected readonly facetGroups = computed(() =>
    [
      {
        key: 'topic' as const,
        label: 'Themenfeld',
        options: this.topicFieldOptions(),
        selected: this.topicFields(),
      },
      {
        key: 'cohort' as const,
        label: 'Zielgruppe',
        options: this.cohortFacets(),
        selected: this.cohorts(),
      },
      {
        key: 'situation' as const,
        label: 'Lebenslage',
        options: this.situationFacets(),
        selected: this.situations(),
      },
    ].filter((group) => group.options.length)
  );

  protected togglePanel(group: FacetGroup) {
    this.openFacet.set(this.openFacet() === group ? null : group);
  }

  protected toggleFacet(group: FacetGroup, value: string) {
    if (group === 'topic') this.toggleTopicField(value);
    else if (group === 'cohort') this.toggleCohort(value);
    else this.toggleSituation(value);
  }

  protected removeFacet(group: FacetGroup, value: string) {
    this.toggleFacet(group, value);
    this.focusFacet(group);
  }

  protected closeOnOutsideClick(event: MouseEvent) {
    if (!this.filterBar()?.nativeElement.contains(event.target as Node)) this.openFacet.set(null);
  }

  protected closeOnEscape(event: Event) {
    const group = this.openFacet();
    if (!group) return;
    event.preventDefault();
    this.openFacet.set(null);
    this.focusFacet(group);
  }

  private focusFacet(group: FacetGroup) {
    this.filterBar()
      ?.nativeElement.querySelector<HTMLButtonElement>(`#facet-trigger-${group}`)
      ?.focus();
  }

  /** The number of active filters. */
  protected readonly activeFilters = computed(
    () => this.topicFields().size + this.cohorts().size + this.situations().size
  );
  protected readonly hasRestrictions = computed(() => this.activeFilters() > 0 || !!this.suche());
  protected readonly resultStatus = computed(() => {
    if (this.loading()) return 'Themenansichten werden geladen.';
    if (this.loadFailed()) return '';
    if (!this.all().length) return 'Noch keine veröffentlichten Themenansichten verfügbar.';
    if (!this.filtered().length) return 'Keine Ansicht passt zur Suche und den gewählten Filtern.';
    return `${this.filtered().length} von ${this.all().length} Ansichten`;
  });

  protected toggleTopicField(value: string) {
    this.topicFields.set(this.umschalten(this.topicFields(), value));
  }

  protected toggleCohort(value: string) {
    this.cohorts.set(this.umschalten(this.cohorts(), value));
  }

  protected toggleSituation(value: string) {
    this.situations.set(this.umschalten(this.situations(), value));
  }

  protected isChosen(gewaehlt: ReadonlySet<string>, value: string): boolean {
    return gewaehlt.has(value);
  }

  protected clearFilters() {
    this.openFacet.set(null);
    this.suche.set('');
    this.topicFields.set(new Set());
    this.cohorts.set(new Set());
    this.situations.set(new Set());
    this.searchInput()?.nativeElement.focus();
  }

  private umschalten(menge: ReadonlySet<string>, value: string): ReadonlySet<string> {
    const next = new Set(menge);
    if (!next.delete(value)) next.add(value);
    return next;
  }
}
