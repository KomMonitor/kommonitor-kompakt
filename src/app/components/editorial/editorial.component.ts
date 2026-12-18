import type { PreviewChartData } from 'app/util/preview-chart-data';
import { indicatorTopicFields, topicFieldResolver } from 'app/util/topic-fields';
import {
  PREVIEW_BLOCKS,
  normalizeBlockLayout,
  editorBlockWidths,
  mergeBlockLayout,
  resizeLayoutBlock,
  BLOCK_WIDTHS,
  type PreviewBlock,
  type BlockWidth,
  type PreviewBlockId,
} from 'app/util/preview-block-layout';
import {
  afterNextRender,
  effect,
  Component,
  DestroyRef,
  computed,
  ElementRef,
  inject,
  input,
  untracked,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { formatDate } from 'app/util/date-display';
import { RouterLink } from '@angular/router';
import type { Media, MediaKind, TopicView as Ansicht } from 'app/models/topic-view.models';
import { normalizeTopicView, ViewContractError } from 'app/models/topic-view.contract';
import type {
  Dataset,
  Georesource,
  Indicator,
  SpatialLevel,
  Topic,
} from 'app/models/domain.models';
import {
  indicatorUnavailableReason,
  isSingleIndicator,
  resolveIndicator,
} from 'app/util/indicator-selection';
import { TagSearch } from './tag-search.component';
import { UnsavedChangesDialog } from './unsaved-changes-dialog.component';
import { IndicatorSelectionPanel } from './indicator-selection.component';
import { RatingChoice } from './rating-choice.component';
import { VisibilityChoice } from './visibility-choice.component';
import { EditorStepNavigation } from './editor-step-navigation.component';
import type { TagCategories, TagListKind } from 'app/services/tag-catalog/tag-catalog.service';
import { TopicView } from 'app/components/topic-view/topic-view.component';
import { PdfExport } from 'app/components/pdf-export/pdf-export.component';
import { VIEW_STORE, EDITORIAL_VIEW_STORE, DATA_MANAGEMENT, TAG_CATALOG } from 'app/app.providers';
import {
  availablePlaceholders,
  initialStatementExample,
} from 'app/components/editorial/placeholders';
import {
  editorProblems,
  mediaProblems,
  type EditorProblem,
} from 'app/components/editorial/validation';
import { Auth, SessionRequiredError } from 'app/services/auth/auth.service';
import { mediaUrl } from 'app/util/media-url';
import {
  CENTRAL_MEDIA_CLIENT,
  MediaTransportError,
  validateMediaFile,
} from 'app/services/view-store/editorial-media-client';
import { CentralImage } from 'app/components/topic-media/central-image.component';
import { EditorCanvas } from './editor-canvas.component';
import { EditorMediaPreview } from './editor-media-preview.component';
import { InstallationDefaults } from 'app/services/installation-defaults/installation-defaults.service';
import { factsFrom, fillIn, unavailablePlaceholders } from 'app/util/facts';
import {
  DraftTransportError,
  type DraftSnapshot,
} from 'app/services/view-store/editorial-view-store';

/**
 * Topic view editor for subject-matter users.
 *
 * Users can assemble topic views without writing code.
 *
 * The editor uses a view list, a visual page grid and an inspector. Six block types
 * share the selected data and store their order, visibility and width locally.
 *
 * The key statement uses placeholders populated from the data.
 */
@Component({
  selector: 'app-editorial',
  imports: [
    FormsModule,
    TopicView,
    PdfExport,
    RouterLink,
    IndicatorSelectionPanel,
    RatingChoice,
    VisibilityChoice,
    EditorStepNavigation,
    TagSearch,
    UnsavedChangesDialog,
    EditorCanvas,
    CentralImage,
    EditorMediaPreview,
  ],
  providers: [
    {
      provide: CENTRAL_MEDIA_CLIENT,
      useFactory: () => inject(EDITORIAL_VIEW_STORE)?.media ?? null,
    },
  ],
  host: { '(window:beforeunload)': 'protectUnsaved($event)' },
  templateUrl: './editorial.component.html',
  styleUrls: ['./editorial.component.scss', './editorial-list.scss'],
})
export class Editorial {
  protected readonly formatDate = formatDate;
  readonly bearbeiten = input<string>();
  private openedLink: string | undefined;

  protected readonly uploading = signal(false);
  protected readonly uploadUncertain = signal(false);
  protected readonly uploadStatus = signal('');
  protected readonly mediaEditor = signal<Media | null>(null);
  protected readonly editingMedia = signal(false);
  private readonly mediaValidationVisible = signal(false);
  private readonly pendingMediaProblems = computed(() =>
    mediaProblems(this.mediaEditor(), { requireSource: true, hasFile: !!this.selectedImage() })
  );
  protected readonly selectedImage = signal<File | null>(null);
  protected readonly selectedImagePreview = signal<string | null>(null);
  private clearSelectedImage() {
    const url = this.selectedImagePreview();
    if (url) URL.revokeObjectURL(url);
    this.selectedImagePreview.set(null);
    this.selectedImage.set(null);
  }
  private mediaEditorInitial = '';
  private mediaEditorGeneration = 0;
  protected readonly pendingMediaChanges = computed(
    () =>
      !!this.mediaEditor() &&
      (!!this.selectedImage() || JSON.stringify(this.mediaEditor()) !== this.mediaEditorInitial)
  );

  protected selectImage(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (
      !file ||
      !this.mediaEditor() ||
      this.uploading() ||
      this.saving() ||
      this.uploadUncertain() ||
      this.centralIssue()
    )
      return;
    try {
      validateMediaFile(file);
      this.clearSelectedImage();
      this.selectedImagePreview.set(URL.createObjectURL(file));
      this.selectedImage.set(file);
      this.mediaEditor.update((media) =>
        media ? { ...media, source: '', media: undefined } : media
      );
      this.uploadStatus.set('Datei ausgewählt. Sie wird erst beim Übernehmen hochgeladen.');
    } catch (error) {
      this.uploadStatus.set(
        error instanceof MediaTransportError ? error.message : 'Die Datei ist ungültig.'
      );
    }
  }

  protected async confirmMedia() {
    let media = this.mediaEditor();
    if (!media || this.uploading() || this.saving() || this.centralIssue()) return;
    const file = this.selectedImage();
    this.mediaValidationVisible.set(true);
    if (this.pendingMediaProblems().length) {
      afterNextRender(
        () => {
          const field = this.form()?.nativeElement.querySelector<HTMLElement>(
            '[data-media-form] [aria-invalid="true"]'
          );
          field?.focus();
          field?.scrollIntoView?.({ block: 'nearest' });
        },
        { injector: this.injector }
      );
      return;
    }
    if (!file) {
      this.set('media', { ...media });
      this.closeMediaEditor();
      return;
    }
    if (!this.central || this.uploadUncertain()) {
      this.uploadStatus.set(
        this.uploadUncertain()
          ? 'Der Ausgang des Bilduploads ist ungewiss. Laden Sie den Serverstand bewusst neu.'
          : 'Ansicht zuerst speichern'
      );
      return;
    }
    const generation = this.draftGeneration;
    const editorGeneration = this.mediaEditorGeneration;
    const originalMedia = this.draft()?.media;
    try {
      this.uploading.set(true);
      if (!this.openedSnapshot) {
        if (this.centralCreateBlocked()) {
          this.uploadStatus.set('Wählen Sie zuerst die verantwortliche Organisation.');
          return;
        }
        const input = this.draft();
        if (!input) return;
        this.saving.set(true);
        this.uploadStatus.set('Bild wird hinzugefügt.');
        try {
          const view = normalizeTopicView({
            ...input,
            ...(Array.isArray(input.layout)
              ? { layout: mergeBlockLayout(input.layout, this.blockLayout()) }
              : {}),
            published: false,
          });
          const result = await this.central.create(view, this.ownerOrganization(), false);
          if (generation !== this.draftGeneration) return;
          this.systemStatement.set(false);
          this.acceptSnapshot(result, input, true);
        } catch (error) {
          if (generation === this.draftGeneration) this.centralFailure(error);
          return;
        } finally {
          this.saving.set(false);
        }
      }
      if (
        generation !== this.draftGeneration ||
        editorGeneration !== this.mediaEditorGeneration ||
        this.selectedImage() !== file ||
        !this.openedSnapshot
      )
        return;
      this.uploadStatus.set('Bild wird hochgeladen.');
      const result = await this.central.media.upload(this.openedSnapshot.id, file);
      if (
        generation !== this.draftGeneration ||
        editorGeneration !== this.mediaEditorGeneration ||
        this.draft()?.media !== originalMedia
      )
        return;
      media = this.mediaEditor();
      if (!media) return;
      this.set('media', {
        ...media,
        media: { kind: 'central', mediaId: result.id, contentType: result.contentType },
      });
      this.resetMediaEditor();
      this.uploadStatus.set(
        'Bild hochgeladen. Die Zuordnung ist noch ungespeichert. Bitte die Ansicht speichern.'
      );
    } catch (error) {
      if (generation !== this.draftGeneration) return;
      if (error instanceof MediaTransportError && error.uncertain) this.uploadUncertain.set(true);
      this.uploadStatus.set(
        error instanceof MediaTransportError
          ? error.message
          : 'Das Bild konnte nicht hochgeladen werden.'
      );
    } finally {
      this.uploading.set(false);
    }
  }
  private readonly auth = inject(Auth);
  private readonly central = inject(EDITORIAL_VIEW_STORE);
  protected readonly centralMode = !!this.central;
  protected readonly globalAdmin = this.central ? inject(Auth).globalAdmin : signal(false);
  protected readonly ownerOrganizations = this.central
    ? inject(Auth).ownerOrganizations
    : signal<string[]>([]);
  protected readonly selectedOwnerOrganization = signal('');
  private readonly ownerOrganization = computed(() => {
    if (this.globalAdmin()) return this.selectedOwnerOrganization().trim() || undefined;
    const candidates = this.ownerOrganizations();
    return candidates.length === 1
      ? candidates[0]
      : candidates.includes(this.selectedOwnerOrganization())
        ? this.selectedOwnerOrganization()
        : undefined;
  });

  protected draftDesignOrganization(): string | undefined {
    return this.openedSnapshot ? undefined : this.selectedOwnerOrganization().trim() || undefined;
  }

  protected centralCreateBlocked(): boolean {
    return !!this.central && !this.openedSnapshot && !this.ownerOrganization();
  }

  protected readonly centralIssue = signal<'conflict' | 'unknown' | null>(null);
  protected readonly loading = signal(false);
  private snapshots = new Map<string, DraftSnapshot>();
  private openedSnapshot: DraftSnapshot | null = null;
  private snapshotView(snapshot: DraftSnapshot): Ansicht {
    return {
      ...snapshot.content,
      published: !!snapshot.publication.snapshot,
      isPublic: snapshot.publication.desiredPublic,
    };
  }
  protected hasDraftChanges(view: Ansicht): boolean {
    const snapshot = this.snapshots.get(view.id);
    return (
      !!snapshot?.publication.snapshot &&
      snapshot.revision !== snapshot.publication.snapshot.revision
    );
  }

  protected publishedVisibility(view: Ansicht): string | null {
    if (!this.central || this.centralIssue() || view.published !== true) return null;
    // The editor's isPublic is the desired draft setting, not the active publication.
    const published = this.snapshots.get(view.id)?.publication.snapshot?.content ?? view;
    return published.isPublic === true
      ? 'Öffentlich, ohne Anmeldung'
      : 'Organisation, Anmeldung erforderlich';
  }

  protected publishedQuestion(view: Ansicht): string | null {
    const question = this.snapshots.get(view.id)?.publication.snapshot?.content.question;
    return this.hasDraftChanges(view) && question && question !== view.question ? question : null;
  }

  protected readonly pendingPublication = signal<{
    draft: Ansicht;
    generation: number;
    snapshot: DraftSnapshot | null;
    layout: string;
    owner?: string;
  } | null>(null);
  private draftGeneration = 0;
  protected draftHasServerSnapshot(): boolean {
    return this.openedSnapshot !== null;
  }

  /** Refreshing the list deliberately leaves the opened snapshot and input untouched. */
  protected async refreshList(freshCatalogs = true) {
    if (this.loading()) return;
    if (freshCatalogs) {
      this.catalogsGeneration++;
      this.data.invalidateCatalogs?.();
      this.dataCatalogState.set({
        indicators: 'idle',
        spatialLevels: 'idle',
        georesources: 'idle',
      });
      for (const catalog of this.dataCatalogs) void this.loadDataCatalog(catalog.id);
      void this.loadTopics(true);
      void this.loadCategories();
    }
    this.loading.set(true);
    const epoch = this.auth.accessEpoch?.();
    const generation = ++this.listGeneration;
    const current = () => this.catalogResponseCurrent(epoch) && generation === this.listGeneration;
    try {
      if (this.central) {
        const [snapshots, published] = await Promise.all([
          this.central.list(),
          Promise.resolve(this.store.all()).catch(() => []),
        ]);
        if (!current()) return;
        this.snapshots = new Map(snapshots.map((entry) => [entry.id, entry]));
        this.list.set(snapshots.map((entry) => this.snapshotView(entry)));
        this.publishedList.set(published ?? []);
      } else {
        const views = await (this.store.drafts?.() ?? this.store.all());
        if (current()) this.list.set(views);
      }
    } catch (error) {
      if (!current()) return;
      this.saveError.set(
        error instanceof Error
          ? error.message
          : 'Gespeicherte Ansichten konnten nicht gelesen werden.'
      );
    } finally {
      if (current()) this.loading.set(false);
    }
  }

  private centralFailure(error: unknown) {
    if (error instanceof DraftTransportError && error.kind === 'publication-invalid') {
      const names: Record<string, [string, number]> = {
        topicField: ['themenfeldAuswahl', 0],
        question: ['frage', 0],
        teaser: ['anriss', 0],
        leadIndicator: ['leit', 1],
        spatialLevel: ['raumebene', 1],
        keyStatement: ['kernaussage', 1],
        owner: ['verantwortlich', 4],
        ownerMail: ['mail', 4],
        lastReviewed: ['geprueft', 4],
        'media.caption': ['bildunterschrift', 2],
        'media.altText': ['textalternative', 2],
        'media.source': ['quelle', 2],
        'media.captionsFile': ['untertitel', 2],
        'media.media.mediaId': ['quelle', 2],
        'media.media.contentType': ['quelle', 2],
      };
      this.serverProblems.set(
        error.fields.map((field) => ({
          field: names[field]?.[0] ?? 'quelle',
          step: names[field]?.[1] ?? 2,
          message:
            'Diese Pflichtangabe konnte nicht bestätigt werden. Bitte prüfen und erneut als Entwurf speichern.',
        }))
      );
      if (this.serverProblems()[0]) this.focusProblem(this.serverProblems()[0]);
    }
    if (error instanceof DraftTransportError) {
      if (error.writeOutcome === 'unknown') this.centralIssue.set('unknown');
      else if (error.kind === 'conflict') this.centralIssue.set('conflict');
    }
    this.saveError.set(
      error instanceof Error
        ? error.message
        : 'Der zentrale Vorgang ist fehlgeschlagen. Ihre Eingaben bleiben erhalten.'
    );
    if (!this.serverProblems().length)
      afterNextRender(() => this.actionError()?.nativeElement.focus(), { injector: this.injector });
  }
  protected readonly mediaUrl = mediaUrl;
  private readonly store = inject(VIEW_STORE);
  private readonly tags = inject(TAG_CATALOG);
  protected readonly data = inject(DATA_MANAGEMENT);

  private readonly injector = inject(Injector);
  private readonly managementHeading =
    viewChild<ElementRef<HTMLHeadingElement>>('managementHeading');
  private readonly previewDialog = viewChild<ElementRef<HTMLDialogElement>>('previewDialog');
  private readonly liveDraftPreview = viewChild<TopicView>('liveDraftPreview');
  protected readonly draftPdf = computed(() => this.liveDraftPreview()?.pdfExportContext() ?? null);
  private readonly form = viewChild<ElementRef<HTMLFormElement>>('editorForm');
  protected readonly largePreviewOpen = signal(false);

  protected openLargePreview() {
    this.previewReload.update((revision) => revision + 1);
    this.largePreviewOpen.set(true);
    afterNextRender(() => this.previewDialog()?.nativeElement.showModal(), {
      injector: this.injector,
    });
  }

  protected closeLargePreview() {
    this.previewDialog()?.nativeElement.close();
    this.largePreviewOpen.set(false);
  }
  protected readonly inspectorTab = signal<'content' | 'data' | 'media'>('content');
  protected readonly guidedStep = signal(0);
  protected readonly steps = [
    'Frage',
    'Antwort',
    'Erläuterung der Ergebnisse',
    'Seitenaufbau',
    'Prüfen und veröffentlichen',
  ];
  protected readonly stepHints = [
    'Formulieren Sie eine konkrete Frage und einen kurzen Anriss.',
    'Wählen Sie die Daten, Raumebene und Zeit aus. Formulieren Sie daraus die Kernaussage.',
    'Erläutern Sie die Ergebnisse mit Deutung und Hinweisen. Bilder sind optional.',
    'Ordnen Sie bei Bedarf die Inhaltsblöcke an. Sie können diesen Schritt ohne Änderungen überspringen.',
    'Ergänzen Sie Herausgeber und Kontakt. Prüfen Sie Angaben und Vorschau. Veröffentlichen Sie den geprüften Stand oder speichern Sie ihn als Entwurf. Das Prüfdatum wird bei der Veröffentlichung gesetzt.',
  ];
  private readonly stepHeading = viewChild<ElementRef<HTMLHeadingElement>>('stepHeading');

  /**
   * Moving on checks the current page first. Missing entries stay on the page,
   * marked at their fields; going back is always possible.
   */
  protected goToStep(index: number) {
    if (index < 0 || index >= this.steps.length) return;
    const current = this.guidedStep();
    if (index > current) {
      this.checkedSteps.update((steps) => new Set(steps).add(current));
      const open = this.maengel().find((problem) => problem.step === current);
      if (open) {
        this.revealProblem(open);
        return;
      }
    }
    this.guidedStep.set(index);
    this.previewReload.update((revision) => revision + 1);
    this.selectedBlock.set(null);
    if (index < 3) this.inspectorTab.set((['content', 'data', 'media'] as const)[index]);
    if (index === 4) this.validationVisible.set(true);
    afterNextRender(() => this.stepHeading()?.nativeElement.focus(), { injector: this.injector });
  }
  protected readonly selectedBlock = signal<PreviewBlockId | null>(null);
  protected readonly blockLayout = computed(() =>
    editorBlockWidths(normalizeBlockLayout(this.draft()?.layout))
  );
  protected readonly blockStatus = signal('');
  protected readonly pendingBlockRemoval = signal<{ id: PreviewBlockId; label: string } | null>(
    null
  );
  private removalGeneration = 0;
  protected layoutBlocked(): boolean {
    return !this.draft() || this.saving() || this.uploading() || !!this.centralIssue();
  }

  protected readonly arrangedBlocks = computed(() =>
    this.blockLayout().map((block) => ({
      ...block,
      label: PREVIEW_BLOCKS.find(({ id }) => id === block.id)!.label,
    }))
  );
  protected readonly visibleEditorBlocks = computed(() =>
    this.arrangedBlocks().filter((b) => b.visible)
  );
  protected readonly removedBlocks = computed(() =>
    this.arrangedBlocks().filter((b) => !b.visible)
  );
  private readonly defaults = inject(InstallationDefaults);
  private readonly installationLevel = signal<string | null>(null);
  private readonly installationLevelReady = this.defaults.spatialLevel().then((level) => {
    this.installationLevel.set(level);
    return level;
  });
  protected readonly liveChartData = signal<PreviewChartData | null>(null);
  protected receiveChartPreview(snapshot: PreviewChartData): void {
    this.liveChartData.set(snapshot);
    if (!snapshot.comparison && snapshot.status && snapshot.status !== 'Daten werden geladen.') {
      ++this.previewGeneration;
      this.previewDataset.set(null);
      this.previewDataState.set('error');
      this.previewDataStatus.set(snapshot.status);
      this.data.invalidateCatalogs?.();
      this.indicators.update((items) =>
        items.map((item) => ({ ...item, regionalReferenceValues: [] }))
      );
    }
  }
  protected readonly previewCharts = computed(() => {
    const snapshot = this.liveChartData();
    return snapshot?.view === this.draft() && !this.centralIssue() ? snapshot : null;
  });
  protected readonly previewDataset = signal<Dataset | null>(null);
  protected readonly previewYear = signal(0);
  protected readonly previewDataStatus = signal('');
  protected readonly previewDataState = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  protected readonly previewReload = signal(0);
  private readonly systemStatement = signal(false);
  private readonly statementDataset = computed(() => {
    const dataset = this.previewDataset();
    return this.previewDataState() === 'ready' &&
      dataset?.indicator.id === this.lead()?.id &&
      dataset?.spatialLevel.name === this.draft()?.spatialLevel &&
      this.previewYear() === this.effectiveYear()
      ? dataset
      : null;
  });
  protected readonly statementPlaceholders = computed(() => {
    const dataset = this.statementDataset();
    return dataset ? availablePlaceholders(dataset, this.previewYear()) : [];
  });
  protected readonly statementHelp = computed(() => {
    if (this.statementPlaceholders().length)
      return 'Schreibmarke setzen und einen Wert anklicken. Die Vorschau setzt aktuelle Daten ein.';
    if (this.previewDataState() === 'loading')
      return 'Daten werden geladen. Eigener Text ist bereits möglich.';
    if (this.previewDataState() === 'error')
      return 'Daten derzeit nicht verfügbar. Eigener Text ist möglich.';
    if (this.statementDataset())
      return 'Keine belegte Kennzahl für einen Beispielsatz. Eigener Text ist möglich.';
    return 'Hauptindikator und Datenwahl festlegen oder eigenen Text schreiben.';
  });
  protected readonly unavailableStatementTokens = computed(() => {
    const dataset = this.statementDataset();
    return unavailablePlaceholders(
      this.draft()?.keyStatement ?? '',
      dataset,
      dataset ? factsFrom(dataset, this.previewYear()) : null
    );
  });
  private readonly statementTokenProblem = computed(
    () =>
      `Platzhalter derzeit nicht belegt. ${this.unavailableStatementTokens()
        .map((name) => '{' + name + '}')
        .join(', ')}. Datenwahl prüfen oder Platzhalter entfernen.`
  );
  protected readonly outdatedStatementThreshold = computed(() =>
    /\{deutlichDarueber\}/.test(this.draft()?.keyStatement ?? '')
  );
  protected readonly statementPreview = computed(() => {
    const dataset = this.statementDataset();
    const template = this.draft()?.keyStatement ?? '';
    return fillIn(template, dataset, dataset ? factsFrom(dataset, this.previewYear()) : null);
  });
  private previewKey = '';
  private previewGeneration = 0;
  private undoLayout: readonly PreviewBlock[] | undefined;
  protected readonly canUndoLayout = signal(false);

  private resetBlockLayout() {
    this.pendingBlockRemoval.set(null);
    this.selectedBlock.set(null);
    this.inspectorTab.set('content');
    this.blockStatus.set('');
    this.canUndoLayout.set(false);
  }

  private updateLayout(blocks: readonly PreviewBlock[], status: string) {
    if (this.layoutBlocked()) return;
    try {
      const layout = mergeBlockLayout(this.draft()?.layout, blocks);
      this.undoLayout = this.draft()?.layout;
      this.canUndoLayout.set(true);
      this.set('layout', layout);
      this.blockStatus.set(status);
    } catch (error) {
      this.saveError.set(error instanceof Error ? error.message : 'Layoutänderung nicht möglich.');
    }
  }

  protected undoBlockChange() {
    if (this.layoutBlocked() || !this.canUndoLayout()) return;
    const restored = normalizeBlockLayout(this.undoLayout).find(
      (block) =>
        block.visible && !this.blockLayout().find((current) => current.id === block.id)?.visible
    );
    this.set('layout', this.undoLayout);
    this.canUndoLayout.set(false);
    const selected = this.selectedBlock();
    if (selected && !this.blockLayout().find((b) => b.id === selected)?.visible)
      this.selectedBlock.set(null);
    this.blockStatus.set('Letzte Änderung am Seitenraster rückgängig gemacht.');
    this.focusLayout(restored?.id ?? selected);
  }

  protected selectContent() {
    this.goToStep(0);
  }
  protected setInspectorTab(tab: 'content' | 'data' | 'media') {
    this.guidedStep.set(tab === 'content' ? 0 : tab === 'data' ? 1 : 2);
    this.inspectorTab.set(tab);
    if (tab === 'media') this.selectedBlock.set('media');
    if (tab === 'content' && this.selectedBlock() !== 'interpretation')
      this.selectedBlock.set(null);
  }
  protected tabKey(event: KeyboardEvent, current: 'content' | 'data' | 'media') {
    const tabs = ['content', 'data', 'media'] as const;
    const index = tabs.indexOf(current);
    const next =
      event.key === 'ArrowRight'
        ? (index + 1) % 3
        : event.key === 'ArrowLeft'
          ? (index + 2) % 3
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? 2
              : -1;
    if (next < 0) return;
    event.preventDefault();
    this.setInspectorTab(tabs[next]);
    this.form()?.nativeElement.querySelector<HTMLButtonElement>(`#tab-${tabs[next]}`)?.focus();
  }

  protected selectBlock(id: PreviewBlockId) {
    this.goToStep(id === 'media' || id === 'interpretation' ? 2 : 1);
    this.previewReload.update((revision) => revision + 1);
    this.selectedBlock.set(id);
  }

  protected moveBlock(id: PreviewBlockId, direction: -1 | 1) {
    if (this.layoutBlocked()) return;
    const blocks = [...this.blockLayout()];
    const visible = blocks.filter((b) => b.visible);
    const position = visible.findIndex((b) => b.id === id);
    const other = visible[position + direction];
    if (!other) return;
    const index = blocks.findIndex((b) => b.id === id);
    const target = blocks.findIndex((b) => b.id === other.id);
    [blocks[index], blocks[target]] = [blocks[target], blocks[index]];
    this.updateLayout(
      blocks,
      `${this.arrangedBlocks().find((b) => b.id === id)!.label}, Position ${position + direction + 1} von ${visible.length}.`
    );
    this.focusLayout(id, direction === -1 ? '[data-move="up"]' : '[data-move="down"]');
  }

  protected setBlockWidth(id: PreviewBlockId, value: number) {
    if (this.layoutBlocked()) return;
    if (!BLOCK_WIDTHS.includes(value as BlockWidth)) return;
    this.updateLayout(
      resizeLayoutBlock(this.blockLayout(), id, value as BlockWidth),
      'Kartenanordnung angepasst. Die Livevorschau zeigt die neue Verteilung.'
    );
  }

  protected resolveBlockRemoval(choice: 'save' | 'discard' | 'stay') {
    const pending = this.pendingBlockRemoval();
    this.pendingBlockRemoval.set(null);
    if (
      choice !== 'discard' ||
      !pending ||
      this.removalGeneration !== this.draftGeneration ||
      this.layoutBlocked()
    )
      return;
    if (this.blockLayout().find((block) => block.id === pending.id)?.visible)
      this.applyBlockToggle(pending.id);
  }

  protected toggleBlock(id: PreviewBlockId) {
    if (this.layoutBlocked()) return;
    const block = this.arrangedBlocks().find((entry) => entry.id === id);
    if (!block) return;
    if (block.visible) {
      this.removalGeneration = this.draftGeneration;
      this.pendingBlockRemoval.set({ id, label: block.label });
    } else this.applyBlockToggle(id);
  }

  private applyBlockToggle(id: PreviewBlockId) {
    const before = this.blockLayout().find((b) => b.id === id)!;
    this.updateLayout(
      this.blockLayout().map((b) => (b.id === id ? { ...b, visible: !b.visible } : b)),
      `${this.arrangedBlocks().find((b) => b.id === id)!.label} ${before.visible ? 'entfernt. Inhalte bleiben erhalten.' : 'hinzugefügt.'}`
    );
    if (before.visible && this.selectedBlock() === id) this.selectedBlock.set(null);
    if (!before.visible) this.selectedBlock.set(id);
    this.focusLayout(id);
  }

  private focusLayout(id: PreviewBlockId | null, selector = '[data-select-block]') {
    afterNextRender(
      () => {
        const row = id
          ? this.form()?.nativeElement.querySelector(`[data-layout-block="${id}"]`)
          : null;
        const preferred = row?.querySelector<HTMLButtonElement>(selector);
        (preferred && !preferred.disabled
          ? preferred
          : (row?.querySelector<HTMLButtonElement>('button:not(:disabled)') ??
            this.form()?.nativeElement.querySelector<HTMLButtonElement>(
              id ? `[data-restore-block="${id}"]` : '.add-blocks button'
            ))
        )?.focus();
      },
      { injector: this.injector }
    );
  }

  protected readonly list = signal<Ansicht[]>([]);
  private readonly publishedList = signal<Ansicht[]>([]);
  protected readonly managementViews = computed(() => [
    ...this.list(),
    ...this.publishedList().filter((view) => !this.list().some((own) => own.id === view.id)),
  ]);
  protected canManage(view: Ansicht): boolean {
    return !this.central || this.list().some((own) => own.id === view.id);
  }
  protected readonly draft = signal<Ansicht | null>(null);
  private readonly lifecycle = inject(DestroyRef);
  private listGeneration = 0;
  private categoriesGeneration = 0;
  private catalogsGeneration = 0;
  private catalogResponseCurrent(
    epoch: number | undefined,
    generation = this.catalogsGeneration
  ): boolean {
    return (
      !this.lifecycle.destroyed &&
      epoch === this.auth.accessEpoch?.() &&
      generation === this.catalogsGeneration
    );
  }
  protected readonly dataCatalogs = [
    { id: 'indicators', label: 'Indikatoren' },
    { id: 'spatialLevels', label: 'Raumebenen' },
    { id: 'georesources', label: 'Georessourcen' },
  ] as const;
  protected readonly dataCatalogState = signal<
    Record<'indicators' | 'spatialLevels' | 'georesources', 'idle' | 'loading' | 'ready' | 'error'>
  >({ indicators: 'idle', spatialLevels: 'idle', georesources: 'idle' });

  protected async loadDataCatalog(
    kind: 'indicators' | 'spatialLevels' | 'georesources',
    fresh = true
  ) {
    if (this.dataCatalogState()[kind] === 'loading') return;
    this.dataCatalogState.update((state) => ({ ...state, [kind]: 'loading' }));
    const epoch = this.auth.accessEpoch?.();
    const generation = this.catalogsGeneration;
    const current = () => this.catalogResponseCurrent(epoch, generation);
    const data = fresh && this.data.fresh ? this.data.fresh() : this.data;
    try {
      switch (kind) {
        case 'indicators': {
          const entries = await data.indicators();
          if (!current()) return;
          this.indicators.set(entries);
          break;
        }
        case 'spatialLevels': {
          const entries = await data.spatialLevels();
          if (!current()) return;
          this.spatialLevels.set(entries);
          break;
        }
        case 'georesources': {
          const entries = await data.georesources();
          if (!current()) return;
          this.georesources.set(entries);
          break;
        }
      }
      this.dataCatalogState.update((state) => ({ ...state, [kind]: 'ready' }));
    } catch {
      if (current()) this.dataCatalogState.update((state) => ({ ...state, [kind]: 'error' }));
    }
  }

  protected readonly indicators = signal<Indicator[]>([]);
  protected readonly topics = signal<Topic[]>([]);
  protected readonly topicStatus = signal(
    'Themen werden geladen. Die Suche nach Indikatornamen ist bereits möglich.'
  );
  private async loadTopics(fresh = false) {
    const epoch = this.auth.accessEpoch?.();
    const generation = this.catalogsGeneration;
    this.topicStatus.set(
      'Themen werden geladen. Die Suche nach Indikatornamen ist bereits möglich.'
    );
    try {
      const data = fresh && this.data.fresh ? this.data.fresh() : this.data;
      const topics = await data.topics();
      if (!this.catalogResponseCurrent(epoch, generation)) return;
      this.topics.set(topics);
      this.topicStatus.set('');
    } catch {
      if (this.catalogResponseCurrent(epoch, generation))
        this.topicStatus.set(
          'Themen konnten nicht geladen werden. Suchen Sie nach dem Indikatornamen.'
        );
    }
  }
  protected readonly spatialLevels = signal<SpatialLevel[]>([]);
  protected readonly georesources = signal<Georesource[]>([]);
  protected readonly changed = signal(false);
  protected readonly message = signal<string | null>(null);
  protected readonly saveError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly validationVisible = signal(false);
  /** Pages the editor tried to leave; their problems show at the fields. */
  protected readonly checkedSteps = signal<ReadonlySet<number>>(new Set());
  protected readonly mailTouched = signal(false);
  protected readonly searchRevision = signal(0);
  private nextIndicatorKey = 0;
  protected readonly companionSelections = signal<{ key: number; name: string; id: string }[]>([]);

  protected readonly selectedIndicators = computed(() => {
    const view = this.draft();
    return view
      ? [
          ...(view.leadIndicator
            ? [{ key: 'lead', name: view.leadIndicator, id: view.leadIndicatorId ?? '' }]
            : []),
          ...this.companionSelections(),
        ]
      : [];
  });

  protected readonly excludedIndicatorIds = computed(() => [
    ...this.hierarchyIds(),
    ...this.selectedIndicators().flatMap(({ name, id }) =>
      id
        ? [id]
        : this.indicators()
            .filter((indicator) => indicator.name === name)
            .map((indicator) => indicator.id)
    ),
  ]);

  protected addSelection(indicator: Indicator | null) {
    if (
      !indicator ||
      !this.draft() ||
      !isSingleIndicator(indicator) ||
      !!indicatorUnavailableReason(
        indicator,
        this.spatialLevels(),
        this.draft()?.leadIndicator ? this.draft()?.spatialLevel : undefined,
        this.draft()?.leadIndicator ? this.effectiveYear() : undefined
      ) ||
      (!!this.draft()?.leadIndicator && !!this.companionBlocked()) ||
      this.excludedIndicatorIds().includes(indicator.id)
    )
      return;
    if (!this.draft()!.leadIndicator) {
      this.setLead(indicator);
      // Keep keyboard editing in the same search after the first pick.
      this.focusIndicator();
    } else {
      this.companionSelections.update((entries) => [
        ...entries,
        { key: this.nextIndicatorKey++, name: indicator.name, id: indicator.id },
      ]);
      this.syncCompanions();
      this.changed.set(true);
      this.message.set(this.commonContextIssue());
    }
  }

  protected removeIndicator(slot: number) {
    if (slot < 0 || slot >= this.selectedIndicators().length) return;
    let removedSource = false;
    if (slot === 0 && this.draft()?.leadIndicator) {
      const next = this.companionSelections()[0];
      removedSource =
        !!this.draft()?.timeSeriesSource &&
        this.draft()?.timeSeriesSource?.indicatorId !== next?.id;
      this.companionSelections.update((entries) => entries.slice(1));
      // Selections from older saved views survive promotion even if absent from the current catalog.
      this.draft.update((view) =>
        view
          ? {
              ...view,
              leadIndicator: next?.name ?? '',
              leadIndicatorId: next?.id || undefined,
              timeSeriesSource: removedSource ? undefined : view.timeSeriesSource,
            }
          : view
      );
    } else {
      const companionSlot = slot - (this.draft()?.leadIndicator ? 1 : 0);
      this.companionSelections.update((entries) =>
        entries.filter((_, index) => index !== companionSlot)
      );
    }
    this.syncCompanions();
    this.changed.set(true);
    this.message.set(
      removedSource
        ? 'Die bisherige Zeitreihenquelle wurde entfernt. Wählen Sie bei Bedarf eine Quelle für den neuen Hauptindikator.'
        : this.commonContextIssue()
    );
    this.focusIndicator();
  }

  private syncCompanions() {
    const chosen = this.companionSelections();
    this.draft.update((view) =>
      view
        ? {
            ...view,
            companionIndicators: chosen.map((entry) => entry.name),
            companionIndicatorIds: chosen.map((entry) => entry.id),
          }
        : view
    );
    this.normalizeIndicatorContext();
  }

  private normalizeIndicatorContext() {
    const levels = this.availableLevels();
    const years = this.moeglicheJahre();
    const hasSelection = this.selectedIndicators().length > 0;
    this.draft.update((view) =>
      view
        ? {
            ...view,
            spatialLevel:
              levels.find((level) => level.name === view.spatialLevel)?.name ??
              levels.find((level) => level.name === this.installationLevel())?.name ??
              levels[0]?.name,
            year: view.year === undefined || years.includes(view.year) ? view.year : years[0],
            timeSeriesSource: hasSelection ? view.timeSeriesSource : undefined,
          }
        : view
    );
    if (!hasSelection || this.sourceCompatibilityIssue()) this.sourceMode.set('');
    this.invalidatePreviewData();
  }

  private invalidatePreviewData() {
    ++this.previewGeneration;
    this.previewKey = '';
    this.previewDataset.set(null);
    this.previewDataState.set('idle');
  }

  private readonly indicatorPanel = viewChild(IndicatorSelectionPanel);
  private focusIndicator() {
    afterNextRender(() => this.indicatorPanel()?.focusSearch(), { injector: this.injector });
  }

  protected readonly hierarchyIds = computed(() =>
    this.indicators()
      .filter((indicator) => !isSingleIndicator(indicator))
      .map((indicator) => indicator.id)
  );

  protected fieldProblem(field: string): string | null {
    if (
      this.mediaEditor() &&
      ['quelle', 'untertitel', 'textalternative', 'bildunterschrift'].includes(field)
    ) {
      return this.mediaValidationVisible() || this.validationVisible() || this.checkedSteps().has(2)
        ? (this.pendingMediaProblems().find((problem) => problem.field === field)?.message ?? null)
        : null;
    }
    const problem = this.maengel().find((candidate) => candidate.field === field);
    if (!problem) return null;
    if (field === 'mail' && this.mailTouched()) return problem.message;
    if (field === 'kernaussage' && problem.message === this.statementTokenProblem()) return null;
    return this.validationVisible() || this.checkedSteps().has(problem.step)
      ? problem.message
      : null;
  }

  protected focusProblem(problem: EditorProblem) {
    this.validationVisible.set(true);
    this.revealProblem(problem);
  }

  /** Opens the tab of a problem and moves focus to its field. */
  private revealProblem(problem: EditorProblem) {
    const mediaFields = [
      'quelle',
      'untertitel',
      'textalternative',
      'bildunterschrift',
      'deutung',
      'hinweis',
    ];
    if (
      ['quelle', 'untertitel', 'textalternative', 'bildunterschrift'].includes(problem.field) &&
      !this.mediaEditor()
    )
      this.editMedia();
    this.setInspectorTab(
      mediaFields.includes(problem.field)
        ? 'media'
        : [
              'leit',
              'raumebene',
              'jahr',
              'unten',
              'oben',
              'zeitreihenquelle',
              'zeitreihenbeschriftung',
              'kernaussage',
            ].includes(problem.field)
          ? 'data'
          : 'content'
    );
    if (['verantwortlich', 'mail', 'geprueft'].includes(problem.field)) this.guidedStep.set(4);
    this.selectedBlock.set(
      mediaFields.includes(problem.field)
        ? 'media'
        : ['unten', 'oben'].includes(problem.field)
          ? 'glance'
          : null
    );
    afterNextRender(
      () => {
        let field = this.form()?.nativeElement.querySelector<HTMLElement>(
          `[name="${problem.field}"], [id="${problem.field}"]`
        );
        // A dependent disabled control cannot receive focus until its main source is chosen.
        if (field?.matches(':disabled'))
          field = this.form()?.nativeElement.querySelector<HTMLElement>('#leit');
        let parent = field?.parentElement;
        while (parent) {
          if (parent instanceof HTMLDetailsElement) parent.open = true;
          parent = parent.parentElement;
        }
        field?.focus();
        field?.scrollIntoView?.({ block: 'nearest' });
      },
      { injector: this.injector }
    );
  }

  /** Read-only terms derived from installation data and existing assignments. */
  protected readonly kategorien = signal<TagCategories>({
    ageCohorts: [],
    lifeSituations: [],
    topicFields: [],
  });
  protected readonly catalogState = signal<'idle' | 'loading' | 'ready' | 'error'>('loading');

  /** Existing assignments remain selectable even if the installation catalog changes. */
  protected readonly tagChoices = computed(() => {
    const choices = (field: TagListKind) => [
      ...new Set([
        ...this.kategorien()[field].map((tag) => tag.value),
        ...this.list().flatMap((view) => view[field] ?? []),
        ...(this.draft()?.[field] ?? []),
      ]),
    ];
    return { lifeSituations: choices('lifeSituations'), ageCohorts: choices('ageCohorts') };
  });

  protected async loadCategories(fresh = true) {
    this.catalogState.set('loading');
    const epoch = this.auth.accessEpoch?.();
    const generation = ++this.categoriesGeneration;
    const current = () =>
      this.catalogResponseCurrent(epoch) && generation === this.categoriesGeneration;
    try {
      const categories = await this.tags.all({ fresh });
      if (!current()) return;
      this.kategorien.set(categories);
      this.catalogState.set('ready');
    } catch {
      if (current()) this.catalogState.set('error');
    }
  }

  /** API indicator roots, shared with overview and detail rendering. */
  protected readonly themenfelder = computed(() => indicatorTopicFields(this.topics()));
  protected readonly topicFieldOf = computed(() =>
    topicFieldResolver(this.topics(), this.indicators())
  );
  protected readonly selectedTopicField = computed(() => {
    const draft = this.draft();
    if (!draft) return '';
    const field = draft.topicField.trim();
    return this.themenfelder().includes(field) ? field : '';
  });
  protected chooseTopicField(value: string) {
    if (!value || this.themenfelder().includes(value)) this.set('topicField', value);
  }

  protected readonly lead = computed(() =>
    resolveIndicator(
      this.indicators(),
      this.draft()?.leadIndicator ?? '',
      this.draft()?.leadIndicatorId
    )
  );

  private readonly resolvedSelections = computed(() =>
    this.selectedIndicators().map((entry) =>
      resolveIndicator(this.indicators(), entry.name, entry.id || undefined)
    )
  );

  /** API metadata lists levels and years separately; intersect each without inventing a matrix. */
  protected readonly availableLevels = computed(() => {
    const selected = this.resolvedSelections();
    return selected.length
      ? this.spatialLevels().filter((level) =>
          selected.every((indicator) => indicator?.spatialLevels.includes(level.name))
        )
      : [];
  });
  protected readonly moeglicheJahre = computed(() => {
    const selected = this.resolvedSelections();
    return [...new Set(selected[0]?.years ?? [])]
      .filter((year) => selected.every((indicator) => indicator?.years.includes(year)))
      .sort((a, b) => b - a);
  });
  protected readonly commonContextIssue = computed(() => {
    if (!this.selectedIndicators().length) return null;
    if (this.resolvedSelections().some((indicator) => !indicator))
      return 'Die Indikatorauswahl ist im aktuellen Katalog nicht eindeutig verfügbar. Prüfen oder entfernen Sie die betroffene Auswahl.';
    if (!this.availableLevels().length || !this.moeglicheJahre().length)
      return 'Die ausgewählten Indikatoren haben keine gemeinsame Raumebene oder keinen gemeinsamen Datenstand. Prüfen oder entfernen Sie die betroffene Auswahl. Der Entwurf kann gespeichert werden.';
    return null;
  });

  protected readonly unavailableSelectedLevel = computed(
    () =>
      !!this.draft()?.spatialLevel &&
      !this.availableLevels().some((level) => level.name === this.draft()?.spatialLevel)
  );
  protected readonly unavailableSelectedYear = computed(
    () => this.draft()?.year !== undefined && !this.moeglicheJahre().includes(this.draft()!.year!)
  );
  protected readonly effectiveYear = computed(() => this.draft()?.year ?? this.moeglicheJahre()[0]);
  protected readonly companionBlocked = computed(() => {
    const lead = this.lead();
    if (!lead) return 'Wählen Sie zuerst einen verfügbaren Hauptindikator.';
    if (this.commonContextIssue()) return this.commonContextIssue();
    return (
      indicatorUnavailableReason(
        lead,
        this.spatialLevels(),
        this.draft()?.spatialLevel,
        this.effectiveYear()
      ) ??
      (!this.availableLevels().some((level) => level.name === this.draft()?.spatialLevel)
        ? 'Wählen Sie zuerst eine gültige Raumebene und einen Datenstand.'
        : null)
    );
  });
  protected readonly sourceCompatibilityIssue = computed(() => {
    const source = this.draft()?.timeSeriesSource;
    if (!source) return null;
    if (source.indicatorId !== this.lead()?.id)
      return 'Die gespeicherte Zeitreihenquelle gehört nicht zum aktuellen Hauptindikator. Wählen Sie die Quelle erneut oder entfernen Sie die Zuordnung.';
    if (
      source.kind === 'area' &&
      !this.spatialLevels().some(
        (level) => level.id === source.spatialLevelId && level.name === this.draft()?.spatialLevel
      )
    )
      return 'Die gespeicherte Zeitreihenquelle gehört nicht zur gewählten Raumebene. Wählen Sie das Gebiet erneut oder entfernen Sie die Zuordnung.';
    return null;
  });
  protected readonly regionalSourceKinds = computed(() => {
    const values = this.lead()?.regionalReferenceValues ?? [];
    return (['regionalSum', 'regionalAverage'] as const).filter((kind) =>
      values.some((value) => typeof value[kind] === 'number' && Number.isFinite(value[kind]))
    );
  });
  protected readonly unavailableRegionalSource = computed(() => {
    const source = this.draft()?.timeSeriesSource;
    return (
      source?.kind === 'regional-reference' && !this.regionalSourceKinds().includes(source.field)
    );
  });

  constructor() {
    this.lifecycle.onDestroy(() => {
      this.clearSelectedImage();
      this.draftGeneration++;
      this.previewGeneration++;
      this.catalogsGeneration++;
      this.categoriesGeneration++;
      this.listGeneration++;
    });
    effect(() => {
      const pending = this.pendingPublication();
      if (
        pending &&
        (this.draft() !== pending.draft ||
          JSON.stringify(this.blockLayout()) !== pending.layout ||
          this.ownerOrganization() !== pending.owner ||
          this.centralIssue())
      ) {
        this.pendingPublication.set(null);
        this.saveError.set(
          'Die Bearbeitung wurde geändert. Prüfen Sie den aktuellen Stand vor der Veröffentlichung erneut.'
        );
      }
    });
    effect(() => {
      const id = this.bearbeiten();
      const target = this.list().find((view) => view.id === id);
      if (!id || !target || this.openedLink === id) return;
      this.openedLink = id;
      untracked(() => {
        if (!this.draft()) this.edit(target);
      });
    });
    let epoch = this.auth.accessEpoch?.();
    effect(() => {
      const next = this.auth.accessEpoch?.();
      if (next === epoch) return;
      epoch = next;
      this.draftGeneration++;
      this.previewGeneration++;
      this.catalogsGeneration++;
      this.categoriesGeneration++;
      this.listGeneration++;
      this.data.invalidateCatalogs?.();
      this.indicators.set([]);
      this.spatialLevels.set([]);
      this.georesources.set([]);
      this.topics.set([]);
      this.topicStatus.set('Themen müssen mit dem aktuellen Zugriff erneut geladen werden.');
      this.kategorien.set({ ageCohorts: [], lifeSituations: [], topicFields: [] });
      this.dataCatalogState.set({
        indicators: 'idle',
        spatialLevels: 'idle',
        georesources: 'idle',
      });
      this.catalogState.set('idle');
      this.loading.set(false);
      this.previewDataset.set(null);
      this.previewDataState.set('idle');
      this.list.set([]);
      this.publishedList.set([]);
      this.snapshots.clear();
      this.largePreviewOpen.set(false);
      this.centralIssue.set('conflict');
      this.saveError.set(
        'Ihre Zugriffsrechte wurden geändert. Ihre Eingaben bleiben erhalten. Melden Sie sich erneut an. Zum Laden des aktuellen Serverstands können Sie die Bearbeitung bewusst verwerfen, die zentrale Liste aktualisieren und die Ansicht erneut öffnen.'
      );
    });
    effect(() => {
      const view = this.draft();
      const lead = this.lead();
      const levels = this.availableLevels();
      const years = this.moeglicheJahre();
      const contextIssue = this.commonContextIssue();
      const key = JSON.stringify([
        view?.id,
        lead?.id,
        view?.spatialLevel,
        view?.year,
        levels.map((l) => l.id),
        years,
        contextIssue,
        this.previewReload(),
      ]);
      if (key === this.previewKey) return;
      this.previewKey = key;
      const generation = ++this.previewGeneration;
      this.previewDataset.set(null);
      this.liveChartData.set(null);
      if (!view || !lead) {
        this.previewDataState.set('idle');
        this.previewDataStatus.set('Indikator wählen, um Daten zu sehen.');
        return;
      }
      const level = levels.find((candidate) => candidate.name === view.spatialLevel);
      const year = view.year ?? years[0];
      if (contextIssue || !level || year === undefined || !years.includes(year)) {
        this.previewDataState.set('idle');
        this.previewDataStatus.set(
          contextIssue ?? 'Wählen Sie eine gültige Raumebene und einen Datenstand.'
        );
        return;
      }
      this.previewDataStatus.set('Daten werden geladen.');
      this.previewDataState.set('loading');
      void (async () => {
        try {
          const dataset = await this.data.dataset(lead.id, level.id, year, true);
          if (generation !== this.previewGeneration) return;
          this.previewYear.set(year);
          this.previewDataset.set(dataset);
          this.previewDataState.set('ready');
          this.previewDataStatus.set('');
        } catch {
          if (generation === this.previewGeneration) {
            this.data.invalidateCatalogs?.();
            this.indicators.update((items) =>
              items.map((item) => ({ ...item, regionalReferenceValues: [] }))
            );
            this.liveDraftPreview()?.discardUnavailableData();
            this.previewDataState.set('error');
            this.previewDataStatus.set(
              'Kurzvorschau nicht verfügbar. Datenwahl und große Vorschau prüfen.'
            );
          }
        }
      })();
    });
    effect(() => {
      if (!this.systemStatement() || this.saving()) return;
      const draft = this.draft();
      if (!draft) return;
      const example = initialStatementExample(this.statementPlaceholders());
      if (draft.keyStatement !== example)
        untracked(() =>
          this.draft.update((current) =>
            current ? { ...current, keyStatement: example } : current
          )
        );
    });
    void this.refreshList(false);
    for (const catalog of this.dataCatalogs) void this.loadDataCatalog(catalog.id, false);
    void this.loadTopics();
    void this.loadCategories(false);
  }

  // ---- Selection and creation --------------------------------------------

  protected async edit(a: Ansicht, confirmedReload = false) {
    if (!confirmedReload) {
      const allowed = this.canLeave();
      if (!(typeof allowed === 'boolean' ? allowed : await allowed)) return;
    }
    if (this.central && !this.snapshots.has(a.id)) return;
    this.draftGeneration++;
    this.systemStatement.set(false);
    this.resetMediaEditor();
    this.openedSnapshot = this.central ? this.snapshots.get(a.id)! : null;
    this.uploadUncertain.set(false);
    this.uploadStatus.set('');
    this.sourceMode.set(
      a.timeSeriesSource?.kind === 'regional-reference'
        ? a.timeSeriesSource.field
        : (a.timeSeriesSource?.kind ?? '')
    );
    this.selectedOwnerOrganization.set('');
    this.centralIssue.set(null);
    this.resetBlockLayout();
    this.searchRevision.update((revision) => revision + 1);
    const lead = a.leadIndicatorId
      ? resolveIndicator(this.indicators(), a.leadIndicator, a.leadIndicatorId)
      : undefined;
    const companions = (a.companionIndicators ?? []).map((name, index) => {
      const id = a.companionIndicatorIds?.[index];
      const indicator = id ? resolveIndicator(this.indicators(), name, id) : undefined;
      return { name: indicator?.name ?? name, id: id || '' };
    });
    this.draft.set(
      normalizeTopicView({
        ...a,
        leadIndicator: lead?.name ?? a.leadIndicator,
        companionIndicators: companions.map((entry) => entry.name),
      })
    );
    this.companionSelections.set(
      companions.map((entry) => ({
        ...entry,
        key: this.nextIndicatorKey++,
      }))
    );
    this.changed.set(false);
    this.message.set(null);
    this.saveError.set(null);
    this.validationVisible.set(false);
    this.checkedSteps.set(new Set());
    this.mailTouched.set(false);
    this.serverProblems.set([]);
    this.selectContent();
  }

  protected async neu() {
    if (this.central && !this.globalAdmin() && !this.ownerOrganizations().length) return;
    const allowed = this.canLeave();
    if (!(typeof allowed === 'boolean' ? allowed : await allowed)) return;
    this.selectedOwnerOrganization.set('');
    this.uploadStatus.set('');
    this.uploadUncertain.set(false);
    this.sourceMode.set('');
    this.draftGeneration++;
    this.resetMediaEditor();
    this.openedSnapshot = null;
    this.systemStatement.set(true);
    this.centralIssue.set(null);
    this.resetBlockLayout();
    this.companionSelections.set([]);
    this.searchRevision.update((revision) => revision + 1);
    this.draft.set({
      schemaVersion: 1,
      id: `ansicht-${Date.now()}`,
      published: false,
      topicField: '',
      question: '',
      teaser: '',
      leadIndicator: '',
      companionIndicators: [],
      ageCohorts: [],
      lifeSituations: [],
      spatialLevel: undefined,
      keyStatement: '',
      interpretation: '',
      caveat: '',
      owner: '',
      ownerMail: '',
      lastReviewed: '',
    });
    this.changed.set(true);
    this.message.set(null);
    this.saveError.set(null);
    this.validationVisible.set(false);
    this.checkedSteps.set(new Set());
    this.mailTouched.set(false);
    this.serverProblems.set([]);
    this.selectContent();
  }

  protected async close() {
    const allowed = this.canLeave();
    if (!(typeof allowed === 'boolean' ? allowed : await allowed)) return;
    this.draft.set(null);
    this.resetMediaEditor();
    this.message.set(null);
  }

  /**
   * Asks for confirmation before discarding unsaved changes.
   *
   * The route guard also calls this when the user leaves the page. See app.routes.ts.
   */
  protected protectUnsaved(event: BeforeUnloadEvent) {
    if (this.changed() || this.pendingMediaChanges() || this.uploading() || this.saving()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  protected readonly leaveDialogOpen = signal(false);
  private leavePending = false;
  private leaveDecision: ((choice: 'save' | 'discard' | 'stay') => void) | null = null;

  protected resolveLeave(choice: 'save' | 'discard' | 'stay') {
    const resolve = this.leaveDecision;
    this.leaveDecision = null;
    this.leaveDialogOpen.set(false);
    resolve?.(choice);
  }

  canLeave(): boolean | Promise<boolean> {
    if (this.saving() || this.uploading() || this.leavePending) return false;
    if (!this.changed() && !this.pendingMediaChanges()) return true;
    this.leavePending = true;
    this.leaveDialogOpen.set(true);
    const decision = new Promise<'save' | 'discard' | 'stay'>((resolve) => {
      this.leaveDecision = resolve;
    });
    return decision
      .then(async (choice) => {
        if (choice === 'stay') return false;
        if (this.saving() || this.uploading()) return false;
        if (choice === 'discard') {
          this.resetMediaEditor();
          this.changed.set(false);
          return true;
        }
        await this.save(false);
        // An error, uncertain write, blocked owner or newer input keeps the editor open.
        return (
          !this.changed() &&
          !this.pendingMediaChanges() &&
          !this.saveError() &&
          !this.centralIssue()
        );
      })
      .finally(() => {
        this.leavePending = false;
      });
  }

  // ---- Editing fields -----------------------------------------------------

  /** Sets a field on a new object so the preview updates. */
  protected set<K extends keyof Ansicht>(field: K, value: Ansicht[K]) {
    this.serverProblems.set([]);
    if (field === 'keyStatement') this.systemStatement.set(false);
    if (field === 'spatialLevel' || field === 'year') this.invalidatePreviewData();
    this.draft.update((e) => (e ? { ...e, [field]: value } : e));
    this.changed.set(true);
    this.message.set(null);
  }

  /**
   * When the lead indicator changes, reset any spatial unit or year it does not support.
   */
  protected setLead(neu: Indicator | null) {
    if (neu && (!isSingleIndicator(neu) || indicatorUnavailableReason(neu, this.spatialLevels())))
      return;
    const previous = this.draft();
    const firstSelection = !!neu && !!previous && !previous.leadIndicator;
    const available = neu
      ? this.spatialLevels().filter((level) => neu.spatialLevels.includes(level.name))
      : [];
    const preserveLevel =
      firstSelection && available.some((level) => level.name === previous.spatialLevel);
    const name = neu?.name ?? '';
    if (!neu || neu.id !== this.draft()?.leadIndicatorId) this.sourceMode.set('');
    this.draft.update((e) =>
      e
        ? {
            ...e,
            leadIndicator: name,
            leadIndicatorId: neu?.id,
            timeSeriesSource: neu && neu.id === e.leadIndicatorId ? e.timeSeriesSource : undefined,
            companionIndicators: e.companionIndicators?.filter(
              (indicator, index) =>
                !neu ||
                resolveIndicator(this.indicators(), indicator, e.companionIndicatorIds?.[index])
                  ?.id !== neu.id
            ),
            companionIndicatorIds: e.companionIndicators?.flatMap((indicator, index) => {
              const id = resolveIndicator(
                this.indicators(),
                indicator,
                e.companionIndicatorIds?.[index]
              )?.id;
              return neu && id === neu.id ? [] : [e.companionIndicatorIds?.[index] ?? ''];
            }),
          }
        : e
    );
    if (neu?.id !== this.draft()?.timeSeriesSource?.indicatorId) this.sourceMode.set('');
    this.changed.set(true);
    const remaining = this.companionSelections().filter(
      (entry) => !neu || resolveIndicator(this.indicators(), entry.name, entry.id)?.id !== neu.id
    );
    this.companionSelections.set(remaining);
    this.syncCompanions();
    this.message.set(this.commonContextIssue());
    if (firstSelection && !preserveLevel) {
      // A slow installation default may refine only this untouched automatic choice.
      // Every subsequent edit replaces the draft object and cancels that refinement.
      const automaticDraft = this.draft();
      const generation = this.draftGeneration;
      void this.installationLevelReady.then((fallback) => {
        if (this.draft() !== automaticDraft || generation !== this.draftGeneration) return;
        const level = this.availableLevels().find((candidate) => candidate.name === fallback);
        if (level && level.name !== automaticDraft?.spatialLevel)
          this.set('spatialLevel', level.name);
      });
    }
  }

  /** Toggles a location selection. Up to three locations can be selected. */
  protected togglePlaces(name: string, an: boolean) {
    const list = [...(this.draft()?.georesources ?? [])];
    const i = list.indexOf(name);
    if (an && i < 0) list.push(name);
    if (!an && i >= 0) list.splice(i, 1);
    this.set('georesources', list.length ? list : undefined);
  }

  protected isChosen(name: string): boolean {
    return (this.draft()?.georesources ?? []).includes(name);
  }

  /**
   * Toggles a catalog age cohort or life situation for the current topic view.
   * New categories are added in the catalog.
   */
  protected toggleTag(feld: TagListKind, wert: string, an: boolean) {
    const list = [...(this.draft()?.[feld] ?? [])];
    const i = list.indexOf(wert);
    if (an && i < 0) list.push(wert);
    if (!an && i >= 0) list.splice(i, 1);
    this.set(feld, list.length ? list : undefined);
  }

  protected setYear(value: string) {
    this.set('year', value ? Number(value) : undefined);
  }

  // ---- Media --------------------------------------------------------------

  /** Field labels specific to each media type. */
  protected readonly mediaKinds = [
    { kind: 'image', knopf: 'Bild', titel: 'Bild' },
    { kind: 'video', knopf: 'Video', titel: 'Video' },
    { kind: 'external', knopf: 'Weiterführender Link', titel: 'Weiterführender Link' },
  ] as const;

  protected mediaTitle(kind: MediaKind | undefined) {
    return this.mediaKinds.find((m) => m.kind === (kind ?? 'image'))?.titel ?? 'Medium';
  }

  protected addMedia(kind: MediaKind) {
    if (
      this.draft()?.media ||
      this.uploading() ||
      this.saving() ||
      this.centralIssue() ||
      this.pendingMediaChanges()
    )
      return;
    this.openMediaEditor({ kind, source: '', caption: '', altText: '' }, false);
  }

  private openMediaEditor(media: Media, editing: boolean) {
    this.mediaValidationVisible.set(false);
    this.mediaEditorInitial = JSON.stringify(media);
    this.mediaEditorGeneration++;
    this.clearSelectedImage();
    this.mediaEditor.set({ ...media });
    this.editingMedia.set(editing);
    this.uploadStatus.set('');
  }

  protected editMedia() {
    const media = this.draft()?.media;
    if (media && !this.uploading() && !this.pendingMediaChanges())
      this.openMediaEditor(media, true);
  }

  private resetMediaEditor() {
    this.mediaValidationVisible.set(false);
    this.mediaEditorGeneration++;
    this.clearSelectedImage();
    this.mediaEditor.set(null);
    this.editingMedia.set(false);
  }

  protected closeMediaEditor() {
    if (this.uploading()) return;
    this.resetMediaEditor();
    this.uploadStatus.set('');
  }

  private blockPendingMedia(): boolean {
    if (!this.pendingMediaChanges()) return false;
    this.saveError.set(
      'Übernehmen oder schließen Sie zuerst die Eingabe im Medienformular. Die Ansicht wurde nicht gespeichert.'
    );
    this.guidedStep.set(2);
    this.inspectorTab.set('media');
    return true;
  }

  protected readonly authorizeDraftExport = async () => {
    const draft = this.draft();
    const generation = this.draftGeneration;
    const snapshot = this.openedSnapshot;
    if (
      !draft ||
      this.pendingMediaChanges() ||
      this.uploading() ||
      this.saving() ||
      this.centralIssue()
    )
      throw new Error(
        'Übernehmen oder schließen Sie zuerst die Medieneingabe und prüfen Sie den aktuellen Entwurf.'
      );
    await this.auth.requireEditorSession();
    if (this.central) {
      if (!snapshot)
        throw new Error('Speichern Sie den Entwurf vor dem PDF-Export zuerst zentral.');
      const current = await this.central.get(snapshot.id);
      if (current.revision !== snapshot.revision)
        throw new Error(
          'Der zentrale Entwurf wurde geändert. Laden Sie den Serverstand vor dem PDF-Export bewusst neu.'
        );
    }
    if (
      generation !== this.draftGeneration ||
      draft !== this.draft() ||
      snapshot !== this.openedSnapshot ||
      this.centralIssue()
    )
      throw new Error(
        'Der Entwurf oder seine Zugriffsrechte wurden geändert. Öffnen Sie die PDF-Vorschau erneut.'
      );
  };

  protected removeMedia() {
    if (this.uploading()) return;
    this.resetMediaEditor();
    this.set('media', undefined);
  }

  protected setMedia(field: 'source' | 'captionsFile' | 'caption' | 'altText', value: string) {
    const m = this.mediaEditor();
    if (!m || this.uploading()) return;
    if (field === 'source') this.clearSelectedImage();
    this.mediaEditor.set({
      ...m,
      [field]: value,
      ...(field === 'source' && m.media ? { media: undefined } : {}),
    });
  }

  protected setThreshold(field: 'lowerBound' | 'upperBound', value: number | null) {
    // Angular's NumberValueAccessor emits a number, or null when the field is cleared.
    const number = value ?? 0;
    const alt = this.draft()?.thresholds;
    this.set('thresholds', {
      lowerBound: alt?.lowerBound ?? 0,
      upperBound: alt?.upperBound ?? 0,
      favourable: alt?.favourable ?? 'none',
      ...(alt?.wording ? { wording: alt.wording } : {}),
      [field]: Number.isFinite(number) ? number : 0,
    });
  }

  protected setRating(value: string) {
    const alt = this.draft()?.thresholds;
    this.set('thresholds', {
      lowerBound: alt?.lowerBound ?? 0,
      upperBound: alt?.upperBound ?? 0,
      favourable: value as 'low' | 'high' | 'none',
      wording:
        value === 'none'
          ? (alt?.wording ?? { low: 'niedrig', middle: 'mittel', high: 'hoch' })
          : undefined,
    });
  }

  protected setWording(level: 'low' | 'middle' | 'high', value: string) {
    const alt = this.draft()?.thresholds;
    if (!alt) return;
    this.set('thresholds', {
      ...alt,
      wording: {
        low: alt.wording?.low ?? '',
        middle: alt.wording?.middle ?? '',
        high: alt.wording?.high ?? '',
        [level]: value,
      },
    });
  }

  protected addThresholds() {
    this.set('thresholds', {
      lowerBound: 0,
      upperBound: 0,
      favourable: 'none',
      wording: { low: 'niedrig', middle: 'mittel', high: 'hoch' },
    });
  }

  protected removeThresholds() {
    this.set('thresholds', undefined);
  }

  /** Inserts a placeholder at the caret. */
  protected insertPlaceholder(field: HTMLTextAreaElement, mark: string) {
    if (!this.statementPlaceholders().some((placeholder) => placeholder.mark === mark)) return;
    const von = field.selectionStart ?? field.value.length;
    const bis = field.selectionEnd ?? von;
    const neu = field.value.slice(0, von) + mark + field.value.slice(bis);
    // Update the native value before restoring the caret, even before Angular renders.
    field.value = neu;
    this.set('keyStatement', neu);
    queueMicrotask(() => {
      field.focus();
      field.setSelectionRange(von + mark.length, von + mark.length);
    });
  }

  // ---- Validation and saving ----------------------------------------------

  /** Outstanding requirements for publishing the topic view. */
  protected readonly maengel = computed(() => {
    const e = this.draft();
    if (!e) return [];
    const problems = [
      ...editorProblems({ ...e, topicField: this.selectedTopicField() }),
      ...this.serverProblems(),
    ];
    const entries = this.selectedIndicators();
    const resolved = entries.map((entry) =>
      resolveIndicator(this.indicators(), entry.name, entry.id || undefined)
    );
    resolved.forEach((indicator, index) => {
      const reason = indicator
        ? indicatorUnavailableReason(
            indicator,
            this.spatialLevels(),
            e.spatialLevel,
            this.effectiveYear()
          )
        : 'Im aktuellen Katalog nicht eindeutig verfügbar';
      if (reason)
        problems.push({
          field: 'leit',
          step: 1,
          message: `${entries[index]!.name}. ${reason}. Auswahl prüfen oder entfernen.`,
        });
    });
    if (this.commonContextIssue())
      problems.push({ field: 'leit', step: 1, message: this.commonContextIssue()! });
    if (e.spatialLevel && !this.availableLevels().some((level) => level.name === e.spatialLevel))
      problems.push({
        field: 'raumebene',
        step: 1,
        message: 'Die gewählte Raumebene ist für die ausgewählten Indikatoren nicht verfügbar.',
      });
    if (e.year !== undefined && !this.moeglicheJahre().includes(e.year))
      problems.push({
        field: 'jahr',
        step: 1,
        message: 'Der gewählte Datenstand ist für die ausgewählten Indikatoren nicht verfügbar.',
      });
    if (this.sourceCompatibilityIssue())
      problems.push({
        field: 'zeitreihenquelle',
        step: 1,
        message: this.sourceCompatibilityIssue()!,
      });
    if (e.timeSeriesSource?.kind === 'area' && !this.sourceCompatibilityIssue()) {
      const source = e.timeSeriesSource;
      const dataset = this.statementDataset();
      let message: string | null = null;
      if (!dataset || dataset.spatialLevel.id !== source.spatialLevelId) {
        message =
          this.previewDataState() === 'error'
            ? 'Die Prüfung der Zeitreihenquelle ist nicht abgeschlossen. Gebiete konnten nicht geladen werden. Laden Sie die Gebiete erneut.'
            : 'Die Prüfung der Zeitreihenquelle ist nicht abgeschlossen. Warten Sie auf aktuelle Gebietsdaten oder prüfen Sie die Datenwahl.';
      } else {
        const matches = dataset.rows.filter((row) => row.area.id === source.areaId).length;
        if (matches === 0)
          message =
            'Das gespeicherte Zeitreihengebiet fehlt in den aktuellen Daten. Wählen Sie ein anderes Gebiet oder entfernen Sie die Zuordnung.';
        else if (matches > 1)
          message =
            'Das gespeicherte Zeitreihengebiet ist in den aktuellen Daten nicht eindeutig verfügbar. Wählen Sie ein anderes Gebiet oder entfernen Sie die Zuordnung.';
      }
      if (message) problems.push({ field: 'zeitreihenquelle', step: 1, message });
    }
    if (this.unavailableRegionalSource())
      problems.push({
        field: 'zeitreihenquelle',
        step: 1,
        message:
          'Die gespeicherte regionale Zeitreihenquelle enthält keine verfügbaren Zahlen. Wählen Sie eine andere Quelle oder entfernen Sie die Zuordnung.',
      });
    const selected = resolved.filter((indicator): indicator is Indicator => !!indicator);
    if (selected.some((indicator) => !isSingleIndicator(indicator)))
      problems.push({
        field: 'leit',
        step: 1,
        message:
          'Die Auswahl enthält einen anhand der Metadaten erkennbaren Index oder Leitindikator. Wählen Sie Einzelindikatoren.',
      });
    if (e.timeSeriesSource && !e.timeSeriesSource.label.trim())
      problems.push({
        field: 'zeitreihenbeschriftung',
        step: 1,
        message: 'Die Beschriftung der Zeitreihenquelle fehlt.',
      });
    if (new Set(selected.map((indicator) => indicator.id)).size !== selected.length)
      problems.push({
        field: 'leit',
        step: 1,
        message: 'Ein Indikator ist mehrfach ausgewählt. Entfernen Sie die doppelte Auswahl.',
      });
    if (this.unavailableStatementTokens().length)
      problems.push({
        field: 'kernaussage',
        step: 1,
        message: this.statementTokenProblem(),
      });
    return problems;
  });

  protected readonly serverProblems = signal<EditorProblem[]>([]);
  protected readonly sourceMode = signal('');
  protected readonly sourceAreas = computed(() => this.previewDataset()?.rows ?? []);
  protected readonly sourceAreaStatus = computed(() => {
    switch (this.previewDataState()) {
      case 'loading':
        return 'Gebiete werden geladen.';
      case 'error':
        return 'Gebiete konnten nicht geladen werden. Versuchen Sie es erneut.';
      case 'ready':
        return this.sourceAreas().length ? '' : 'Keine Gebiete für diese Auswahl verfügbar.';
      default:
        return 'Gebiete sind derzeit nicht verfügbar. Prüfen Sie die Datenwahl.';
    }
  });
  protected retrySourceAreas() {
    if (
      this.previewDataState() === 'error' ||
      (this.previewDataState() === 'ready' && !this.sourceAreas().length)
    )
      this.previewReload.update((attempt) => attempt + 1);
  }
  protected readonly sourceAreaOutsideSelection = computed(() => {
    const source = this.draft()?.timeSeriesSource;
    return (
      source?.kind === 'area' && !this.sourceAreas().some((row) => row.area.id === source.areaId)
    );
  });
  private readonly actionError = viewChild<ElementRef<HTMLElement>>('actionError');
  private readonly actionStatus = viewChild<ElementRef<HTMLElement>>('actionStatus');
  private focusStatus() {
    afterNextRender(
      () => {
        (this.draft() ? this.actionStatus() : this.managementHeading())?.nativeElement.focus();
      },
      { injector: this.injector }
    );
  }

  protected setSourceKind(kind: string) {
    if (
      (kind === 'regionalSum' || kind === 'regionalAverage') &&
      !this.regionalSourceKinds().includes(kind)
    )
      return;
    this.sourceMode.set(kind);
    const indicatorId = this.draft()?.leadIndicatorId;
    if (!indicatorId || (kind !== 'regionalSum' && kind !== 'regionalAverage')) {
      this.set('timeSeriesSource', undefined);
      return;
    }
    this.set('timeSeriesSource', {
      kind: 'regional-reference',
      indicatorId,
      field: kind,
      label: kind === 'regionalSum' ? 'Regionale Summe' : 'Regionaler Durchschnitt',
    });
  }

  protected setSourceArea(id: string) {
    const dataset = this.previewDataset();
    const area = dataset?.rows.find((row) => row.area.id === id)?.area;
    const indicatorId = this.draft()?.leadIndicatorId;
    if (
      !dataset ||
      !area ||
      !indicatorId ||
      this.previewDataState() !== 'ready' ||
      dataset.indicator.id !== indicatorId ||
      dataset.spatialLevel.name !== this.draft()?.spatialLevel ||
      this.previewYear() !== this.effectiveYear() ||
      !!this.commonContextIssue()
    ) {
      this.set('timeSeriesSource', undefined);
      return;
    }
    this.set('timeSeriesSource', {
      kind: 'area',
      indicatorId,
      spatialLevelId: dataset.spatialLevel.id,
      areaId: area.id,
      label: area.name,
    });
  }

  protected setSourceLabel(label: string) {
    const source = this.draft()?.timeSeriesSource;
    if (source) this.set('timeSeriesSource', { ...source, label });
  }

  protected setVisibility(isPublic: boolean) {
    if (this.draft()?.isPublic === isPublic) return;
    this.set('isPublic', isPublic);
  }

  protected async copyLink() {
    if (!this.openedSnapshot?.publication.snapshot) return;
    try {
      await navigator.clipboard.writeText(
        new URL('/ansicht/' + this.openedSnapshot.id, location.origin).href
      );
      this.message.set('Link kopiert');
      this.focusStatus();
    } catch {
      this.saveError.set(
        'Der Link konnte nicht kopiert werden. Öffnen Sie die Ansicht und kopieren Sie die Adresse.'
      );
    }
  }

  protected async confirmPublication(choice: 'save' | 'discard' | 'stay') {
    const pending = this.pendingPublication();
    this.pendingPublication.set(null);
    if (choice !== 'save' || !pending) return;
    if (
      pending.draft !== this.draft() ||
      pending.generation !== this.draftGeneration ||
      pending.snapshot !== this.openedSnapshot ||
      pending.layout !== JSON.stringify(this.blockLayout()) ||
      pending.owner !== this.ownerOrganization() ||
      this.centralIssue()
    ) {
      this.saveError.set(
        'Die Bearbeitung wurde geändert. Prüfen Sie den aktuellen Stand vor der Veröffentlichung erneut.'
      );
      return;
    }
    await this.save(true, true);
  }

  protected async publication(published: boolean) {
    if (published) return this.save(true);
    if (
      this.blockPendingMedia() ||
      !this.draft() ||
      this.saving() ||
      this.uploading() ||
      this.centralIssue()
    )
      return;
    const snapshot = this.openedSnapshot;
    const input = this.draft()!;
    const generation = this.draftGeneration;
    if (this.central && !snapshot?.publication.snapshot) return;
    this.saving.set(true);
    this.saveError.set(null);
    this.message.set(null);
    try {
      if (this.central && snapshot) {
        const result = await this.central.publication(snapshot, false);
        if (generation !== this.draftGeneration) return;
        this.acceptSnapshot(result, input, false);
      } else {
        await this.store.withdraw?.(input.id);
        if (generation !== this.draftGeneration) return;
        this.draft.update((current) => (current ? { ...current, published: false } : current));
        this.list.set(await (this.store.drafts?.() ?? this.store.all()));
      }
      this.message.set('Veröffentlichung zurückgezogen');
      this.focusStatus();
    } catch (error) {
      if (generation === this.draftGeneration) {
        if (this.central) this.centralFailure(error);
        else this.saveError.set('Zurückziehen fehlgeschlagen. Ihre Eingaben bleiben erhalten.');
      }
    } finally {
      this.saving.set(false);
    }
  }

  private acceptSnapshot(result: DraftSnapshot, input: Ansicht, savedCurrent: boolean) {
    const view = this.snapshotView(result);
    this.openedSnapshot = result;
    this.snapshots.set(result.id, result);
    this.publishedList.update((list) => list.filter((item) => item.id !== result.id));
    this.list.update((list) => [...list.filter((item) => item.id !== result.id), view]);
    if (this.draft() === input && savedCurrent) {
      this.draft.set(view);
      this.changed.set(false);
    } else {
      this.draft.update((current) =>
        current
          ? {
              ...current,
              id: result.id,
              schemaVersion: 1,
              published: view.published,
              lastReviewed: result.content.lastReviewed,
            }
          : current
      );
    }
  }

  protected async save(publish: boolean, confirmed = false) {
    const input = this.draft();
    if (!input || this.saving() || this.uploading()) return;
    if (this.blockPendingMedia()) return;
    if (this.central && (this.centralIssue() || this.centralCreateBlocked())) return;
    // These source fields belong to the persisted contract, including drafts.
    const sourceProblem = this.maengel().find(
      (problem) =>
        problem.field === 'zeitreihenbeschriftung' ||
        (problem.field === 'zeitreihenquelle' && !!this.sourceCompatibilityIssue())
    );
    if (!publish && sourceProblem) {
      this.focusProblem(sourceProblem);
      return;
    }
    if (publish && this.maengel().length) {
      this.focusProblem(this.maengel()[0]);
      return;
    }
    if (publish && !confirmed) {
      this.pendingPublication.set({
        draft: input,
        generation: this.draftGeneration,
        snapshot: this.openedSnapshot,
        layout: JSON.stringify(this.blockLayout()),
        owner: this.ownerOrganization(),
      });
      return;
    }
    const generation = this.draftGeneration;
    this.saving.set(true);
    this.saveError.set(null);
    this.message.set(null);
    try {
      const view = normalizeTopicView({
        ...input,
        ...(Array.isArray(input.layout)
          ? { layout: mergeBlockLayout(input.layout, this.blockLayout()) }
          : {}),
        published: publish,
      });
      if (this.central) {
        const result = this.openedSnapshot
          ? publish
            ? await this.central.publication(this.openedSnapshot, true, !!view.isPublic, view)
            : await this.central.update(this.openedSnapshot, view)
          : await this.central.create(view, this.ownerOrganization(), publish);
        if (generation !== this.draftGeneration) return;
        const newer = this.draft() !== input;
        this.systemStatement.set(false);
        this.acceptSnapshot(result, input, true);
        if (input.media?.media && !this.uploadUncertain())
          this.uploadStatus.set('Bildzuordnung zentral gespeichert.');
        this.message.set(
          newer
            ? publish
              ? 'Bestätigter Stand veröffentlicht. Neuere Änderungen sind noch ungespeichert.'
              : 'Vorheriger Stand zentral gespeichert. Neuere Änderungen sind noch ungespeichert.'
            : publish
              ? 'Veröffentlicht'
              : 'Entwurf gespeichert. Eine bestehende Veröffentlichung bleibt erhalten.'
        );
        if (!newer) this.draft.set(null);
      } else {
        // Local mode has no trusted server clock; explicitly use the browser's Berlin calendar.
        const stored = publish
          ? {
              ...view,
              lastReviewed: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(
                new Date()
              ),
            }
          : view;
        await this.store.save(stored);
        if (generation !== this.draftGeneration) return;
        this.systemStatement.set(false);
        this.list.set(await (this.store.drafts?.() ?? this.store.all()));
        if (this.draft() === input) {
          this.changed.set(false);
          this.draft.set(null);
          this.message.set(
            publish
              ? 'Lokal veröffentlicht'
              : 'Entwurf gespeichert. Eine bestehende Veröffentlichung bleibt erhalten.'
          );
        } else {
          if (publish)
            this.draft.update((current) =>
              current ? { ...current, published: true, lastReviewed: stored.lastReviewed } : current
            );
          this.message.set(
            'Vorheriger Stand lokal gespeichert. Neuere Änderungen sind noch ungespeichert.'
          );
        }
      }
      this.focusStatus();
    } catch (error) {
      if (generation !== this.draftGeneration) return;
      if (this.central) this.centralFailure(error);
      else
        this.saveError.set(
          error instanceof SessionRequiredError || error instanceof ViewContractError
            ? error.message
            : 'Speichern fehlgeschlagen. Der Browser konnte den Stand nicht ablegen. Ihre Eingaben bleiben erhalten. Prüfen Sie den Browserspeicher und versuchen Sie es erneut.'
        );
    } finally {
      this.saving.set(false);
    }
  }

  protected async remove(a: Ansicht) {
    if (this.saving() || (this.central && this.centralIssue())) return;
    if (this.draft()?.id === a.id && !(await this.canLeave())) return;
    if (!confirm(`Themenansicht „${a.question || a.id}" endgültig löschen?`)) return;
    if (this.central) {
      const snapshot = this.draft()?.id === a.id ? this.openedSnapshot : this.snapshots.get(a.id);
      if (!snapshot) return;
      this.saving.set(true);
      try {
        await this.central.remove(snapshot);
        this.snapshots.delete(a.id);
        this.publishedList.update((list) => list.filter((view) => view.id !== a.id));
        this.list.update((list) => list.filter((view) => view.id !== a.id));
        if (this.draft()?.id === a.id) {
          this.draft.set(null);
          this.changed.set(false);
        }
        this.saveError.set(null);
      } catch (error) {
        this.centralFailure(error);
      } finally {
        this.saving.set(false);
      }
      return;
    }
    try {
      await this.store.remove(a.id);
      this.list.set(await this.store.all());
      if (this.draft()?.id === a.id) this.draft.set(null);
      this.saveError.set(null);
    } catch (error) {
      this.saveError.set(
        error instanceof SessionRequiredError || error instanceof ViewContractError
          ? error.message
          : 'Löschen fehlgeschlagen. Der Browser konnte die Änderung nicht speichern. Versuchen Sie es erneut.'
      );
    }
  }

  protected async reset() {
    if (this.central) return;
    if (!confirm('Alle eigenen Änderungen verwerfen und die Beispielansichten wiederherstellen?'))
      return;
    try {
      await this.store.reset();
      this.list.set(await this.store.all());
      this.draft.set(null);
      this.saveError.set(null);
      this.message.set('Auf den Ausgangsstand zurückgesetzt');
    } catch (error) {
      this.saveError.set(
        error instanceof SessionRequiredError || error instanceof ViewContractError
          ? error.message
          : 'Zurücksetzen fehlgeschlagen. Der Browser konnte den gespeicherten Stand nicht entfernen. Versuchen Sie es erneut.'
      );
    }
  }
}
