import type { TopicView } from 'app/models/topic-view.models';

/** Public central catalog contract. Protected drafts use EditorialViewStore. */
export interface ViewStore {
  all(): Promise<TopicView[]>;
  drafts?(): Promise<TopicView[]>;
  withdraw?(id: string): Promise<void>;
  get?(id: string): Promise<TopicView | null>;
  save(view: TopicView): Promise<void>;
  remove(id: string): Promise<void>;
  /** Resets to the example views that ship with the application. */
  reset(): Promise<void>;
}

export const LOCAL_VIEWS_STORAGE_KEY = 'kommonitor-kompakt-ansichten-v1';

/** @deprecated Test-only compatibility exports. Product providers always use the central stores. */
export { LocalViewStore, readStoredViewState } from './testing/local-view-store';
