import type { IndicatorMetadata } from 'app/models/domain.models';

/** Adapts the indicator metadata fields supplied by the current API. */
export interface RawIndicatorMetadata {
  processDescription?: unknown;
  referenceDateNote?: unknown;
  metadata?: {
    description?: unknown;
    databasis?: unknown;
    datasource?: unknown;
    lastUpdate?: unknown;
    updateInterval?: unknown;
    note?: unknown;
  } | null;
}

/** Plain text only. Markup is preserved literally and must be rendered by interpolation. */
export function metadataText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex -- Remove control characters from delivered text.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/[ \t\u00a0]+/g, ' ')
    .trim();
  return text && text !== '-' ? text : undefined;
}

const INTERVALS: Record<string, string> = {
  ARBITRARY: 'Unregelmäßig',
  DAILY: 'Täglich',
  WEEKLY: 'Wöchentlich',
  MONTHLY: 'Monatlich',
  QUARTERLY: 'Vierteljährlich',
  HALF_YEARLY: 'Halbjährlich',
  YEARLY: 'Jährlich',
};

export function toIndicatorMetadata(raw: RawIndicatorMetadata): IndicatorMetadata {
  const metadata = raw.metadata;
  const process = metadataText(raw.processDescription);
  const note = metadataText(metadata?.note);
  const interval = metadataText(metadata?.updateInterval);
  // Keep the established note fallback for installations without processDescription.
  // A note used as the calculation is not repeated as a separate hint.
  const hints = [...new Set([process ? note : undefined, metadataText(raw.referenceDateNote)])]
    .filter(Boolean)
    .join('\n');
  const update = [
    metadataText(metadata?.lastUpdate),
    interval && (Object.hasOwn(INTERVALS, interval) ? INTERVALS[interval] : interval),
  ]
    .filter(Boolean)
    .join('\n');
  return {
    description: metadataText(metadata?.description),
    method: process ?? note,
    basis: metadataText(metadata?.databasis),
    source: metadataText(metadata?.datasource),
    update: update || undefined,
    notes: hints || undefined,
  };
}
