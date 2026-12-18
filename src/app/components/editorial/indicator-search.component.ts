import {
  afterRenderEffect,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { indicatorUnavailableReason, resolveIndicator } from 'app/util/indicator-selection';
import type { Indicator, SpatialLevel, Topic } from 'app/models/domain.models';

/** Match German umlauts and their digraphs; preserve base vowels, other accents and sharp s. */
function searchKey(value: string): string {
  return value
    .normalize('NFC')
    .toLocaleLowerCase('de')
    .replace(/ae/g, 'ä')
    .replace(/oe/g, 'ö')
    .replace(/ue/g, 'ü');
}

@Component({
  selector: 'app-indicator-search',
  templateUrl: './indicator-search.component.html',
  styleUrl: './indicator-search.component.scss',
})
export class IndicatorSearch {
  readonly topicIds = input<ReadonlySet<string> | null>(null);
  readonly spatialLevels = input<readonly SpatialLevel[]>();
  readonly spatialLevel = input<string>();
  readonly year = input<number>();
  readonly blockedReason = input<string | null>(null);
  protected unavailable(indicator: Indicator): string | null {
    return (
      this.blockedReason() ??
      indicatorUnavailableReason(indicator, this.spatialLevels(), this.spatialLevel(), this.year())
    );
  }
  readonly addMode = input(false);
  readonly resetKey = input(0);

  constructor() {
    effect(() => {
      this.resetKey();
      this.dismiss();
    });
    afterRenderEffect((onCleanup) => {
      const list = this.suggestionList()?.nativeElement;
      if (!list) return;
      const count = this.suggestions().length;
      const floating = typeof list.showPopover === 'function';
      if (floating) list.showPopover();
      const visibleOptions = Array.from(list.children).slice(0, 5) as HTMLElement[];
      const setStyle = (property: string, value: string) => {
        if (list.style.getPropertyValue(property) !== value)
          list.style.setProperty(property, value);
      };
      const measure = () => {
        const anchor = this.searchInput()?.nativeElement.getBoundingClientRect();
        if (floating && anchor) {
          setStyle('left', `${anchor.left}px`);
          setStyle('width', `${anchor.width}px`);
        }
        const style = getComputedStyle(list);
        const borders =
          (Number.parseFloat(style.borderTopWidth) || 0) +
          (Number.parseFloat(style.borderBottomWidth) || 0);
        const height = visibleOptions.reduce(
          (sum, option) => sum + option.getBoundingClientRect().height,
          borders
        );
        if (floating) {
          if (!anchor) return;
          const viewport = list.ownerDocument.documentElement;
          const below = Math.max(0, viewport.clientHeight - anchor.bottom - 8);
          const above = Math.max(0, anchor.top - 8);
          const upwards = below < Math.min(height, 200) && above > below;
          const available = upwards ? above : below;
          setStyle('top', upwards ? 'auto' : `${anchor.bottom}px`);
          setStyle('bottom', upwards ? `${viewport.clientHeight - anchor.top}px` : 'auto');
          setStyle('max-height', `${Math.min(height, available)}px`);
          list.classList.toggle('scrollable', height > available || count > 5);
        } else if (count > 5) {
          setStyle('max-height', `${height}px`);
        } else {
          list.style.removeProperty('max-height');
        }
      };
      measure();
      const document = list.ownerDocument;
      const window = document.defaultView;
      if (floating) {
        document.addEventListener('scroll', measure, true);
        window?.addEventListener('resize', measure);
      }
      // Defer observer writes until the next frame to avoid resize notification loops.
      let frame: number | null = null;
      const scheduleMeasure = () => {
        if (frame !== null) return;
        if (!window?.requestAnimationFrame) return measure();
        frame = window.requestAnimationFrame(() => {
          frame = null;
          measure();
        });
      };
      const observer =
        typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(scheduleMeasure);
      const input = this.searchInput()?.nativeElement;
      if (input) observer?.observe(input);
      for (const option of visibleOptions) observer?.observe(option);
      onCleanup(() => {
        observer?.disconnect();
        if (frame !== null) window?.cancelAnimationFrame(frame);
        document.removeEventListener('scroll', measure, true);
        window?.removeEventListener('resize', measure);
      });
    });
  }
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');
  private readonly suggestionList = viewChild<ElementRef<HTMLElement>>('suggestionList');
  readonly fieldId = input.required<string>();
  readonly label = input.required<string>();
  readonly placeholder = input('Indikator suchen oder auswählen');
  readonly indicators = input.required<readonly Indicator[]>();
  readonly topics = input<readonly Topic[]>([]);
  readonly value = input('');
  readonly note = input('');
  readonly error = input<string | null>(null);
  readonly valueId = input<string>();
  readonly excludedIds = input<readonly string[]>([]);
  readonly selectionChange = output<Indicator | null>();
  protected readonly selection = computed(() =>
    resolveIndicator(this.indicators(), this.value(), this.valueId())
  );
  protected readonly catalog = computed(() => [
    ...new Map(this.indicators().map((indicator) => [indicator.id, indicator])).values(),
  ]);
  protected readonly repeatedNames = computed(() => {
    const counts = new Map<string, number>();
    for (const indicator of this.catalog())
      counts.set(indicator.name, (counts.get(indicator.name) ?? 0) + 1);
    return new Set([...counts].filter(([, count]) => count > 1).map(([name]) => name));
  });
  readonly valueChange = output<string>();

  // null means show the persisted selection. Uncommitted text never enters the view model.
  protected readonly query = signal<string | null>(null);
  protected readonly open = signal(false);
  protected readonly active = signal(-1);
  protected readonly text = computed(() => this.query() ?? this.value());
  protected readonly topicNames = computed(() => {
    const names = new Map<string, string>();
    const visit = (topics: readonly Topic[], parents: string[] = []) => {
      for (const topic of topics) {
        const path = [...parents, topic.name];
        if (topic.resource === 'indicator') names.set(topic.id, path.join(' / '));
        visit(topic.children, path);
      }
    };
    visit(this.topics());
    return names;
  });
  protected readonly scopedCatalog = computed(() =>
    this.catalog().filter(
      (indicator) => !this.topicIds() || this.topicIds()!.has(indicator.topicId ?? '')
    )
  );
  protected readonly suggestions = computed(() => {
    const key = searchKey(this.query()?.trim() ?? '');
    return this.scopedCatalog().filter(
      (indicator) =>
        !this.excludedIds().includes(indicator.id) &&
        (searchKey(indicator.name).includes(key) ||
          searchKey(this.topicNames().get(indicator.topicId ?? '') ?? '').includes(key))
    );
  });
  protected readonly emptyMessage = computed(() => {
    if (this.query()?.trim()) return 'Keine Indikatoren zu diesem Suchbegriff gefunden.';
    if (this.topicIds()) {
      return this.scopedCatalog().length
        ? 'Keine weiteren Indikatoren in diesem Themenfeld verfügbar.'
        : 'Für dieses Themenfeld sind im Katalog keine Indikatoren verfügbar.';
    }
    return this.catalog().length
      ? 'Keine weiteren Indikatoren verfügbar.'
      : 'Im Katalog sind keine Indikatoren verfügbar.';
  });
  protected readonly expanded = computed(() => this.open());
  protected readonly activeId = computed(() =>
    this.expanded() && this.suggestions()[this.active()]
      ? `${this.fieldId()}-option-${this.active()}`
      : null
  );

  protected readonly addCandidate = computed(() => {
    if (!this.expanded()) return undefined;
    const suggestions = this.suggestions();
    return suggestions[this.active()] ?? (suggestions.length === 1 ? suggestions[0] : undefined);
  });

  protected search(value: string) {
    this.query.set(value);
    this.active.set(-1);
    this.open.set(true);
    if (!value.trim() && !this.addMode()) {
      this.selectionChange.emit(null);
      this.valueChange.emit('');
      this.query.set(null);
    }
  }

  protected dismiss() {
    this.open.set(false);
    this.active.set(-1);
    this.query.set(null);
  }

  focusAndDismiss() {
    this.searchInput()?.nativeElement.focus();
    this.dismiss();
  }

  protected choose(indicator: Indicator) {
    if (
      !!this.unavailable(indicator) ||
      this.excludedIds().includes(indicator.id) ||
      !this.suggestions().some((item) => item.id === indicator.id)
    )
      return;
    this.selectionChange.emit(indicator);
    this.valueChange.emit(this.addMode() ? '' : indicator.name);
    // Restoring focus opens the catalog synchronously; dismiss it afterwards.
    if (this.addMode()) this.searchInput()?.nativeElement.focus();
    this.dismiss();
    if (this.addMode()) {
      this.query.set('');
    }
  }

  protected keydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.dismiss();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!this.suggestions().length) return;
      event.preventDefault();
      this.open.set(true);
      const length = this.suggestions().length;
      this.active.update((index) =>
        event.key === 'ArrowDown' ? (index + 1) % length : (index <= 0 ? length : index) - 1
      );
      const document = (event.target as HTMLInputElement).ownerDocument;
      queueMicrotask(() =>
        document.getElementById(this.activeId() ?? '')?.scrollIntoView?.({ block: 'nearest' })
      );
    } else if (event.key === 'Enter' && this.expanded()) {
      event.preventDefault();
      const indicator = this.addCandidate();
      if (indicator) this.choose(indicator);
    }
  }
}
