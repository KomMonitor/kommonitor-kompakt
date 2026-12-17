import { TestBed } from '@angular/core/testing';
import { assess, format, type Thresholds } from 'app/util/thresholds';
import { MetricTile } from './metric-tile.component';

describe('Glance figure assessment', () => {
  const thresholds: Thresholds = { lowerBound: 15, upperBound: 25, favourable: 'low' };
  it('retains accessible level and year when the group supplies the visible reference', () => {
    const fixture = TestBed.createComponent(MetricTile);
    fixture.componentRef.setInput('label', 'Highest value');
    fixture.componentRef.setInput('value', 31);
    fixture.componentRef.setInput('spatialLevel', 'Stadtteile');
    fixture.componentRef.setInput('year', 2025);
    fixture.componentRef.setInput('sharedReference', true);
    fixture.detectChanges();
    const tile: HTMLElement = fixture.nativeElement.querySelector('figure');
    expect(tile.querySelector('.reference')).toBeNull();
    expect(tile.getAttribute('aria-label')).toContain('Stadtteile, Stand 2025');
  });

  it('erhält Gebietsmittelwert im Text für Export und Vorlesen trotz Trennstelle', () => {
    const fixture = TestBed.createComponent(MetricTile);
    fixture.componentRef.setInput('label', 'Gebietsmittelwert');
    fixture.componentRef.setInput('value', 12);
    fixture.componentRef.setInput('glance', true);
    fixture.detectChanges();
    const tile: HTMLElement = fixture.nativeElement.querySelector('figure');
    const caption = tile.querySelector('figcaption')!;
    expect(caption.querySelector('.compound-break')).not.toBeNull();
    expect(caption.textContent?.trim()).toBe('Gebietsmittelwert');
    expect(tile.getAttribute('aria-label')).toContain('Gebietsmittelwert,');
    fixture.componentRef.setInput('label', 'Anteil öffentlicher Grünflächen');
    fixture.detectChanges();
    expect(caption.textContent?.trim()).toBe('Anteil öffentlicher Grünflächen');
    expect(caption.querySelector('.compound-break')).toBeNull();
  });

  it.each([
    [12, 'good'],
    [20, 'medium'],
    [31, 'poor'],
  ])('keeps the readable assessment for value %s', (value, level) => {
    const fixture = TestBed.createComponent(MetricTile);
    fixture.componentRef.setInput('label', 'Highest value');
    fixture.componentRef.setInput('value', value);
    fixture.componentRef.setInput('thresholds', thresholds);
    fixture.componentRef.setInput('glance', true);
    fixture.detectChanges();

    const tile: HTMLElement = fixture.nativeElement.querySelector('figure');
    const assessment = assess(value, thresholds);
    expect(tile.classList.contains('glance')).toBe(true);
    expect(tile.classList.contains(`level-${level}`)).toBe(true);
    expect(tile.querySelector('.level-name')?.textContent).toContain(assessment.text);
    expect(tile.querySelector('.range')?.textContent).toContain(assessment.range);
    expect(tile.getAttribute('aria-label')).toContain(assessment.text);
  });

  it('keeps unassessed figures neutral without inventing a rating', () => {
    const fixture = TestBed.createComponent(MetricTile);
    fixture.componentRef.setInput('label', 'Spread');
    fixture.componentRef.setInput('value', 31);
    fixture.componentRef.setInput('glance', true);
    fixture.detectChanges();

    const tile: HTMLElement = fixture.nativeElement.querySelector('figure');
    expect(tile.classList.contains('level-neutral')).toBe(true);
    expect(tile.querySelector('.rating')).toBeNull();
    expect(tile.getAttribute('aria-label')).toContain('Spread');
  });

  it('leaves the stronger presentation opt-in for other metric tiles', () => {
    const fixture = TestBed.createComponent(MetricTile);
    fixture.componentRef.setInput('label', 'Selected area');
    fixture.componentRef.setInput('value', 12);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('figure').classList.contains('glance')).toBe(false);
  });

  it('keeps the real empty preview tile structure without values or an invented assessment', () => {
    const fixture = TestBed.createComponent(MetricTile);
    fixture.componentRef.setInput('label', 'Höchster Wert');
    fixture.componentRef.setInput('value', 31);
    fixture.componentRef.setInput('thresholds', thresholds);
    fixture.componentRef.setInput('glance', true);
    fixture.componentRef.setInput('preview', true);
    fixture.componentRef.setInput('previewRating', true);
    fixture.detectChanges();
    const tile: HTMLElement = fixture.nativeElement.querySelector('figure');
    expect(tile.classList.contains('level-neutral')).toBe(true);
    expect(tile.querySelector('.number-big')?.textContent).toBe('—');
    expect(tile.querySelector('.kind')).not.toBeNull();
    expect(tile.querySelector('.rating')).not.toBeNull();
    expect(tile.querySelector('.reference')).not.toBeNull();
    expect(tile.querySelector('.level-name')).toBeNull();
    expect(tile.getAttribute('aria-label')).toBe('Höchster Wert, Vorschau ohne Daten');
    expect(tile.textContent).not.toContain('31');
    fixture.componentRef.setInput('previewRating', false);
    fixture.detectChanges();
    expect(tile.querySelector('.rating')).toBeNull();
    fixture.componentRef.setInput('preview', false);
    fixture.componentRef.setInput('value', null);
    fixture.detectChanges();
    expect(tile.querySelector('.number-big')?.textContent).toBe(format(null, 1));
  });
});

