import type { TopicView } from './topic-view.models';

/** Provisional contract for the local simulation, pending server contract approval. */
export const TOPIC_VIEW_SCHEMA_VERSION = 1;

export class ViewContractError extends Error {
  constructor(detail: string) {
    super(
      `Die gespeicherte Themenansicht kann nicht verarbeitet werden. ${detail} Der gespeicherte Stand bleibt erhalten.`
    );
    this.name = 'ViewContractError';
  }
}

function fail(detail: string): never {
  throw new ViewContractError(detail);
}

function record(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    fail(`${field} muss ein Objekt sein.`);
  return value as Record<string, unknown>;
}

const FIELD_LABELS: Record<string, string> = {
  id: 'Ansichtenkennung',
  topicField: 'Themenfeld',
  question: 'Frage',
  teaser: 'Anriss',
  leadIndicator: 'Indikatorbezeichnung',
  leadIndicatorId: 'Indikatorkennung',
  keyStatement: 'Kernaussage',
  interpretation: 'Interpretation',
  caveat: 'Einschränkung',
  owner: 'Verantwortliche Stelle',
  ownerMail: 'Kontaktadresse',
  lastReviewed: 'Prüfdatum',
  spatialLevel: 'Raumebene',
  notice: 'Datenhinweis',
  companionIndicators: 'Liste weiterer Indikatoren',
  companionIndicatorIds: 'Liste weiterer Indikatorkennungen',
  ageCohorts: 'Zielgruppenliste',
  lifeSituations: 'Lebenslagenliste',
  georesources: 'Liste der Georessourcen',
  caption: 'Medienbeschreibung',
  altText: 'Textalternative',
  source: 'Medienadresse',
  captionsFile: 'Untertiteladresse',
  low: 'Bewertungstext für niedrige Werte',
  middle: 'Bewertungstext für mittlere Werte',
  high: 'Bewertungstext für hohe Werte',
};

function text(value: unknown, field: string, optional = false): void {
  if (optional && value === undefined) return;
  if (typeof value !== 'string') fail(`${FIELD_LABELS[field]} muss Text enthalten.`);
}

function strings(value: unknown, field: string): void {
  if (value === undefined) return;
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== 'string'))
    fail(`${FIELD_LABELS[field]} muss eine Textliste sein.`);
}

export interface ViewIndicatorReference {
  /** Missing only when resolving names from older saved views. Explicit ids are authoritative. */
  id?: string;
  label: string;
}

/** Pairs labels and identities before filtering, so array positions cannot drift. */
export function viewIndicators(view: TopicView): ViewIndicatorReference[] {
  return [
    ...(view.leadIndicator || view.leadIndicatorId
      ? [{ label: view.leadIndicator, id: view.leadIndicatorId || undefined }]
      : []),
    ...(view.companionIndicators ?? []).map((label, index) => ({
      label,
      id: view.companionIndicatorIds?.[index] || undefined,
    })),
  ];
}

/**
 * Validates unknown input before any cast or write. Blank editorial text is a
 * valid draft; publication requirements remain in editorProblems. Unknown
 * extension fields are preserved. Defaults for older saved views are applied only in memory.
 */
