import { TestBed } from '@angular/core/testing';
import { MapChoices } from './map-choices.component';

describe('Getrennte Kartensteuerung ohne eigenen Auswahlzustand', () => {
  function setup(controls: 'all' | 'levels' | 'indicators') {
    const fixture = TestBed.createComponent(MapChoices);
    fixture.componentRef.setInput('controls', controls);
    fixture.componentRef.setInput('levels', [{ id: 'a', name: 'Stadtteile' }]);
    fixture.componentRef.setInput('choices', [
      { id: null, name: 'Hauptindikator', lead: true },
      { id: 'other', name: 'Zweiter Indikator', lead: false },
    ]);
    fixture.detectChanges();
    return fixture;
  }

  it.each(['all', 'levels', 'indicators'] as const)(
    'zeigt im Modus %s genau die beauftragten Steuerungen',
    (controls) => {
      const fixture = setup(controls);
      const root: HTMLElement = fixture.nativeElement;
      expect(root.querySelectorAll('.level-single')).toHaveLength(
        controls === 'indicators' ? 0 : 1
      );
      expect(root.querySelectorAll('.indicator-choice')).toHaveLength(
        controls === 'levels' ? 0 : 1
      );
    }
  );

  it('übernimmt den gemeinsamen Offenstatus auch nach erneutem Mounten', () => {
    const fixture = setup('indicators');
    const details = fixture.nativeElement.querySelector('details') as HTMLDetailsElement;
    const emit = jest.spyOn(fixture.componentInstance.indicatorExpandedChange, 'emit');
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
    expect(emit).toHaveBeenLastCalledWith(true);
    fixture.destroy();
    const restored = setup('indicators');
    restored.componentRef.setInput('indicatorExpanded', true);
    restored.detectChanges();
    const restoredDetails = restored.nativeElement.querySelector('details') as HTMLDetailsElement;
    expect(restoredDetails.open).toBe(true);
    const restoredEmit = jest.spyOn(restored.componentInstance.indicatorExpandedChange, 'emit');
    restoredDetails.open = false;
    restoredDetails.dispatchEvent(new Event('toggle'));
    expect(restoredEmit).toHaveBeenLastCalledWith(false);
  });

  it('behält Auswahl und aufgeklappten Zustand beim Wechsel über den Footer', () => {
    const fixture = setup('indicators');
    const root: HTMLElement = fixture.nativeElement;
    const details = root.querySelector<HTMLDetailsElement>('details')!;
    const emit = jest.spyOn(fixture.componentInstance.indicatorChange, 'emit');
    details.open = true;
    root.querySelectorAll<HTMLInputElement>('input')[1]!.dispatchEvent(new Event('change'));
    expect(emit).toHaveBeenCalledWith('other');
    fixture.componentRef.setInput('shownId', 'other');
    fixture.detectChanges();
    expect(root.querySelectorAll<HTMLInputElement>('input')[1]!.checked).toBe(true);
    expect(details.open).toBe(true);
    root.querySelectorAll<HTMLInputElement>('input')[0]!.dispatchEvent(new Event('change'));
    expect(emit).toHaveBeenLastCalledWith(null);
    fixture.componentRef.setInput('shownId', null);
    fixture.detectChanges();
    expect(root.querySelectorAll<HTMLInputElement>('input')[0]!.checked).toBe(true);
    expect(details.open).toBe(true);
  });
});
