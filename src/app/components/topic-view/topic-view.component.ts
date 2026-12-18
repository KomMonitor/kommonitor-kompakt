import { InfoHint } from 'app/components/info-hint/info-hint.component';
import { SpatialLevelPreference } from 'app/services/spatial-level-preference.service';
import { DesignContext } from 'app/services/organization-design/design-context.service';
import { OrganizationDesignService } from 'app/services/organization-design/organization-design.service';
import { effectiveDesign } from 'app/services/organization-design/organization-design';
import {
  applyInstallationDesign,
  installationDesign,
} from 'app/services/env-config/installation-design';
import type { PreviewChartData } from 'app/util/preview-chart-data';
import { OTHER_QUESTIONS, topicFieldResolver } from 'app/util/topic-fields';
import type { Topic, Indicator } from 'app/models/domain.models';
import { NgTemplateOutlet } from '@angular/common';
import { formatDate } from 'app/util/date-display';
import {
  normalizeBlockLayout,
  PREVIEW_BLOCKS,
  type PreviewBlock,
} from 'app/util/preview-block-layout';
import {
  Component,
  ElementRef,
  input,
  output,
  computed,
  signal,
  effect,
  inject,
  viewChild,
  OnDestroy,
  untracked,
} from '@angular/core';
import { VIEW_EXPORT_AUTHORIZATION } from 'app/services/view-store/published-view-store';
import { Auth } from 'app/services/auth/auth.service';
import { Router } from '@angular/router';
import type { TopicView as TopicViewModel } from 'app/models/topic-view.models';
import type { DataManagement } from 'app/services/data-management/data-management.service';
import type { Dataset, Georesource, Measurement, SpatialLevel } from 'app/models/domain.models';
import { coarseToFine, isCategorical, valueFor } from 'app/models/domain.models';
import { indicatorDate, prepareValue } from 'app/util/indicator-values';
import { MetricTile } from 'app/components/metric-tile/metric-tile.component';
import { MapView } from 'app/components/map/map.component';
import { Ranking } from 'app/components/ranking/ranking.component';
import { Series } from 'app/components/timeseries/timeseries.component';
import { resolveIndicator } from 'app/util/indicator-selection';
import { selectSpatialLevel, spatialReplacementNotice } from 'app/util/spatial-selection';
import { factsFrom, fillIn } from 'app/util/facts';
import { companionFigures, glanceFigures, type GlanceFigure } from 'app/util/glance';
import { InstallationDefaults } from 'app/services/installation-defaults/installation-defaults.service';
import { EnvConfig } from 'app/services/env-config/env-config.service';
import { DataBasis } from 'app/components/data-basis/data-basis.component';
import { MapChoices } from 'app/components/map-choices/map-choices.component';
import { metadataDisplayText } from 'app/util/metadata-display';
import { TopicMedia } from 'app/components/topic-media/topic-media.component';
import { PdfExport } from 'app/components/pdf-export/pdf-export.component';
import {
  MapStructurePreview,
  RankingStructurePreview,
  SeriesStructurePreview,
} from './data-structure-preview.component';

/**
 * One topic view: the editorially prepared answer to a question.
 *
 * The view opens with the question and a one-sentence answer, followed by
 * spatial distribution, figures, trend and comparison. Interpretation,
 * limitations and provenance appear last.
 *
 * The lead indicator carries the answer and gets the map and the ranking.
 * A companion indicator appears as a figure only, so that it supports the
 * statement instead of competing with it.
 */