export function normalizeTopicView(value: unknown): TopicView {
  const input = record(value, 'Ansicht');
  if (input['schemaVersion'] !== undefined && input['schemaVersion'] !== TOPIC_VIEW_SCHEMA_VERSION)
    fail(`Die Schemafassung ${String(input['schemaVersion'])} wird nicht unterstützt.`);
  for (const field of [
    'id',
    'topicField',
    'question',
    'teaser',
    'leadIndicator',
    'keyStatement',
    'interpretation',
    'caveat',
    'owner',
    'ownerMail',
    'lastReviewed',
  ])
    text(input[field], field);
  if (!(input['id'] as string).trim()) fail('Die Kennung fehlt.');
  for (const field of ['leadIndicatorId', 'spatialLevel', 'notice'])
    text(input[field], field, true);
  for (const field of [
    'companionIndicators',
    'companionIndicatorIds',
    'ageCohorts',
    'lifeSituations',
    'georesources',
  ])
    strings(input[field], field);
  if (input['isPublic'] !== undefined && typeof input['isPublic'] !== 'boolean')
    fail('Die Sichtbarkeit ist ungültig.');
  if (input['published'] !== undefined && typeof input['published'] !== 'boolean')
    fail('Die Sichtbarkeit ist ungültig.');
  if (input['year'] !== undefined && !Number.isSafeInteger(input['year']))
    fail('Der Datenstand muss eine ganze Jahreszahl sein.');

  if (input['timeSeriesSource'] !== undefined) {
    const source = record(input['timeSeriesSource'], 'Zeitreihenquelle');
    const nonblank = (field: string) =>
      typeof source[field] === 'string' && (source[field] as string).trim().length > 0;
    if (!nonblank('indicatorId') || !nonblank('label'))
      fail('Die Zeitreihenquelle benötigt eine Indikatorkennung und eine Bezeichnung.');
    if (source['indicatorId'] !== input['leadIndicatorId'])
      fail('Die Zeitreihenquelle muss zur Kennung des Hauptindikators gehören.');
    const allowed =
      source['kind'] === 'regional-reference'
        ? ['kind', 'indicatorId', 'field', 'label']
        : ['kind', 'indicatorId', 'spatialLevelId', 'areaId', 'label'];
    if (Object.keys(source).some((field) => !allowed.includes(field)))
      fail('Die Zeitreihenquelle enthält nicht unterstützte Angaben.');
    if (source['kind'] === 'regional-reference') {
      if (!['regionalSum', 'regionalAverage'].includes(source['field'] as string))
        fail('Die Zeitreihenquelle benötigt ein ausdrücklich gewähltes Referenzwertfeld.');
    } else if (source['kind'] === 'area') {
      if (!nonblank('spatialLevelId') || !nonblank('areaId'))
        fail('Die Zeitreihenquelle benötigt eine Raumebene und eine Gebietskennung.');
    } else fail('Die Art der Zeitreihenquelle wird nicht unterstützt.');
  }

  const names = (input['companionIndicators'] ?? []) as string[];
  const ids = input['companionIndicatorIds'] as string[] | undefined;
  if (ids && ids.length !== names.length)
    fail('Indikatornamen und Kennungen sind nicht vollständig zugeordnet.');
  const selected = viewIndicators(input as unknown as TopicView);
  const knownIds = selected.flatMap((reference) => (reference.id ? [reference.id] : []));
  if (new Set(knownIds).size !== knownIds.length) fail('Ein Indikator ist mehrfach ausgewählt.');
  if (selected.some((reference) => !reference.label.trim()))
    fail('Ein ausgewählter Indikator hat keine Bezeichnung.');

  // Layout is an opaque, forward-compatible local UI extension. Known blocks
  // are projected by normalizeBlockLayout; never replace stored entries with it.
  // Historical widths and duplicate/unknown blocks must survive unrelated edits.
  const layout = input['layout'];
  if (layout !== undefined) {
    if (!Array.isArray(layout)) fail('Die Blockanordnung muss eine Liste sein.');
    for (const entry of layout) {
      const block = record(entry, 'Inhaltsblock');
      if (typeof block['id'] !== 'string' || !block['id'].trim())
        fail('Ein Inhaltsblock hat keine gültige Kennung.');
    }
  }
  if (input['media'] !== undefined) {
    const original = record(input['media'], 'Medium');
    const media =
      original['kind'] === 'central'
        ? {
            ...original,
            kind: 'image',
            media: {
              kind: 'central',
              mediaId: original['mediaId'],
              contentType: original['contentType'],
            },
          }
        : original;
    if (
      media['kind'] !== undefined &&
      !['image', 'video', 'external'].includes(media['kind'] as string)
    )
      fail('Die Medienart wird nicht unterstützt.');
    for (const field of ['caption', 'altText']) text(media[field], field);
    for (const field of ['source', 'captionsFile']) text(media[field], field, true);
    if (media['media'] !== undefined) {
      const reference = record(media['media'], 'Zentrales Bild');
      if (
        (media['kind'] ?? 'image') !== 'image' ||
        reference['kind'] !== 'central' ||
        typeof reference['mediaId'] !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          reference['mediaId']
        ) ||
        !['image/png', 'image/jpeg', 'image/webp'].includes(reference['contentType'] as string)
      )
        fail('Die zentrale Bildreferenz ist ungültig.');
    }
  }
  if (input['thresholds'] !== undefined) {
    const thresholds = record(input['thresholds'], 'Schwellenwerte');
    for (const field of ['lowerBound', 'upperBound'])
      if (typeof thresholds[field] !== 'number' || !Number.isFinite(thresholds[field]))
        fail('Schwellenwerte müssen endliche Zahlen sein.');
    if (!['low', 'high', 'none'].includes(thresholds['favourable'] as string))
      fail('Die Bewertung der Schwellenwerte ist ungültig.');
    if (thresholds['wording'] !== undefined) {
      const wording = record(thresholds['wording'], 'Bewertungstexte');
      for (const field of ['low', 'middle', 'high']) text(wording[field], field);
    }
  }
  const copy = JSON.parse(JSON.stringify(input)) as TopicView;
  const media = input['media'] as Record<string, unknown> | undefined;
  if (media?.['kind'] === 'central') {
    const { mediaId, contentType, ...block } = media;
    copy.media = {
      ...block,
      kind: 'image',
      media: { kind: 'central', mediaId, contentType },
    } as TopicView['media'];
  }
  return {
    ...copy,
    schemaVersion: TOPIC_VIEW_SCHEMA_VERSION,
    published: copy.published ?? true,
  };
}
