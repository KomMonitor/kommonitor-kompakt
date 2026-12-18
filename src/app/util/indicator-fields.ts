import type { Indicator, IndicatorMetadata } from 'app/models/domain.models';
import { metadataText } from 'app/services/data-management/indicator-metadata.adapter';
import { metadataDisplayText } from 'app/util/metadata-display';
import { formatDate } from 'app/util/date-display';

const FIELDS: readonly [keyof IndicatorMetadata, string][] = [
  ['description', 'Beschreibung'],
  ['method', 'Berechnung'],
  ['basis', 'Datengrundlage'],
  ['source', 'Quelle'],
  ['update', 'Aktualisierung'],
  ['notes', 'Hinweise'],
];

export function indicatorFields(indicator: Indicator) {
  const metadata = {
    ...indicator.metadata,
    method: indicator.metadata?.method ?? indicator.method,
    source: indicator.metadata?.source ?? indicator.source,
  };
  return {
    id: indicator.id,
    name: indicator.name,
    fields: FIELDS.flatMap(([key, label]) => {
      const display = metadataDisplayText(metadataText(metadata[key]));
      const text =
        key === 'update'
          ? display
              .split('\n')
              .map((line) => formatDate(line))
              .join('\n')
          : display;
      return text ? [{ key, label, text }] : [];
    }),
  };
}
