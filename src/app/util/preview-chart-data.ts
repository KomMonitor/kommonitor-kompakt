import type { Dataset } from 'app/models/domain.models';
import type { TopicView } from 'app/models/topic-view.models';

/** Already resolved by the live view. Canvas rendering never selects or loads another source. */
export interface PreviewChartData {
  view: TopicView;
  comparison: Dataset | null;
  year: number;
  status: string;
  trend: { dataset?: Dataset; areaId?: string; label: string; message?: string };
}
