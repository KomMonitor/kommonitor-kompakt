import { TestBed } from '@angular/core/testing';
import { TagSearch } from './tag-search.component';

describe('Kategoriesuche im Editor', () => {
  it.each(['pfl', ''])(
    'übernimmt nach Escape keinen unsichtbaren Treffer für %s',
    async (query) => {
      const { input, fixture, type, toggles } = await setup();
      type(query);
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      fixture.detectChanges();
      expect(toggles).toEqual([]);
      expect(input.getAttribute('aria-activedescendant')).toBeNull();
    }
  );

  it('beginnt mit ArrowUp beim letzten Treffer und startet nach Escape erneut', async () => {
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

  it('filtert den Katalog und bietet bereits gewählte Werte nicht erneut an', async () => {
    const { input, fixture, type, options } = await setup(['Pflege']);
    input.dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    expect(options()).toEqual(['Aufwachsen', 'Älter werden']);
    type('auf');
    expect(options()).toEqual(['Aufwachsen']);
    expect(input.getAttribute('aria-expanded')).toBe('true');
  });

  it('übernimmt Klick und eindeutigen Treffer mit Enter und leert das Feld', async () => {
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

  it('zeigt gewählte Werte als Marken und entfernt sie einzeln', async () => {
    const { host, toggles } = await setup(['Pflege', 'Aufwachsen']);
    const chips = [...host.querySelectorAll('.chosen li > span')].map((s) => s.textContent);
    expect(chips).toEqual(['Pflege', 'Aufwachsen']);
    expect(host.querySelectorAll('.chosen button.tag-remove')).toHaveLength(2);
    expect(host.querySelector('.chosen button.icon-button, .chosen button.gefahr')).toBeNull();
    host.querySelector<HTMLButtonElement>('[aria-label="Aufwachsen entfernen"]')!.click();
    expect(toggles).toEqual([{ value: 'Aufwachsen', on: false }]);
  });

  it('wählt per Pfeiltasten und schließt die Liste mit Escape', async () => {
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