@Component({
  selector: 'app-topic-view',
  providers: [
    {
      provide: VIEW_EXPORT_AUTHORIZATION,
      useFactory: () => {
        const view = inject(TopicView);
        return view.authorizeDirectExport;
      },
    },
  ],
  imports: [
    NgTemplateOutlet,
    InfoHint,
    MetricTile,
    MapView,
    Ranking,
    Series,
    DataBasis,
    MapChoices,
    TopicMedia,
    PdfExport,
    MapStructurePreview,
    RankingStructurePreview,
    SeriesStructurePreview,
  ],
  templateUrl: './topic-view.component.html',
  styleUrls: ['./topic-view.component.scss', '../map/map-support.component.scss'],
})
export class TopicView implements OnDestroy {
  protected readonly formatDate = formatDate;
  private readonly pdfSelection = computed(() => ({
    view: this.view(),
    accessEpoch: this.auth.accessEpoch?.(),
    lead: this.lead(),
    companions: this.companions(),
    places: this.places(),
    shown: this.shown(),
    year: this.shownYear(),
    blocks: this.visibleBlocks(),
    error: this.error(),
    selectedAreaId: this.selectedAreaId(),
  }));
  protected readonly pdfState = () => this.pdfSelection();
  private readonly exportArticle = viewChild<ElementRef<HTMLElement>>('exportArticle');
  /** Both the embedded and external PDF controls export this exact rendered view. */
  readonly authorizeDirectExport = async () => {
    if (this.designLoading())
      throw new Error('Das Organisationsdesign wird noch geladen. Bitte warten Sie.');
    const design = this.activeDesign();
    const generation = this.designGeneration;
    if (design !== this.baseDesign && design.logo) {
      const image = this.designHost.nativeElement.querySelector<HTMLImageElement>(
        'img[data-organization-logo]'
      );
      if (!image?.complete || !image.naturalWidth)
        throw new Error(
          'Das Organisationslogo ist noch nicht vollständig geladen. Bitte erneut versuchen.'
        );
    }
    if (this.designEnv.topicViewsApiUrl) {
      const snapshot = await this.loadDesignSnapshot();
      if (
        generation !== this.designGeneration ||
        this.designRevision !== snapshot.revision ||
        JSON.stringify(design) !== JSON.stringify(effectiveDesign(this.baseDesign, snapshot.design))
      )
        throw new Error('Das Organisationsdesign wurde geändert. Öffnen Sie die Ansicht erneut.');
    }
    await this.auth.readerToken();
    await this.authorizeExport()();
    await this.authorizeDataExport();
  };
  readonly pdfExportContext = computed(() => {
    const source = this.exportArticle()?.nativeElement;
    return source
      ? {
          source,
          state: this.pdfState,
          notes: this.pdfNotes(),
          authorize: this.authorizeDirectExport,
        }
      : null;
  });
  protected readonly pdfNotes = computed(() => {
    const requested = this.view().companionIndicators ?? [];
    const missing = requested.filter(
      (name, index) =>
        !this.companions().some((dataset) =>
          this.view().companionIndicatorIds?.[index]
            ? dataset.indicator.id === this.view().companionIndicatorIds?.[index]
            : dataset.indicator.name === name
        )
    );
    const missingPlaces = (this.view().georesources ?? []).filter(
      (name) => !this.places().some((place) => place.name === name)
    );
    return [
      ...(missing.length
        ? [
            `Zusatzindikatoren nicht in dieser Ausgabe enthalten (nicht geladen oder für diese Raumebene nicht verfügbar): ${missing.join(', ')}.`,
          ]
        : []),
      ...(missingPlaces.length
        ? [
            `Standorte nicht in dieser Ausgabe enthalten (nicht geladen oder nicht verfügbar): ${missingPlaces.join(', ')}.`,
          ]
        : []),
    ];
  });
  private readonly designContext = inject(DesignContext);
  private readonly designService = inject(OrganizationDesignService);
  private readonly designEnv = inject(EnvConfig);
  private readonly designHost = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly baseDesign = this.designEnv.design ?? installationDesign(undefined);
  protected readonly activeDesign = signal(this.baseDesign);
  protected readonly designLoading = signal(false);
  protected readonly designIssue = signal('');
  private designGeneration = 0;
  private designRevision: string | null = null;
  readonly designOrganization = input<string>();
  readonly view = input.required<TopicViewModel>();
  readonly authorizeExport = input<() => Promise<void>>(async () => {});
  readonly data = input.required<DataManagement>();
  /** Revalidate retained editorial data before exposing another preview. */
  readonly displayRevision = input(0);
  /** Optional preview override. Otherwise use the saved local arrangement. */
  readonly blockLayout = input<readonly PreviewBlock[]>();
  /**
   * Editor preview: leaves out share, PDF and indicator actions and the
   * byline, and shows the page structure before an indicator is chosen.
   */
  readonly preview = input(false);
  readonly chartPreviewChanged = output<PreviewChartData>();
  /** Only the deliberate large editor preview exposes its guarded PDF action. */
  readonly previewExport = input(false);
  protected readonly emptyGlance = [
    { label: 'Höchster Wert', kind: 'Gebiet mit höchstem Wert', rating: true },
    {
      label: 'Niedrigster Wert',
      kind: 'Gebiet mit niedrigstem Wert',
      rating: false,
    },
    { label: 'Gebietsmittelwert', kind: 'Ungewichteter Mittelwert der Gebiete', rating: false },
    {
      label: 'Deutlich über dem Mittel',
      kind: 'Gebiete über dem Mittelwert',
      rating: false,
    },
    { label: 'Veränderung', kind: 'Früherer Datenstand', rating: false },
  ];
  protected readonly draftCompanions = computed(() =>
    (this.view().companionIndicators ?? []).flatMap((name, index) => {
      if (!name.trim()) return [];
      const indicator = resolveIndicator(
        this.fieldIndicators(),
        name,
        this.view().companionIndicatorIds?.[index]
      );
      return [{ key: index, name, unit: indicator?.unit ?? '' }];
    })
  );
  private readonly fieldTopics = signal<Topic[]>([]);
  private readonly fieldIndicators = signal<Indicator[]>([]);
  protected readonly topicField = computed(() => {
    const field = topicFieldResolver(this.fieldTopics(), this.fieldIndicators())(this.view());
    return this.preview() && field === OTHER_QUESTIONS ? '' : field;
  });