describe('Ampellogik', () => {
  const lowIsGood: Thresholds = {
    lowerBound: 15,
    upperBound: 25,
    favourable: 'low',
  };

  it('bleibt ohne Schwellenwerte neutral', () => {
    expect(assess(23, undefined).level).toBe('neutral');
  });

  it('bewertet niedrige Werte als günstig, wenn niedrig gut ist', () => {
    expect(assess(12, lowIsGood).level).toBe('good');
    expect(assess(20, lowIsGood).level).toBe('medium');
    expect(assess(31, lowIsGood).level).toBe('poor');
  });

  it('dreht die Bewertung um, wenn hohe Werte gut sind', () => {
    const highIsGood: Thresholds = { ...lowIsGood, favourable: 'high' };
    expect(assess(31, highIsGood).level).toBe('good');
    expect(assess(12, highIsGood).level).toBe('poor');
  });

  it('liefert zu jeder Stufe Text und Zeichen, nicht nur Farbe', () => {
    for (const value of [12, 20, 31]) {
      const b = assess(value, lowIsGood);
      expect(b.text).not.toBe('');
      expect(b.sign).not.toBe('');
    }
  });

  it('schreibt den Wertebereich der Stufe aus, damit die Einstufung nachvollziehbar ist', () => {
    expect(assess(12, lowIsGood, 'Prozent').range).toBe('bis 15 Prozent');
    expect(assess(20, lowIsGood, 'Prozent').range).toBe('15 Prozent bis 25 Prozent');
    expect(assess(31, lowIsGood, 'Prozent').range).toBe('ab 25 Prozent');
  });

  it('benennt die Stufen ohne Wertung, wo die Daten keine hergeben', () => {
    const unrated: Thresholds = {
      lowerBound: 18,
      upperBound: 28,
      favourable: 'none',
      wording: { low: 'junger Stadtteil', middle: 'wie der Durchschnitt', high: 'alter Stadtteil' },
    };
    const b = assess(33, unrated, 'Prozent');
    expect(b.level).toBe('neutral');
    expect(b.text).toBe('alter Stadtteil');
    expect(b.range).toBe('ab 28 Prozent');
  });

  it('rundet nach den Nachkommastellen des Indikators', () => {
    expect(format(23.04, 1)).toBe('23,0');
    expect(format(23.04, 0)).toBe('23');
    expect(format(null, 1)).toBe('keine Angabe');
  });
});
