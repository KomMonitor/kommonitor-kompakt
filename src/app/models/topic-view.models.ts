/**
 * Description of a topic view.
 *
 * Deliberately plain data: this is exactly the structure the view editor
 * produces and stores. The presentation layer knows only this structure,
 * never where it came from.
 */
import type { PreviewBlock } from 'app/util/preview-block-layout';
import type { Thresholds } from 'app/util/thresholds';

/**
 * Which kind of media is embedded.
 *
 * Videos use native playback with WebVTT captions. External content stays
 * an explicit link until an embedding policy is commissioned.
 */
export type MediaKind = 'image' | 'video' | 'external';

export interface CentralMediaReference {
  kind: 'central';
  mediaId: string;
  contentType: string;
}

export interface Media {
  /** Central image reference on this media block. Never a token or object URL. */
  media?: CentralMediaReference;
  /** Missing means "image", so older drafts stay readable. */
  kind?: MediaKind;
  /**
   * Address of the media file. Leave empty to show a placeholder.
   * A central reference, when present, supplies the displayed image instead.
   */
  source?: string;
  /**
   * Address of a captions file (WebVTT). Video only.
   *
   * Publication requires captions for prerecorded video with audio under WCAG 2.1
   * success criterion 1.2.2.
   */
  captionsFile?: string;
  caption: string;
  /** Image alternative; visible text alternative for video and external content. */
  altText: string;
}

/** Requires indicatorId === leadIndicatorId. No inferred field, city area or aggregation. */
export type TimeSeriesSource =
  | {
      kind: 'regional-reference';
      indicatorId: string;
      field: 'regionalSum' | 'regionalAverage';
      /** Editorially confirmed scope, for example Gesamtstadt Essen. */
      label: string;
    }
  | {
      kind: 'area';
      indicatorId: string;
      spatialLevelId: string;
      areaId: string;
      label: string;
    };

export interface TopicView {
  /** Version of the local view format, absent in views saved before this field existed. */
  schemaVersion?: 1;
  id: string;
  /** Optional local UI arrangement, absent in views saved before this field existed. */
  layout?: readonly PreviewBlock[];
  /**
   * Drafts appear in the editorial area only, never in the topic overview.
   * Missing means the view counts as published.
   */
  published?: boolean;
  /** Central publication visibility, never a grant of write access. */
  isPublic?: boolean;
  /** Topic field for the overview, for example "Alter & Pflege". */
  topicField: string;

  /**
   * Age cohorts this view is about, for example "Senioren".
   *
   * KomMonitor has no field for this anywhere — neither Essen's nor
   * Recklinghausen's data stages it the same way, so there is nothing to
   * read it from. The editorial side assigns it freely per view instead,
   * picking from what earlier views already used or adding a new one.
   *
   * Age cohorts and life situations are stored separately.
   */
  ageCohorts?: string[];
  /** Life situations this view is about, for example "Menschen mit Transferleistungsbezug". See `ageCohorts`. */
  lifeSituations?: string[];
  /** The question this view answers. It is the heading. */
  question: string;
  /** Short description for the card in the topic overview. */
  teaser: string;

  /** The indicator that carries the answer. It gets the map and the ranking. */
  leadIndicator: string;
  /** Optional dataset identity; names remain readable in views saved before dataset identities were stored. */
  leadIndicatorId?: string;
  /** Explicit source for the lead indicator's trend. Absent means unavailable city values. */
  timeSeriesSource?: TimeSeriesSource;
  /**
   * Companion indicators provide context as standalone figures.
   * The editor adds and removes companion fields as needed.
   */
  companionIndicators?: string[];
  /** Aligned with companionIndicators. Empty entries retain name resolution for older saved views. */
  companionIndicatorIds?: string[];

  /**
   * Which spatial level the view is drawn on, for example
   * "Stadtteile Essen".
   *
   * The editorial side has to set this, because the written text names the
   * level and because the figures change with it: on Essen data the same
   * indicator spans 13 percentage points across districts, 22 across
   * quarters and 28 across sub-quarters.
   *
   * Missing means the installation default from the Client Config applies
   * (initialSpatialUnitName), otherwise the first matching level.
   */
  spatialLevel?: string;

  /**
   * Fixed reference date, for a committee paper for instance. Without it the
   * view always shows the most recent year available and stays current.
   */
  year?: number;

  /**
   * Places drawn on the map, such as care homes or advice centres.
   * Editors select georesources alongside indicators.
   *
   * They answer what a figure alone cannot: do many affected people live
   * here, and is there any provision for them nearby?
   */
  georesources?: string[];

  thresholds?: Thresholds;

  /**
   * The answer in one sentence. The editorial side writes the sentence, the
   * application fills the figures in from the data. Available placeholders
   * are listed in util/facts.ts.
   */
  keyStatement: string;
  /** Interpretation by the editorial side. */
  interpretation: string;
  /** Limitations readers need to know about. */
  caveat: string;
  /**
   * Warning shown above all figures, before anything else is read.
   *
   * For what readers must not miss, invented demonstration data above all.
   * The caveat sits below the interpretation, where nobody looks before
   * taking a map at face value. Leave empty for ordinary views.
   */
  notice?: string;

  media?: Media;

  owner: string;
  ownerMail: string;
  lastReviewed: string;
}