  protected readonly visibleBlocks = computed(() =>
    normalizeBlockLayout(this.blockLayout() ?? this.view().layout).filter((block) => block.visible)
  );
  /** The standard adjacent pair uses the chosen B ratio without rewriting stored widths. */
  protected readonly analysisPair = computed(() => {
    const blocks = this.visibleBlocks();
    return blocks.some(
      (block, index) =>
        block.id === 'map' &&
        blocks[index + 1]?.id === 'glance' &&
        ((block.width === 8 && blocks[index + 1]?.width === 4) ||
          (block.width === 9 && blocks[index + 1]?.width === 3))
    );
  });
  protected readonly glanceReference = computed(() => {
    const figures = this.glance();
    const first = figures[0];
    return first &&
      figures.every(
        (figure) => figure.spatialLevel === first.spatialLevel && figure.year === first.year
      )
      ? `${first.spatialLevel}, Stand ${first.year}`
      : '';
  });

  /** Visibility, order and widths come only from the configured page layout. */
  protected readonly contentBlocks = this.visibleBlocks;
  protected readonly draftStructure = computed(() =>
    this.visibleBlocks().map((block) => ({
      ...block,
      label:
        block.id === 'map'
          ? 'Räumliche Verteilung'
          : block.id === 'media'
            ? 'Hintergrund'
            : PREVIEW_BLOCKS.find((definition) => definition.id === block.id)!.label,
    }))
  );
  protected readonly emptyMessages: Partial<Record<PreviewBlock['id'], string>> = {
    map: 'Für die Karte liegen derzeit keine Gebietswerte vor.',
    glance: 'Derzeit sind keine Kennzahlen verfügbar.',
    comparison: 'Für den Gebietsvergleich liegen derzeit keine Werte vor.',
    trend: 'Derzeit ist keine Zeitreihe verfügbar.',
  };
  /** Categories chosen for the overview, shown in the editor preview. */
  protected readonly previewTags = computed(() => [
    ...new Set(
      [...(this.view().lifeSituations ?? []), ...(this.view().ageCohorts ?? [])]
        .map((tag) => tag.trim())
        .filter(Boolean)
    ),
  ]);
  /** Map and comparison only make sense with at least one area value. */
  protected readonly hasRows = computed(
    () => this.shown()?.rows.some((row) => valueFor(row, this.shownYear()) !== null) ?? false
  );
  protected readonly mapConfigured = computed(() =>
    this.visibleBlocks().some((block) => block.id === 'map')
  );

  protected readonly loadingBlocks = this.draftStructure;
  protected readonly mapError = signal(false);
  private mapChoiceGeneration = 0;
  protected readonly lead = signal<Dataset | null>(null);
  protected readonly companions = signal<Dataset[]>([]);
  protected readonly places = signal<Georesource[]>([]);
  protected readonly placesUnavailable = signal<string[]>([]);
  private readonly sourceDataset = signal<Dataset | null>(null);
  private readonly sourceError = signal<string | null>(null);

  /**
   * Spatial levels the indicator has values for. The editorial side sets a
   * default, readers may switch: the choice changes the statement
   * considerably, and whoever cannot make it never sees that.
   */
  protected readonly levels = signal<SpatialLevel[]>([]);
  protected readonly levelNotice = signal<string | null>(null);
  /** Level chosen by the reader; null means the one set on the view. */
  protected readonly chosenLevel = signal<string | null>(null);
  protected readonly selectedAreaId = signal<string | null>(null);
  protected readonly selectedArea = computed(() => {
    const id = this.selectedAreaId();
    const dataset = this.shown();
    if (id === null || !dataset) return null;
    const rows = dataset.rows.filter((row) => row.area.id === id);
    if (rows.length !== 1) return null;
    const row = rows[0]!;
    const year = this.shownYear();
    const matches = row.values.filter((measurement) => measurement.year === year);
    const measurement = matches.length === 1 ? matches[0] : undefined;
    const value =
      measurement && (!measurement.status || measurement.status === 'valid')
        ? valueFor(row, year)
        : null;
    const category = dataset.indicator.categories?.find((entry) => entry.value === value)?.label;
    return { dataset, row, year, value, category };
  });

  protected async selectArea(id: string | null): Promise<void> {
    if (id === null) {
      this.selectedAreaId.set(null);
      return;
    }
    if (this.loading()) return;
    try {
      await this.authorizeDataExport();
    } catch {
      return;
    }
    const matches = this.shown()?.rows.filter((row) => row.area.id === id) ?? [];
    this.selectedAreaId.set(matches.length === 1 ? id : null);
  }
  protected readonly error = signal<string | null>(null);
  protected readonly year = signal<number>(0);
  protected readonly shared = signal(false);
  protected readonly shareError = signal<string | null>(null);

  private readonly auth = inject(Auth);
  private readonly router = inject(Router, { optional: true });
  private readonly preference = inject(SpatialLevelPreference);
  private readonly defaults = inject(InstallationDefaults);

  /** Who the data belongs to. Set per installation, not baked in. */
  protected readonly dataSource = inject(EnvConfig).dataSource;

