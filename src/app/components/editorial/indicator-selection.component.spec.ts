import { TestBed } from '@angular/core/testing';
import { IndicatorSelectionPanel } from './indicator-selection.component';
import { toIndicator, toTopic } from 'app/services/data-management/data-management.mapper';

const source = toIndicator({
  indicatorId: 'a',
  datasetName: 'Anteil Kinder',
  unit: '%',
  topicReference: 'child',
});
const topics = [
  toTopic({
    topicId: 'root',
    topicName: 'Bevölkerung',
    topicResource: 'indicator',
    subTopics: [{ topicId: 'child', topicName: 'Altersstruktur', topicResource: 'indicator' }],
  }),
];

describe('Subject-organized indicator selection', () => {
  function setup(
    indicators = [source],
    selections = [{ key: 'lead', id: source.id, name: source.name }]
  ) {
    TestBed.configureTestingModule({ imports: [IndicatorSelectionPanel] });
    const fixture = TestBed.createComponent(IndicatorSelectionPanel);
    fixture.componentRef.setInput('indicators', indicators);
    fixture.componentRef.setInput('selections', selections);
    fixture.componentRef.setInput(
      'leadSelectionKey',
      selections.some((entry) => entry.key === 'lead') ? 'lead' : null
    );
    fixture.componentRef.setInput('topics', topics);
    fixture.detectChanges();
    return fixture;
  }

  it('distinguishes an empty primary selection from the search for additions', () => {
    const fixture = setup([source], []);
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('label')?.textContent).toContain('Hauptindikator auswählen');
    expect(host.querySelector('details')).toBeNull();
    fixture.componentRef.setInput('selections', [
      { key: 'lead', id: source.id, name: source.name },
    ]);
    fixture.componentRef.setInput('leadSelectionKey', 'lead');
    fixture.detectChanges();
    expect(host.querySelector('label')?.textContent).toContain('Weiteren Indikator hinzufügen');
    expect(host.querySelector('[aria-label="Hauptindikator"]')?.textContent).toContain(
      'Anteil Kinder'
    );
    expect(host.textContent).toContain('Bevölkerung / Altersstruktur');
  });

  it('separates additions and emits their original slot when removing them', () => {
    const other = { ...source, id: 'b', name: 'Anteil Ältere' };
    const fixture = setup(
      [source, other],
      [
        { key: 'lead', id: 'a', name: source.name },
        { key: 'companion', id: 'b', name: other.name },
      ]
    );
    const removed = jest.fn();
    fixture.componentInstance.remove.subscribe(removed);
    const group = fixture.nativeElement.querySelector(
      '[aria-label="Ergänzender Indikator"]'
    ) as HTMLElement;
    expect(group.textContent).toContain(other.name);
    expect(group.textContent).not.toContain(source.name);
    group.querySelector('button')!.click();
    expect(removed).toHaveBeenCalledWith(1);
  });

  it('emits mouse and keyboard selections and restores the search field', () => {
    const selectable = { ...source, years: [2025], spatialLevels: ['Stadtteile'] };
    const other = { ...selectable, id: 'b', name: 'Anteil Ältere' };
    const fixture = setup([selectable, other], []);
    const host = fixture.nativeElement as HTMLElement;
    const search = host.querySelector('input')!;
    const chosen = jest.fn();
    fixture.componentInstance.selectionChange.subscribe(chosen);
    search.focus();
    search.value = 'Kinder';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('button[role="option"]')!.click();
    fixture.detectChanges();
    expect(chosen).toHaveBeenLastCalledWith(selectable);
    expect(search.value).toBe('');
    expect(document.activeElement).toBe(search);
    expect(host.querySelector('button[role="option"]')).toBeNull();

    search.value = 'Ältere';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(chosen).toHaveBeenLastCalledWith(other);
    expect(search.value).toBe('');
  });

  it('keeps an unresolvable selection with a removable message', () => {
    const fixture = setup([], [{ key: 'lead', id: 'old', name: 'Frühere Quelle' }]);
    expect(fixture.nativeElement.textContent).toContain('Frühere Quelle');
    expect(fixture.nativeElement.textContent).toContain('Im aktuellen Katalog nicht verfügbar');
    expect(
      fixture.nativeElement.querySelector('button[aria-label="Frühere Quelle entfernen"]')
    ).not.toBeNull();
  });

  it('invents neither subject details nor class hints when metadata is missing', () => {
    const fixture = setup([{ ...source, interpretation: '', years: [], spatialLevels: [] }]);
    expect(fixture.nativeElement.querySelector('details')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Klassenstufen');
  });

  it('shows actual classes and trusted subject text only in the expandable section', () => {
    const fixture = setup([
      {
        ...source,
        interpretation: '<p>Hohe Klasse bedeutet geringeren Status.</p>',
        categories: [{ value: 1, label: 'hoch' }],
        metadata: {
          description: '<p>Beschreibung</p><script>evil()</script>',
          source: 'Statistikstelle',
        },
        years: [2025, 2020],
        spatialLevels: ['Stadtteile'],
      },
    ]);
    const host = fixture.nativeElement as HTMLElement;
    expect(host.textContent).toContain('Klassenstufen, keine Messwerte');
    expect(host.querySelector('details')?.open).toBe(false);
    expect(host.querySelector('dl')?.textContent).toContain('2020, 2025');
    expect(host.querySelector('dl')?.textContent).toContain('Statistikstelle');
    expect(host.querySelector('dl')?.textContent).toContain(
      'Hohe Klasse bedeutet geringeren Status.'
    );
    expect(host.textContent).not.toContain('evil()');
    expect(host.querySelector('script')).toBeNull();
  });
  it('retains selections outside changed themes and toggles the search scope deliberately', () => {
    const fixture = setup();
    fixture.componentRef.setInput('topicField', 'Bildung');
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.textContent).toContain('Außerhalb des gewählten Themenfelds');
    expect(host.textContent).toContain('Anteil Kinder');
    expect(host.querySelectorAll('.selected-indicators li')).toHaveLength(1);
    const input = host.querySelector('input')!;
    input.dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    expect(host.querySelectorAll('button[role="option"]')).toHaveLength(0);
    Array.from(host.querySelectorAll('button'))
      .find((button) => button.textContent?.trim() === 'Alle Themenfelder durchsuchen')!
      .click();
    fixture.detectChanges();
    expect(host.querySelectorAll('button[role="option"]')).toHaveLength(1);
    expect(host.textContent).toContain('Suchbereich Alle Themenfelder');
    fixture.componentRef.setInput('topicField', 'Bevölkerung');
    fixture.detectChanges();
    expect(host.textContent).toContain('einschließlich Unterthemen');
    expect(host.textContent).not.toContain('Außerhalb des gewählten Themenfelds');
  });

  it('shows unavailable picks from older saved views and actual dates and category labels without inference', () => {
    const fixture = setup([
      {
        ...source,
        years: [],
        spatialLevels: [],
        applicableDates: ['2025-06-30'],
        categories: [{ value: 2, label: 'Quelle Klasse B' }],
      },
    ]);
    expect(fixture.nativeElement.textContent).toContain('Keine verfügbaren Datenstände');
    expect(fixture.nativeElement.querySelector('dl').textContent).toContain('30.06.2025');
    expect(fixture.nativeElement.querySelector('dl').textContent).toContain('2 = Quelle Klasse B');
    expect(
      fixture.nativeElement.querySelector('[aria-label="Anteil Kinder entfernen"]')
    ).not.toBeNull();
  });
});
