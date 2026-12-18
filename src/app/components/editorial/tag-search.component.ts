import { Component, computed, input, output, signal } from '@angular/core';

/**
 * Search field for selecting multiple catalog entries, like the indicator search.
 *
 * Selections appear as removable tags below the field.
 * Add new values in topic view administration.
 */
@Component({
  selector: 'app-tag-search',
  templateUrl: './tag-search.component.html',
  styleUrl: './tag-search.component.scss',
})
export class TagSearch {
  readonly fieldId = input.required<string>();
  readonly label = input.required<string>();
  readonly options = input.required<readonly string[]>();
  readonly selected = input<readonly string[]>([]);
  readonly note = input('');
  readonly placeholder = input('');
  readonly selectionToggle = output<{ value: string; on: boolean }>();

  protected readonly text = signal('');
  protected readonly open = signal(false);
  protected readonly active = signal(-1);

  protected readonly suggestions = computed(() => {
    const query = this.text().trim().toLocaleLowerCase('de');
    return this.options().filter(
      (option) =>
        !this.selected().includes(option) && option.toLocaleLowerCase('de').includes(query)
    );
  });
  protected readonly expanded = computed(() => this.open() && this.suggestions().length > 0);
  protected readonly activeId = computed(() =>
    this.expanded() && this.active() >= 0 ? `${this.fieldId()}-option-${this.active()}` : null
  );

  protected search(value: string) {
    this.text.set(value);
    this.open.set(true);
    this.active.set(-1);
  }

  protected choose(value: string) {
    this.selectionToggle.emit({ value, on: true });
    this.text.set('');
    this.active.set(-1);
    this.open.set(false);
  }

  protected remove(value: string) {
    this.selectionToggle.emit({ value, on: false });
  }

  protected keydown(event: KeyboardEvent) {
    const count = this.suggestions().length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.open.set(true);
      if (!count) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      this.active.set(
        this.active() < 0 ? (step > 0 ? 0 : count - 1) : (this.active() + step + count) % count
      );
    } else if (event.key === 'Enter') {
      if (!this.expanded()) return;
      const index = this.active() >= 0 ? this.active() : count === 1 ? 0 : -1;
      if (index < 0) return;
      event.preventDefault();
      this.choose(this.suggestions()[index]!);
    } else if (event.key === 'Escape' && this.expanded()) {
      event.preventDefault();
      this.open.set(false);
      this.active.set(-1);
    }
  }
}