  /**
   * What the loaded data depends on. When only the text of a view changes,
   * nothing is reloaded. That keeps the preview in the editorial area calm
   * while someone is typing.
   */
  private lastKey = '';
  private lastContext = '';
  private lastEpoch: number | undefined;
  private lastData: DataManagement | null = null;
  private lastId = '';
  private lastPreview = false;
  private loadGeneration = 0;
  protected readonly loading = signal(false);
  private readonly datasetRequests = new WeakMap<Dataset, [string, string, number, boolean]>();

  discardUnavailableData(): void {
    ++this.loadGeneration;
    ++this.mapChoiceGeneration;
    this.data().invalidateCatalogs?.();
    this.lead.set(null);
    this.companions.set([]);
    this.places.set([]);
    this.sourceDataset.set(null);
    this.sourceError.set(null);
    this.withGeometry.set(new Map());
    this.fieldIndicators.set([]);
    this.levels.set([]);
    this.shownId.set(null);
    this.selectedAreaId.set(null);
    this.loading.set(false);
    this.error.set(
      'Die Daten sind mit dem aktuellen Zugriff nicht verfügbar. Bitte die Ansicht neu laden.'
    );
  }

  private async fetchDataset(
    data: DataManagement,
    ...request: [string, string, number, boolean?]
  ): Promise<Dataset> {
    const dataset = await data.dataset(...request);
    this.datasetRequests.set(dataset, [request[0], request[1], request[2], request[3] ?? false]);
    return dataset;
  }

  /** A stable token does not imply unchanged server-side resource permissions. */
  private async authorizeDataExport(): Promise<void> {
    const generation = this.loadGeneration;
    const state = this.pdfState();
    const source = this.sourceDataset();
    const geometry = this.withGeometry();
    try {
      if (this.loading() || this.error() || !this.lead()) throw new Error();
      const data = this.data().fresh?.() ?? this.data();
      const datasets = new Set([
        this.lead()!,
        ...this.companions(),
        ...(source ? [source] : []),
        ...geometry.values(),
      ]);
      await Promise.all([
        ...[...datasets].map(async (dataset) => {
          const request = this.datasetRequests.get(dataset);
          if (!request) throw new Error();
          const current = await data.dataset(...request);
          if (JSON.stringify(current) !== JSON.stringify(dataset)) throw new Error();
        }),
        ...this.places().map(async (place) => {
          const current = await data.georesource(place.id);
          if (JSON.stringify(current) !== JSON.stringify(place)) throw new Error();
        }),
      ]);
      if (
        generation !== this.loadGeneration ||
        state !== this.pdfState() ||
        source !== this.sourceDataset() ||
        geometry !== this.withGeometry()
      )
        throw new Error();
    } catch {
      if (generation === this.loadGeneration) this.discardUnavailableData();
      throw new Error(
        'Die Datengrundlage oder ihre Zugriffsrechte sind nicht mehr unverändert verfügbar. Bitte die Ansicht neu laden, bevor Sie exportieren.'
      );
    }
  }

  private async loadDesignSnapshot() {
    return this.preview() && this.designOrganization()
      ? this.designService.get(this.designOrganization()!)
      : this.designService.forView(this.view().id, this.preview());
  }
  // Only a change to the view ID triggers a design reload.
  private readonly viewId = computed(() => this.view().id);
  constructor() {
    effect((cleanup) => {
      const id = this.viewId();
      const preview = this.preview();
      const organization = this.designOrganization();
      this.auth.accessEpoch?.();
      const generation = ++this.designGeneration;
      const host = this.designHost.nativeElement;
      this.activeDesign.set(this.baseDesign);
      this.designRevision = null;
      this.designIssue.set('');
      this.designLoading.set(!!this.designEnv.topicViewsApiUrl);
      cleanup(() => {
        this.designGeneration++;
        this.designContext.remove(host);
      });
      if (!this.designEnv.topicViewsApiUrl) return;
      void (
        preview && organization
          ? this.designService.get(organization)
          : this.designService.forView(id, preview)
      )
        .then((snapshot) => {
          if (generation !== this.designGeneration) return;
          this.activeDesign.set(effectiveDesign(this.baseDesign, snapshot.design));
          this.designRevision = snapshot.revision;
        })
        .catch((error: unknown) => {
          if (generation !== this.designGeneration) return;
          this.activeDesign.set(this.baseDesign);
          this.designIssue.set(
            error instanceof Error ? error.message : 'Organisationsdesign nicht verfügbar.'
          );
        })
        .finally(() => {
          if (generation === this.designGeneration) this.designLoading.set(false);
        });
    });
    effect(() => {
      const design = this.activeDesign();
      applyInstallationDesign(design, this.designHost.nativeElement);
      this.designContext.set(this.designHost.nativeElement, design);
    });
    effect(() => {
      if (!this.preview()) return;
      const loading = this.loading();
      const snapshot: PreviewChartData = {
        view: this.view(),
        comparison: loading ? null : this.shown(),
        year: this.shownYear(),
        status: loading
          ? 'Daten werden geladen.'
          : this.error() || this.emptyMessages.comparison || '',
        trend: loading ? { label: '', message: 'Zeitreihe wird geladen.' } : this.trend(),
      };
      untracked(() => this.chartPreviewChanged.emit(snapshot));
    });

    effect((onCleanup) => {
      const data = this.data();
      this.auth.accessEpoch?.();
      let active = true;
      onCleanup(() => {
        active = false;
      });
      this.fieldTopics.set([]);
      this.fieldIndicators.set([]);
      void Promise.resolve()
        .then(() => data.topics())
        .catch(() => [])
        .then((topics) => {
          if (active) this.fieldTopics.set(topics);
        });
    });
    // Reset the view-specific override. A reader preference still applies when eligible.
    effect(() => {
      const id = this.view().id;
      const preview = this.preview();
      if (id !== this.lastId || preview !== this.lastPreview) {
        this.lastPreview = preview;
        this.lastId = id;
        this.chosenLevel.set(null);
      }
    });

    effect(() => {
      const a = this.view();
      const epoch = this.auth.accessEpoch?.();
      const displayRevision = this.displayRevision();
      const context = JSON.stringify([{ ...a, spatialLevel: undefined }, displayRevision]);
      const data = this.data();
      const key = [
        a.id,
        this.preview() ? '' : (this.preference.read() ?? ''),
        displayRevision,
        epoch ?? '',
        a.leadIndicatorId ?? a.leadIndicator,
        ...(a.companionIndicators ?? []).map(
          (name, index) => a.companionIndicatorIds?.[index] || name
        ),
        this.chosenLevel() ?? a.spatialLevel ?? '',
        a.year ?? '',
        JSON.stringify(a.timeSeriesSource ?? null),
        ...(a.georesources ?? []),
      ].join('|');
      if (key === this.lastKey && data === this.lastData && untracked(this.lead)) return;
      const retain =
        context === this.lastContext &&
        data === this.lastData &&
        epoch === this.lastEpoch &&
        !!untracked(this.lead);
      this.lastKey = key;
      this.lastContext = context;
      this.lastEpoch = epoch;
      this.lastData = data;
      untracked(() => void this.load(a, retain));
    });
  }

