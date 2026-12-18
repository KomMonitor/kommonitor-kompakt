import type { PreviewChartData } from 'app/util/preview-chart-data';
import { Component, computed, input, output } from '@angular/core';
import type { TopicView, MediaKind } from 'app/models/topic-view.models';
import type { Dataset } from 'app/models/domain.models';
import {
  LAYOUT_CHOICES,
  blockLayoutRows,
  editorBlockWidths,
  type ArrangedBlock,
  type PreviewBlockId,
} from 'app/util/preview-block-layout';
import { EditorBlockPreview } from './editor-block-preview.component';

/** Arrangement surface. Editing and persistence remain owned by Editorial. */
@Component({
  selector: 'app-editor-canvas',
  imports: [EditorBlockPreview],
  templateUrl: './editor-canvas.component.html',
  styleUrl: './editor-canvas.component.scss',
})
export class EditorCanvas {
  readonly draft = input.required<TopicView>();
  readonly visibleEditorBlocks = input.required<readonly (ArrangedBlock & { label: string })[]>();
  readonly removedBlocks = input.required<readonly (ArrangedBlock & { label: string })[]>();
  readonly selectedBlock = input<PreviewBlockId | null>(null);
  readonly previewDataset = input<Dataset | null>(null);
  readonly previewCharts = input<PreviewChartData | null>(null);
  readonly previewYear = input(0);
  readonly previewDataStatus = input('');
  readonly statementPreview = input('');
  readonly blockStatus = input('');
  readonly layoutDisabled = input(false);
  readonly blockSelected = output<PreviewBlockId>();
  readonly blockMoved = output<{ id: PreviewBlockId; direction: -1 | 1 }>();
  readonly widthChanged = output<{ id: PreviewBlockId; width: number }>();
  readonly blockToggled = output<PreviewBlockId>();
  readonly contentSelected = output<void>();
  protected readonly editorBlocks = computed(() => editorBlockWidths(this.visibleEditorBlocks()));
  protected readonly rowMinSpan = computed(() => {
    const spans = new Map<string, number>();
    for (const row of blockLayoutRows(this.editorBlocks())) {
      const minimum = row.length > 1 ? Math.min(...row.map((block) => block.width)) : 12;
      for (const block of row) spans.set(block.id, minimum);
    }
    return spans;
  });
  protected readonly widths = LAYOUT_CHOICES;
  protected readonly widthLabels: Record<number, string> = {
    3: 'Viertel der Breite',
    6: 'Halbe Breite',
    9: 'Dreiviertel der Breite',
    12: 'Volle Breite',
  };
  protected selectBlock(id: PreviewBlockId) {
    this.blockSelected.emit(id);
  }
  protected moveBlock(id: PreviewBlockId, direction: -1 | 1) {
    this.blockMoved.emit({ id, direction });
  }
  protected setBlockWidth(id: PreviewBlockId, width: number) {
    this.widthChanged.emit({ id, width });
  }
  protected toggleBlock(id: PreviewBlockId) {
    this.blockToggled.emit(id);
  }
  protected selectContent() {
    this.contentSelected.emit();
  }
  protected mediaTitle(kind?: MediaKind) {
    return kind === 'video' ? 'Video' : kind === 'external' ? 'Weiterführender Link' : 'Bild';
  }
}
