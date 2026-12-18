import type { TopicView } from 'app/models/topic-view.models';
import { normalizeTopicView, ViewContractError } from 'app/models/topic-view.contract';
import { LOCAL_VIEWS_STORAGE_KEY, type ViewStore } from '../view-store.service';

/** Retired demonstration content must not return from a saved browser catalog. */
function available(view: TopicView): boolean {
  const fictionalIndicator = 'Altersarmut, fiktive Beispieldaten';
  return (
    view.id !== 'altersarmut-essen' &&
    view.leadIndicator !== fictionalIndicator &&
    !view.companionIndicators?.includes(fictionalIndicator)
  );
}

/**
 * What the browser holds: the views, plus the ids of shipped views that
 * were deliberately deleted. Without the second list a deleted example
 * would come back on the next start.
 */
interface StoredState {
  schemaVersion?: 1;
  views: TopicView[];
  deleted: string[];
  drafts?: TopicView[];
  [extension: string]: unknown;
}

/**
 * Browser-backed test adapter. Never register this as a product fallback.
 *
 * The shipped example views are the starting point. Nothing is written
 * until someone changes something, so a fresh environment shows exactly
 * what ships, and nobody loses work on reload.
 */
export class LocalViewStore implements ViewStore {
  constructor(private readonly template: readonly TopicView[]) {}

  /**
   * Stored views, plus any shipped view that is neither stored nor deleted.
   *
   * Without that merge a newly shipped example would stay invisible as soon
   * as anyone had saved anything once. This models historical browser catalogs
   * only for isolated tests.
   */
  async all(): Promise<TopicView[]> {
    const state = this.read();
    if (!state) return this.template.filter(available).map(normalizeTopicView);

    const known = new Set(state.views.map((a) => a.id));
    const deleted = new Set(state.deleted);
    const fresh = this.template
      .filter((a) => available(a) && !known.has(a.id) && !deleted.has(a.id))
      .map(normalizeTopicView);
    return [...fresh, ...state.views];
  }

  async save(view: TopicView): Promise<void> {
    view = normalizeTopicView(view);
    if (!available(view)) {
      throw new Error('Diese fiktive Beispielansicht ist nicht mehr verfügbar.');
    }
    const all = await this.all();
    const drafts = [...(this.read()?.drafts ?? [])].filter((draft) => draft.id !== view.id);
    drafts.push({ ...view, published: false });
    const i = all.findIndex((a) => a.id === view.id);
    if (i >= 0) {
      if (view.published !== false || all[i].published === false) all[i] = view;
    } else {
      all.push(view);
    }
    this.write(
      all,
      (this.read()?.deleted ?? []).filter((id) => id !== view.id),
      drafts
    );
  }

  async drafts(): Promise<TopicView[]> {
    const all = await this.all();
    const drafts = this.read()?.drafts ?? [];
    return all.map((view) => {
      const draft = drafts.find((entry) => entry.id === view.id);
      return draft ? { ...draft, published: view.published } : view;
    });
  }

  async withdraw(id: string): Promise<void> {
    const drafts = await this.drafts();
    const draft = drafts.find((view) => view.id === id);
    if (!draft) return;
    const views = (await this.all()).map((view) =>
      view.id === id ? { ...draft, published: false } : view
    );
    this.write(views, this.read()?.deleted ?? [], this.read()?.drafts ?? []);
  }

  async remove(id: string): Promise<void> {
    const all = (await this.all()).filter((a) => a.id !== id);
    const deleted = new Set(this.read()?.deleted ?? []);
    // Only remember shipped ones; views created here are gone anyway.
    if (this.template.some((a) => a.id === id)) deleted.add(id);
    this.write(
      all,
      [...deleted],
      (this.read()?.drafts ?? []).filter((view) => view.id !== id)
    );
  }

  async reset(): Promise<void> {
    localStorage.removeItem(LOCAL_VIEWS_STORAGE_KEY);
  }

  private read(): StoredState | null {
    const raw = localStorage.getItem(LOCAL_VIEWS_STORAGE_KEY);
    if (raw === null) return null;
    return readStoredViewState(raw);
  }

  private write(views: TopicView[], deleted: string[], drafts: TopicView[]): void {
    const previous = this.read();
    localStorage.setItem(
      LOCAL_VIEWS_STORAGE_KEY,
      JSON.stringify({
        ...previous,
        schemaVersion: 1,
        views: views.map(normalizeTopicView),
        deleted,
        drafts: drafts.map(normalizeTopicView),
      })
    );
  }
}

/** Existing persisted contract only, never seeded catalog entries or storage writes. */
export function readStoredViewState(raw: string): StoredState {
  let content: unknown;
  try {
    content = JSON.parse(raw);
  } catch {
    throw new ViewContractError('Der Browserbestand enthält ungültiges JSON.');
  }
  // Arrays and envelopes from older saved views are upgraded in memory, never while reading.
  const state = Array.isArray(content) ? { views: content, deleted: [] } : content;
  if (!state || typeof state !== 'object')
    throw new ViewContractError('Der Browserbestand hat kein gültiges Format.');
  const input = state as Record<string, unknown>;
  if (input['schemaVersion'] !== undefined && input['schemaVersion'] !== 1)
    throw new ViewContractError('Die Schemafassung des Browserbestands wird nicht unterstützt.');
  if (
    !Array.isArray(input['views']) ||
    !Array.isArray(input['deleted']) ||
    input['deleted'].some((id) => typeof id !== 'string')
  )
    throw new ViewContractError('Ansichten oder Löschkennungen sind ungültig.');
  const views = input['views'].map(normalizeTopicView);
  if (input['drafts'] !== undefined && !Array.isArray(input['drafts']))
    throw new ViewContractError('Die gespeicherten Arbeitsstände sind ungültig.');
  const drafts = (input['drafts'] as unknown[] | undefined)?.map(normalizeTopicView);
  if (drafts && new Set(drafts.map((view) => view.id)).size !== drafts.length)
    throw new ViewContractError('Ein Arbeitsstand ist mehrfach vorhanden.');
  if (new Set(views.map((view) => view.id)).size !== views.length)
    throw new ViewContractError('Eine Ansichtenkennung ist mehrfach vorhanden.');
  return {
    ...input,
    views: views.filter(available),
    deleted: input['deleted'] as string[],
    ...(drafts ? { drafts: drafts.filter(available) } : {}),
  };
}