  private async load(a: TopicViewModel, retain = false) {
    const generation = ++this.loadGeneration;
    this.loading.set(true);
    this.selectedAreaId.set(null);
    const epoch = this.auth.accessEpoch?.();
    const current = () => generation === this.loadGeneration && epoch === this.auth.accessEpoch?.();
    try {
      this.error.set(null);
      this.levelNotice.set(null);
      this.placesUnavailable.set([]);
      if (!retain) {
        this.mapError.set(false);
        this.lead.set(null);
        this.companions.set([]);
        this.places.set([]);
        this.sourceDataset.set(null);
        this.sourceError.set(null);
        this.withGeometry.set(new Map());
      }
      let nextSource: Dataset | null = null;
      let nextSourceError: string | null = null;
      let nextMapError = false;
      if (!a.leadIndicator.trim() && !a.leadIndicatorId) {
        this.levels.set([]);
        this.withGeometry.set(new Map());
        this.shownId.set(null);
        return;
      }

      const data = this.data();
      const all = await data.indicators();
      if (!current()) return;
      this.fieldIndicators.set(all);
      const lead = resolveIndicator(all, a.leadIndicator, a.leadIndicatorId);
      if (!lead) throw new Error(`Indikator „${a.leadIndicator}" nicht gefunden`);

      const levels = await data.spatialLevels();
      if (!current()) return;
      // Coarse to fine, so the switch reads like a zoom and not like
      // whatever order the API happened to answer in.
      const nextLevels = coarseToFine(levels.filter((e) => lead.spatialLevels.includes(e.name)));

      // Four steps: what the reader picked, else what the view sets, else
      // the installation default, else the first level that fits.
      const fallback = await this.defaults.spatialLevel();
      if (!current()) return;
      const remembered = this.preview() ? null : this.preference.read();
      const layer = selectSpatialLevel(levels, lead, [
        this.chosenLevel(),
        remembered,
        a.spatialLevel,
        fallback,
      ]);
      if (!layer) throw new Error('Keine für den Hauptindikator verfügbare Raumebene vorhanden');
      const levelNotice = spatialReplacementNotice(
        this.chosenLevel() ?? (layer.name === remembered ? null : a.spatialLevel),
        layer
      );

      const year = a.year && lead.years.includes(a.year) ? a.year : lead.years.at(-1)!;
      const leadData = await this.fetchDataset(data, lead.id, layer.id, year, true);
      if (!current()) return;

      const source = a.timeSeriesSource;
      if (source?.kind === 'area' && source.indicatorId === lead.id) {
        const sourceLevel = levels.find((level) => level.id === source.spatialLevelId);
        if (!sourceLevel || !lead.spatialLevels.includes(sourceLevel.name)) {
          nextSourceError = 'Die gewählte Gebietsquelle ist auf dieser Raumebene nicht verfügbar.';
        } else {
          try {
            const sourceData =
              sourceLevel.id === layer.id
                ? leadData
                : await this.fetchDataset(data, lead.id, sourceLevel.id, year);
            if (!current()) return;
            nextSource = sourceData;
          } catch {
            if (!current()) return;
            nextSourceError = 'Die gewählte Gebietszeitreihe konnte nicht geladen werden.';
          }
        }
      }

      // Geometry is tied to the spatial level, so none of it survives a
      // reload. The reader's choice of indicator does survive, and is
      // restored below once we know the companions of the new level.
      const chosen = this.shownId();

      // Companions without geometry: they appear as a figure, and only get
      // geometry when a reader picks them for the map.
      // A companion the installation keeps only on other levels is left out
      // here, as is one whose values fail to load: one missing figure must
      // not take the whole view down with it. Essen, for instance, has its
      // unemployment share on districts and boroughs but not on quarters.
      const companions: Dataset[] = [];
      for (const [index, name] of (a.companionIndicators ?? []).entries()) {
        const i = resolveIndicator(all, name, a.companionIndicatorIds?.[index]);
        if (!i || !i.spatialLevels.includes(layer.name)) continue;
        const j = i.years.includes(year) ? year : (i.years.at(-1) ?? year);
        try {
          companions.push(await this.fetchDataset(data, i.id, layer.id, j));
        } catch {
          // Shown without this companion.
        }
        if (!current()) return;
      }

      // Load places once the figures are in. If a georesource is missing
      // from this installation, the map still stands.
      const places: Georesource[] = [];
      const unavailablePlaces: string[] = [];
      let available: Georesource[] = [];
      try {
        available = a.georesources?.length ? await data.georesources() : [];
      } catch {
        // Optional locations must never discard the main dataset.
      }
      if (!current()) return;
      for (const name of a.georesources ?? []) {
        const g = available.find((x) => x.name === name);
        try {
          if (!g) throw new Error();
          places.push(await data.georesource(g.id));
        } catch {
          unavailablePlaces.push(name);
        }
        if (!current()) return;
      }
      const nextGeometry = new Map<string, Dataset>();
      const selected = companions.find((dataset) => dataset.indicator.id === chosen);
      if (selected) {
        try {
          const full = await this.fetchDataset(
            data,
            selected.indicator.id,
            layer.id,
            this.latestYearOf(selected),
            true
          );
          if (!current()) return;
          nextGeometry.set(selected.indicator.id, full);
        } catch {
          if (!current()) return;
          nextMapError = true;
        }
      }
      // Commit the complete spatial selection together, preserving mounted children.
      this.mapError.set(nextMapError);
      this.levels.set(nextLevels);
      this.levelNotice.set(levelNotice);
      this.year.set(year);
      this.lead.set(leadData);
      this.companions.set(companions);
      this.places.set(places);
      this.placesUnavailable.set(unavailablePlaces);
      this.sourceDataset.set(nextSource);
      this.sourceError.set(nextSourceError);
      this.withGeometry.set(nextGeometry);
      this.shownId.set(selected ? chosen : null);
    } catch (e) {
      if (current()) {
        this.lead.set(null);
        this.companions.set([]);
        this.places.set([]);
        this.sourceDataset.set(null);
        this.withGeometry.set(new Map());
        this.fieldIndicators.set([]);
        this.data().invalidateCatalogs?.();
        this.error.set(e instanceof Error ? e.message : String(e));
      }
    } finally {
      if (current()) this.loading.set(false);
    }
  }

