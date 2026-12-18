/** Local UI layout only. This does not prescribe a future backend contract. */
export const PREVIEW_BLOCKS = [
  { id: 'map', label: 'Karte', width: 9 },
  { id: 'glance', label: 'Auf einen Blick', width: 3 },
  { id: 'comparison', label: 'Vergleich der Gebiete', width: 12 },
  { id: 'trend', label: 'Entwicklung im Zeitverlauf', width: 12 },
  { id: 'interpretation', label: 'Was bedeutet das?', width: 9 },
  { id: 'media', label: 'Medien', width: 3 },
] as const;
export type PreviewBlockId = (typeof PREVIEW_BLOCKS)[number]['id'];
export type BlockWidth = 3 | 4 | 6 | 8 | 9 | 12;
export interface PreviewBlock {
  readonly id: PreviewBlockId;
  readonly visible: boolean;
  /** Missing in older local drafts. */
  readonly width?: BlockWidth;
}
export interface ArrangedBlock extends PreviewBlock {
  readonly width: BlockWidth;
}
// Historical thirds remain valid; new controls offer quarters only.
export const BLOCK_WIDTHS: readonly BlockWidth[] = [3, 4, 6, 8, 9, 12];
export const LAYOUT_CHOICES = [3, 6, 9, 12] as const;

/** Same ordered packing used by the 12-column editor and public CSS grids. */
export function blockLayoutRows<T extends ArrangedBlock>(blocks: readonly T[]): T[][] {
  const rows: T[][] = [];
  let used = 12;
  for (const block of blocks.filter((entry) => entry.visible)) {
    if (used + block.width > 12) {
      rows.push([]);
      used = 0;
    }
    rows.at(-1)!.push(block);
    used += block.width;
  }
  return rows;
}

/** Editor-only quarter projection; the caller decides when an explicit edit is persisted. */
export function editorBlockWidths<T extends ArrangedBlock>(blocks: readonly T[]): T[] {
  return blocks.map((block) => ({
    ...block,
    width: block.width === 4 ? 3 : block.width === 8 ? 9 : block.width,
  }));
}

/** Resize a pair in one immutable edit, leaving hidden entries untouched. */
export function resizeLayoutBlock(
  blocks: readonly ArrangedBlock[],
  id: PreviewBlockId,
  width: BlockWidth
): ArrangedBlock[] {
  const row = blockLayoutRows(blocks).find((entries) => entries.some((b) => b.id === id));
  if (!row) return [...blocks];
  const neighbor = row.length === 2 && width < 12 ? row.find((b) => b.id !== id) : undefined;
  return blocks.map((block) =>
    block.id === id
      ? { ...block, width }
      : block.id === neighbor?.id
        ? { ...block, width: (12 - width) as BlockWidth }
        : block
  );
}

/** Read projection. Missing widths use the analysis layout; explicit valid widths,
 * order and visibility are retained. Never persist this projection on read. */
export function normalizeBlockLayout(layout?: readonly PreviewBlock[]): ArrangedBlock[] {
  const result: ArrangedBlock[] = [];
  const seen = new Set<PreviewBlockId>();
  for (const block of Array.isArray(layout) ? layout : []) {
    const definition = PREVIEW_BLOCKS.find(({ id }) => id === block?.id);
    if (!definition || seen.has(block.id)) continue;
    seen.add(block.id);
    result.push({
      ...block,
      visible: block.visible !== false,
      width: BLOCK_WIDTHS.includes(block.width as BlockWidth) ? block.width! : definition.width,
    });
  }
  for (const { id, width } of PREVIEW_BLOCKS) {
    if (!seen.has(id)) result.push({ id, visible: true, width });
  }
  return result;
}

/** Preserve unknown future entries and properties on known entries when editing locally. */
export function mergeBlockLayout(
  previous: readonly PreviewBlock[] | undefined,
  next: readonly PreviewBlock[]
): PreviewBlock[] {
  if (previous != null && !Array.isArray(previous)) {
    throw new Error(
      'Die vorhandenen Layoutdaten haben ein unbekanntes Format. Sichern und prüfen Sie den Browserstand vor einer Layoutänderung.'
    );
  }
  const stored = Array.isArray(previous) ? previous : [];
  const seen = new Set<string>();
  const preserved = stored.filter((entry) => {
    const known = PREVIEW_BLOCKS.some(({ id }) => id === entry?.id);
    const duplicate = known && seen.has(entry.id);
    if (known) seen.add(entry.id);
    return !known || duplicate;
  });
  return [
    ...next.map((block) => ({ ...stored.find((entry) => entry?.id === block.id), ...block })),
    ...preserved,
  ];
}
