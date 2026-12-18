import { indicatorTopicFields } from 'app/util/topic-fields';
import type { DataManagement } from 'app/services/data-management/data-management.service';
import type { TopicView } from 'app/models/topic-view.models';
import { cohortsFrom, lifeSituationsFrom } from 'app/util/vocabulary';

export type TagListKind = 'ageCohorts' | 'lifeSituations';
export type TagKind = TagListKind | 'topicFields';
export interface Tag {
  value: string;
  origin: 'daten';
}
export type TagCategories = Record<TagKind, Tag[]>;
/** A read-only vocabulary. There is no separate backend category catalogue endpoint. */
export interface TagCatalog {
  all(options?: { fresh?: boolean }): Promise<TagCategories>;
}

export class LocalTagCatalog implements TagCatalog {
  constructor(
    private readonly data: DataManagement,
    private readonly publishedViews?: () => Promise<readonly TopicView[]>
  ) {}

  async all(options: { fresh?: boolean } = {}): Promise<TagCategories> {
    const data = options.fresh ? this.data.fresh() : this.data;
    const [topics, georesources, views] = await Promise.all([
      data.topics().catch(() => []),
      data.georesources().catch(() => []),
      this.publishedViews?.().catch(() => []) ?? Promise.resolve([]),
    ]);
    const terms = (values: string[]): Tag[] =>
      [...new Set(values)].map((value) => ({ value, origin: 'daten' }));
    // Old local additions are neither offered nor deleted. Persisted view assignments survive.
    return {
      ageCohorts: terms([...cohortsFrom(topics), ...views.flatMap((v) => v.ageCohorts ?? [])]),
      lifeSituations: terms([
        ...lifeSituationsFrom(georesources.map((g) => g.name)),
        ...views.flatMap((v) => v.lifeSituations ?? []),
      ]),
      topicFields: terms(indicatorTopicFields(topics)),
    };
  }
}
