import { TestBed } from '@angular/core/testing';
import { RatingChoice } from './rating-choice.component';
import type { Thresholds } from 'app/util/thresholds';

describe('Bewertungsauswahl', () => {
  it.each(['low', 'none', 'high'] as const)(
    'shows saved %s with exactly one checked native radio in low-neutral-high order',
    (value) => {
      const fixture = TestBed.createComponent(RatingChoice);
      fixture.componentRef.setInput('value', value);
      fixture.detectChanges();
      const radios = Array.from(
        fixture.nativeElement.querySelectorAll('input[type="radio"]')
      ) as HTMLInputElement[];
      expect(radios.map((radio) => radio.value)).toEqual(['low', 'none', 'high']);
      expect(radios.map((radio) => radio.name)).toEqual(['guenstig', 'guenstig', 'guenstig']);
      expect(radios.filter((radio) => radio.checked).map((radio) => radio.value)).toEqual([value]);
      expect(fixture.nativeElement.querySelector('legend').textContent).toBe('Bewertung');
      expect(radios.map((radio) => radio.labels?.[0]?.textContent?.trim())).toEqual([
        'Niedrige Werte günstig',
        'Neutral',
        'Hohe Werte günstig',
      ]);
    }
  );

  it('emits a deliberate choice and reflects the controlled value', () => {
    const fixture = TestBed.createComponent(RatingChoice);
    fixture.componentRef.setInput('value', 'none');
    const chosen: Thresholds['favourable'][] = [];
    fixture.componentInstance.selection.subscribe((value) => {
      chosen.push(value);
      fixture.componentRef.setInput('value', value);
    });
    fixture.detectChanges();
    expect(chosen).toEqual([]);
    fixture.nativeElement.querySelector('[value="high"]').click();
    fixture.detectChanges();
    expect(chosen).toEqual(['high']);
    expect(fixture.nativeElement.querySelectorAll(':checked')).toHaveLength(1);
    expect(fixture.nativeElement.querySelector(':checked').value).toBe('high');
  });
});