  /**
   * Whether the lead indicator sorts into steps instead of measuring.
   *
   * Where it does, mean, highest value, ranking and trend are all left out:
   * each of them would state something the data does not carry.
   */
  protected readonly sortierend = computed(() => {
    const s = this.lead();
    return s ? isCategorical(s.indicator) : false;
  });

  /** The saved source alone determines the trend, independently of the map/ranking. */
  protected readonly trend = computed<{
    dataset?: Dataset;
    areaId?: string;
    label: string;
    message?: string;
  }>(() => {
    const selected = this.selectedArea();
    if (selected) {
      const { dataset, row } = selected;
      const label = `Gewählte Gebietszeitreihe - ${row.area.name}`;
      if (isCategorical(dataset.indicator))
        return { label, message: 'Für Stufen ist kein Zahlenverlauf verfügbar.' };
      const values = [...(row.sourceValues ?? row.values)];
      const dates = values.map((value) => value.date ?? String(value.year));
      if (new Set(dates).size !== dates.length)
        return {
          label,
          message: 'Die Zeitreihe enthält mehrdeutige Werte für denselben Stichtag.',
        };
      values.sort((a, b) => (a.date ?? String(a.year)).localeCompare(b.date ?? String(b.year)));
      return { label, areaId: row.area.id, dataset: { ...dataset, rows: [{ ...row, values }] } };
    }
    const lead = this.lead();
    const source = this.view().timeSeriesSource;
    const unavailable = (message: string) => ({ label: source?.label ?? '', message });
    if (!lead) return unavailable('Zeitreihe wird geladen.');
    if (isCategorical(lead.indicator))
      return unavailable('Für Stufen ist kein Zahlenverlauf verfügbar.');
    if (!source)
      return unavailable('Gesamtstadtwerte fehlen. Es ist keine eindeutige Quelle zugeordnet.');
    if (source.indicatorId !== lead.indicator.id)
      return unavailable(
        'Die Zeitreihenquelle gehört zu einem anderen Hauptindikator. Bitte die Quelle erneut wählen.'
      );

    let dataset: Dataset;
    let areaId: string;
    let values: Measurement[];
    if (source.kind === 'regional-reference') {
      const references = lead.indicator.regionalReferenceValues ?? [];
      if (!references.length)
        return unavailable(
          'Gesamtstadtwerte fehlen. Die zugeordnete Quelle enthält keine regionalen Referenzwerte.'
        );
      if (!['regionalSum', 'regionalAverage'].includes(source.field))
        return unavailable(
          'Gesamtstadtwerte fehlen. Das Referenzwertfeld ist nicht eindeutig zugeordnet.'
        );
      values = [];
      for (const reference of references) {
        const date = indicatorDate(reference.referenceDate);
        if (!date) return unavailable('Die Zeitreihe enthält einen ungültigen Stichtag.');
        values.push({
          year: Number(date.slice(0, 4)),
          date,
          ...prepareValue(reference[source.field]),
        });
      }
      areaId = 'regional-reference';
      dataset = {
        indicator: lead.indicator,
        spatialLevel: { id: areaId, name: 'Regionaler Referenzwert' },
        rows: [{ area: { id: areaId, name: source.label }, values }],
      };
    } else {
      if (this.sourceError()) return unavailable(this.sourceError()!);
      const loaded = this.sourceDataset();
      if (!loaded) return unavailable('Gebietszeitreihe wird geladen.');
      const rows = loaded.rows.filter((row) => row.area.id === source.areaId);
      if (rows.length !== 1)
        return unavailable('Die gewählte Gebietsquelle fehlt oder ist nicht eindeutig verfügbar.');
      const row = rows[0]!;
      values = [...(row.sourceValues ?? row.values)];
      areaId = source.areaId;
      dataset = {
        ...loaded,
        rows: [{ ...row, area: { ...row.area, name: source.label }, values }],
      };
    }
    const dates = values.map((value) => value.date ?? String(value.year));
    if (new Set(dates).size !== dates.length)
      return unavailable('Die Zeitreihe enthält mehrdeutige Werte für denselben Stichtag.');
    values.sort((a, b) => (a.date ?? String(a.year)).localeCompare(b.date ?? String(b.year)));
    return {
      dataset,
      areaId,
      label:
        source.kind === 'area' ? `Redaktionell gewähltes Gebiet - ${source.label}` : source.label,
    };
  });

