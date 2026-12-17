import { TestBed } from '@angular/core/testing';
import { toIndicator } from 'app/services/data-management/data-management.mapper';
import { InfoHint } from './info-hint.component';

it('zeigt aufbereitete Kurzangaben und adressiert die vollständigen Metadaten über die Kennung', () => {
  const fixture = TestBed.createComponent(InfoHint);
  const indicator = toIndicator({
    indicatorId: 'test',
    indicatorName: 'Indikator',
    metadata: {
      description: '<b>Beschreibung</b>',
      datasource: 'Quelle',
      lastUpdate: '2025-01-01',
    },
  });
  fixture.componentRef.setInput('indicator', indicator);
  fixture.detectChanges();
  const host: HTMLElement = fixture.nativeElement;
  const panel = host.querySelector<HTMLElement>('[popover]')!;
  expect(host.querySelector('.trigger')!.getAttribute('popovertarget')).toBe(panel.id);
  expect(panel.querySelectorAll('dd')).toHaveLength(3);
  expect(panel.querySelector('dd')?.textContent).toBe('Beschreibung');
  const select = jest.fn();
  fixture.componentInstance.showAll.subscribe(select);
  panel.querySelector('button')!.click();
  expect(select).toHaveBeenCalledWith('test');
});

it('blendet den Knopf ohne verfügbare Metadaten aus', () => {
  const fixture = TestBed.createComponent(InfoHint);
  fixture.componentRef.setInput('indicator', toIndicator({ indicatorId: 'empty' }));
  fixture.detectChanges();
  expect(fixture.nativeElement.querySelector('button')).toBeNull();
});

it('zeigt eine vorhandene Zusatzangabe, wenn die üblichen Kurzangaben fehlen', () => {
  const fixture = TestBed.createComponent(InfoHint);
  fixture.componentRef.setInput('indicator', {
    id: 'methode',
    name: 'Berechnung',
    metadata: { method: 'Gewichteter Mittelwert', notes: 'Langjährige Reihe' },
  });
  fixture.detectChanges();
  const host: HTMLElement = fixture.nativeElement;
  expect(host.querySelector('dd')?.textContent).toBe('Gewichteter Mittelwert');
  expect(host.querySelector('button[popovertargetaction="hide"]')).not.toBeNull();
  fixture.componentRef.setInput('inlineDetails', true);
  fixture.detectChanges();
  expect(Array.from(host.querySelectorAll('dd'), (dd) => dd.textContent)).toEqual([
    'Gewichteter Mittelwert',
    'Langjährige Reihe',
  ]);
  expect(host.querySelector('button[popovertargetaction="hide"]')).toBeNull();
});
