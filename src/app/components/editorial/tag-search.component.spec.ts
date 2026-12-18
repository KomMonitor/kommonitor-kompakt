import { TestBed } from '@angular/core/testing';
import { TagSearch } from './tag-search.component';

describe('Category search in the editor', () => {
  it.each(['pfl', ''])('does not select an invisible result after Escape for %s', async (query) => {
    const { input, fixture, type, toggles } = await setup();
    type(query);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(toggles).toEqual([]);
    expect(input.getAttribute('aria-activedescendant')).toBeNull();
  });

  it('starts with ArrowUp at the last result and starts again after Escape', async () => {
    const { input, fixture, type, toggles } = await setup();
    type('');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
    fixture.detectChanges();
    expect(input.getAttribute('aria-activedescendant')).toBe('lebenslagen-option-2');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(toggles).toEqual([{ value: 'Pflege', on: true }]);
  });
  async function setup(selected: string[] = []) {
    TestBed.configureTestingModule({ imports: [TagSearch] });
    const fixture = TestBed.createComponent(TagSearch);
    fixture.componentRef.setInput('fieldId', 'lebenslagen');
    fixture.componentRef.setInput('label', 'Lebenslagen');
    fixture.componentRef.setInput('options', ['Pflege', 'Aufwachsen', 'Älter werden']);
    fixture.componentRef.setInput('selected', selected);
    const toggles: { value: string; on: boolean }[] = [];
    fixture.componentInstance.selectionToggle.subscribe((event) => toggles.push(event));
    fixture.detectChanges();
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    const input = host.querySelector<HTMLInputElement>('#lebenslagen')!;
    const type = (value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const options = () =>
      [...host.querySelectorAll('[role="option"]')].map((o) => o.textContent?.trim());
    return { fixture, host, input, type, options, toggles };
  }

  it('filters the catalog and does not offer already selected values again', async () => {
    const { input, fixture, type, options } = await setup(['Pflege']);
    input.dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    expect(options()).toEqual(['Aufwachsen', 'Älter werden']);
    type('auf');
    expect(options()).toEqual(['Aufwachsen']);
    expect(input.getAttribute('aria-expanded')).toBe('true');
  });

  it('accepts a click and a unique result with Enter and clears the field', async () => {
    const { host, input, fixture, type, toggles } = await setup();
    type('pfl');
    host.querySelector<HTMLButtonElement>('[role="option"]')!.click();
    fixture.detectChanges();
    expect(toggles).toEqual([{ value: 'Pflege', on: true }]);
    expect(input.value).toBe('');
    type('älter');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(toggles.at(-1)).toEqual({ value: 'Älter werden', on: true });
  });

  it('shows selected values as tags and removes them individually', async () => {
    const { host, toggles } = await setup(['Pflege', 'Aufwachsen']);
    const chips = [...host.querySelectorAll('.chosen li > span')].map((s) => s.textContent);
    expect(chips).toEqual(['Pflege', 'Aufwachsen']);
    expect(host.querySelectorAll('.chosen button.tag-remove')).toHaveLength(2);
    expect(host.querySelector('.chosen button.icon-button, .chosen button.gefahr')).toBeNull();
    host.querySelector<HTMLButtonElement>('[aria-label="Aufwachsen entfernen"]')!.click();
    expect(toggles).toEqual([{ value: 'Aufwachsen', on: false }]);
  });

  it('selects with the arrow keys and closes the list with Escape', async () => {
    const { input, fixture, toggles } = await setup();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    fixture.detectChanges();
    expect(input.getAttribute('aria-activedescendant')).toBe('lebenslagen-option-1');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(toggles).toEqual([{ value: 'Aufwachsen', on: true }]);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(input.getAttribute('aria-expanded')).toBe('false');
  });
});