  private readonly dataBasisSection = viewChild(DataBasis);
  protected readonly metadataById = computed(
    () => new Map(this.metadataIndicators().map((indicator) => [indicator.id, indicator]))
  );
  protected readonly metadataIndicators = computed(() => {
    const lead = this.lead();
    if (!lead) return [];
    return [
      ...new Map([lead, ...this.companions()].map((s) => [s.indicator.id, s.indicator])).values(),
    ];
  });
  protected readonly methodText = computed(() =>
    metadataDisplayText(this.lead()?.indicator.method)
  );

  /** Opens the data basis and moves keyboard focus to it from the button near the byline. */
  protected showDataBasis(id = this.shown()?.indicator.id) {
    this.dataBasisSection()?.show(id);
  }

  /** Switching the spatial level, triggered by the reader. */
  protected chooseLevel(name: string) {
    this.selectedAreaId.set(null);
    this.chosenLevel.set(name);
    if (!this.preview()) this.preference.save(name);
  }

  /**
   * Which indicator the map and the comparison currently show.
   *
   * Null means the lead indicator, which is where every view starts. A
   * reader can switch to any companion and see it drawn on its own, with
   * its own legend and its own comparison of areas.
   *
   * This used to be an accordion far down the page. On Essen's data that
   * put it at pixel 4600 of 8400, where nobody found it. The choice belongs
   * on the map it changes.
   */
  protected readonly shownId = signal<string | null>(null);

  /**
   * Companion datasets reloaded with geometry, by indicator id.
   *
   * Geometry is fetched when a companion is first chosen, not up front. One
   * companion map costs as much to load as the lead map — on Essen's
   * quarters some two and a half megabytes — and most readers never switch.
   */
  private readonly withGeometry = signal<ReadonlyMap<string, Dataset>>(new Map());

  /** Everything the reader may pick, lead indicator first. */
  protected readonly choices = computed(() => {
    const lead = this.lead();
    if (!lead) return [];
    return [
      { id: null as string | null, name: lead.indicator.name, lead: true },
      ...this.companions().map((z) => ({
        id: z.indicator.id,
        name: z.indicator.name,
        lead: false,
      })),
    ];
  });

  /** The dataset behind the current choice. Carries geometry once it arrived. */
  protected readonly shown = computed<Dataset | null>(() => {
    const id = this.shownId();
    if (id === null) return this.lead();
    return (
      this.withGeometry().get(id) ?? this.companions().find((z) => z.indicator.id === id) ?? null
    );
  });

