import { TestBed } from '@angular/core/testing';
import { EditorCanvas } from './editor-canvas.component';
import { VIEWS } from '../topic-view/topic-views.data';

describe('Redaktionsfläche, lesbarer Blockkopf', () => {
  it('zeigt den echten Indikatornamen über der Datenvorschau statt der gespeicherten Kennung', () => {
    TestBed.configureTestingModule({ imports: [EditorCanvas] });
    const fixture = TestBed.createComponent(EditorCanvas);
    fixture.componentRef.setInput('draft', { ...VIEWS[0], leadIndicator: 'internal-id' });
    fixture.componentRef.setInput('visibleEditorBlocks', [
      { id: 'map', label: 'Karte', width: 12, visible: true },
    ]);
    fixture.componentRef.setInput('removedBlocks', []);
    fixture.componentRef.setInput('previewDataset', {
      indicator: { name: 'Echter Indikatorname', years: [], decimals: 1, unit: '%' },
      spatialLevel: { name: 'Stadtteile' },
      rows: [],
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.view-list')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Ansicht wechseln');
    expect(fixture.nativeElement.textContent).not.toContain('Neue Ansicht');
    expect(fixture.nativeElement.textContent).toContain('Blöcke anordnen');
    expect(fixture.componentInstance.draft().id).toBe(VIEWS[0].id);
    const header = fixture.nativeElement.querySelector('.block-select');
    expect(header.textContent).toContain('Echter Indikatorname');
    expect(header.textContent).not.toContain('internal-id');
  });
  it('ändert die Breite per beschrifteter Auswahl und hält Verschieben an den Rändern gesperrt', () => {
    TestBed.configureTestingModule({ imports: [EditorCanvas] });
    const fixture = TestBed.createComponent(EditorCanvas);
    fixture.componentRef.setInput('draft', VIEWS[0]);
    fixture.componentRef.setInput('visibleEditorBlocks', [
      { id: 'map', label: 'Karte', width: 12, visible: true },
      { id: 'trend', label: 'Zeitreihe', width: 6, visible: true },
    ]);
    fixture.componentRef.setInput('removedBlocks', []);
    const changed = jest.fn();
    const moved = jest.fn();
    fixture.componentInstance.widthChanged.subscribe(changed);
    fixture.componentInstance.blockMoved.subscribe(moved);
    fixture.detectChanges();
    const cards = fixture.nativeElement.querySelectorAll('.block-card');
    const choices = cards[0].querySelector('[role="radiogroup"][aria-label="Breite für Karte"]');
    expect(
      [...choices.querySelectorAll('input')].map((b: HTMLInputElement) =>
        b.getAttribute('data-width')
      )
    ).toEqual(['3', '6', '9', '12']);
    expect(choices.textContent.trim()).toBe('');
    expect(choices.querySelector('[data-width="12"]').checked).toBe(true);
    expect(choices.querySelectorAll('input:checked')).toHaveLength(1);
    expect(
      [...choices.querySelectorAll('input')].every(
        (input: HTMLInputElement) => input.name === 'block-width-map'
      )
    ).toBe(true);
    expect(cards[1].querySelector('input').name).toBe('block-width-trend');
    const actions = cards[0].querySelector('.block-actions');
    expect(actions.children[0].classList.contains('move-choices')).toBe(true);
    expect(actions.children[0].children[0].getAttribute('data-move')).toBe('up');
    expect(actions.children[0].children[1].getAttribute('data-move')).toBe('down');
    expect(actions.children[1]).toBe(choices);
    expect(cards[0].lastElementChild.classList.contains('block-footer')).toBe(true);
    expect(cards[0].querySelector('.block-footer button').textContent.trim()).toBe('Entfernen');
    expect(choices.querySelector('[data-width="3"]').getAttribute('aria-label')).toBe(
      'Viertel der Breite'
    );
    choices.querySelector('[data-width="6"]').click();
    expect(changed).toHaveBeenCalledWith({ id: 'map', width: 6 });
    expect(choices.querySelector('[data-width="6"]').checked).toBe(true);
    expect(choices.querySelectorAll('input:checked')).toHaveLength(1);
    expect(cards[1].querySelector('input:checked').value).toBe('6');
    expect(cards[0].querySelector('[data-move="up"]').disabled).toBe(true);
    expect(cards[1].querySelector('[data-move="down"]').disabled).toBe(true);
    cards[0].querySelector('[data-move="down"]').click();
    expect(moved).toHaveBeenCalledWith({ id: 'map', direction: 1 });
  });
});

describe('Exakte Breitenanzeige für gespeicherte Drittel und neue Viertel', () => {
  it.each([4, 8, 3, 6, 9, 12])(
    'projiziert Breite %s im Editor korrekt auf vier Optionen ohne Eingangsänderung',
    (width) => {
      const fixture = TestBed.createComponent(EditorCanvas);
      fixture.componentRef.setInput('draft', VIEWS[0]);
      const blocks = [
        { id: 'interpretation', label: 'Einordnung', visible: true, width },
        { id: 'media', label: 'Medien', visible: true, width: 12 - width || 12 },
      ];
      fixture.componentRef.setInput('visibleEditorBlocks', blocks);
      fixture.componentRef.setInput('removedBlocks', []);
      const changed = jest.fn();
      fixture.componentInstance.widthChanged.subscribe(changed);
      fixture.detectChanges();
      const card: HTMLElement = fixture.nativeElement.querySelector('.block-card');
      const checked = card.querySelectorAll<HTMLInputElement>('input:checked');
      expect(checked).toHaveLength(1);
      const projected = width === 4 ? 3 : width === 8 ? 9 : width;
      expect(checked[0]!.value).toBe(String(projected));
      const values = [...card.querySelectorAll<HTMLInputElement>('[data-width]')].map((input) =>
        Number(input.value)
      );
      expect(values).toEqual([3, 6, 9, 12]);
      expect(changed).not.toHaveBeenCalled();
      expect(blocks[0]!.width).toBe(width);
      if (width !== 12) {
        expect(card.dataset['rowMinSpan']).toBe(String(Math.min(projected, 12 - projected)));
        expect(fixture.nativeElement.querySelectorAll('.block-card')[1].dataset.rowMinSpan).toBe(
          card.dataset['rowMinSpan']
        );
      }
      const next = width === 6 ? 9 : 6;
      card.querySelector<HTMLInputElement>(`[data-width="${next}"]`)!.click();
      expect(changed).toHaveBeenCalledWith({ id: 'interpretation', width: next });
    }
  );
});