  /** The year the current choice is drawn for. */
  protected readonly shownYear = computed(() => {
    const s = this.shown();
    return s && this.shownId() !== null ? this.latestYearOf(s) : this.year();
  });

  /** Preserve the disclosure while geometry loading moves its only visible instance. */
  protected readonly indicatorChoiceExpanded = signal(false);

  /** False while a chosen companion is still fetching its geometry. */
  protected readonly mapReady = computed(() => {
    const id = this.shownId();
    return id === null || this.withGeometry().has(id);
  });

  /** Switches which indicator is drawn, fetching its geometry once. */
  protected async chooseIndicator(id: string | null) {
    const choiceGeneration = ++this.mapChoiceGeneration;
    // A new selection must not resurrect values retained from an earlier read.
    try {
      await this.authorizeDataExport();
    } catch {
      return;
    }
    if (choiceGeneration !== this.mapChoiceGeneration) return;
    this.mapError.set(false);
    this.selectedAreaId.set(null);
    this.shownId.set(id);
    if (id === null || this.withGeometry().has(id)) return;

    const companion = this.companions().find((z) => z.indicator.id === id);
    if (!companion) return;
    const generation = this.loadGeneration;
    const epoch = this.auth.accessEpoch?.();
    try {
      const full = await this.fetchDataset(
        this.data(),
        id,
        companion.spatialLevel.id,
        this.latestYearOf(companion),
        true
      );
      if (generation === this.loadGeneration && epoch === this.auth.accessEpoch?.())
        this.withGeometry.set(new Map(this.withGeometry()).set(id, full));
    } catch {
      // Comparison remains available, but a completed failure is not a loading state.
      if (
        generation === this.loadGeneration &&
        epoch === this.auth.accessEpoch?.() &&
        choiceGeneration === this.mapChoiceGeneration &&
        this.shownId() === id
      )
        this.mapError.set(true);
    }
  }

  /** The actual requested year, also when the response contains other measurements. */
  protected latestYearOf(dataset: Dataset): number {
    return this.datasetRequests.get(dataset)?.[2] ?? this.year();
  }

  /**
   * Which indicators this view is built on, with everything a reader needs
   * to place them. Derived entirely from the data, so the statement cannot
   * go stale.
   */
  protected readonly dataBasis = computed(() => {
    const dataset = this.lead();
    if (!dataset) return [];
    const row = (s: Dataset, role: string) => {
      const year = this.latestYearOf(s);
      const withValue = s.rows.filter((r) =>
        r.values.some((w) => w.year === year && w.value !== null)
      ).length;
      const years = s.indicator.years;
      return {
        id: s.indicator.id,
        role,
        name: s.indicator.name,
        unit: s.indicator.unit,
        spatialLevel: s.spatialLevel.name,
        year,
        period: years.length > 1 ? `${years[0]} bis ${years.at(-1)}` : `${years[0] ?? year}`,
        areas: `${withValue} von ${s.rows.length}`,
        interpretation: s.indicator.interpretation,
      };
    };
    return [
      row(dataset, 'Karte und Rangliste'),
      ...this.companions().map((b) => row(b, 'Kennzahl')),
    ];
  });

  /** The figures of the lead indicator, derived once for the whole view. */
  private readonly facts = computed(() => {
    const dataset = this.lead();
    return dataset ? factsFrom(dataset, this.year()) : null;
  });

  /** The key statement, filled with the figures from the data. */
  protected readonly keyStatement = computed(() => {
    const template = this.view().keyStatement.trim();
    if (!/\{\w+\}/.test(template)) return template;
    const dataset = this.lead();
    const facts = this.facts();
    return fillIn(template, dataset, facts);
  });

  /** Content for the at-a-glance section, selected by its module. */
  protected readonly glance = computed<GlanceFigure[]>(() => {
    const dataset = this.lead();
    const facts = this.facts();
    if (!dataset || !facts) return [];
    return glanceFigures(dataset, facts, this.view().thresholds);
  });

  /** The supporting figures of the companion indicators. */
  protected readonly companionFigures = computed<GlanceFigure[]>(() =>
    companionFigures(this.companions(), (companion) => this.latestYearOf(companion)).filter(
      (figure) => figure.value !== null && Number.isFinite(figure.value)
    )
  );

  /**
   * Copies the full address of this view.
   *
   * It is built from the stable id, not from the question, so a link that
   * was sent out stays valid even when the heading is reworded later.
   */
  protected async share() {
    if (this.view().published === false) return;
    this.shareError.set(null);
    this.shared.set(false);
    try {
      const path = this.router?.serializeUrl(
        this.router.createUrlTree(['/ansicht', this.view().id])
      );
      await navigator.clipboard.writeText(
        `${location.origin}${path ?? `/ansicht/${this.view().id}`}`
      );
      this.shared.set(true);
      setTimeout(() => this.shared.set(false), 2500);
    } catch {
      this.shareError.set(
        'Der Link konnte nicht kopiert werden. Bitte die Adresse aus der Adresszeile kopieren.'
      );
    }
  }

  ngOnDestroy(): void {
    this.loadGeneration++;
  }
}
