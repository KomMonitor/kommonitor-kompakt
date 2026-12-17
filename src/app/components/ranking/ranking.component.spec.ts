import { TestBed } from '@angular/core/testing';
import { Ranking } from './ranking.component';
import { toIndicator } from 'app/services/data-management/data-management.mapper';
import { ranking, type Dataset } from 'app/models/domain.models';
import { By } from '@angular/platform-browser';
import { ImageExport } from '../image-export/image-export.component';
import * as imageAdapter from 'app/util/image-export';

describe('Vollständige Rangliste und Tabelle', () => {
  afterEach(() => jest.restoreAllMocks());
  function dataset(values: (number | null)[]): Dataset {
    return {
      indicator: toIndicator({ indicatorId: 'test', indicatorName: 'Testindikator', precision: 0 }),
      spatialLevel: { id: 'level', name: 'Testgebiete' },
      rows: values.map((value, i) => ({
        area: { id: String(i), name: `Gebiet ${String(i).padStart(3, '0')}` },
        values: [{ year: 2025, value }],
      })),
    };
  }
  function setup(data: Dataset) {
    const fixture = TestBed.createComponent(Ranking);
    fixture.componentRef.setInput('dataset', data);
    fixture.componentRef.setInput('year', 2025);
    fixture.detectChanges();
    return fixture;
  }
  it.each([
    { values: [-100, -1], zero: 100, widths: [1, 100], lefts: [99, 0] },
    { values: [-10, 30], zero: 25, widths: [75, 25], lefts: [25, 0] },
    { values: [10, 20], zero: 0, widths: [100, 50], lefts: [0, 0] },
    { values: [0, 0], zero: 0, widths: [0, 0], lefts: [0, 0] },
  ])(
    'F06 draws signed ranking $values from a shared zero axis including PNG',
    async ({ values, zero, widths, lefts }) => {
      const fixture = setup(dataset(values));
      const fills = [...fixture.nativeElement.querySelectorAll('.bar .row .fill')] as HTMLElement[];
      expect(fills.map((fill) => parseFloat(fill.style.width))).toEqual(widths);
      expect(fills.map((fill) => parseFloat(fill.style.left))).toEqual(lefts);
      const axis = fixture.nativeElement.querySelector('.zero-axis') as HTMLElement;
      expect(parseFloat(axis.style.left)).toBe(zero);
      expect(axis.textContent).toBe('0');
      expect(fixture.nativeElement.querySelector('.comparison')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('caption').textContent).toContain('Nullachse');
      for (const value of values)
        expect(fixture.nativeElement.querySelector('tbody').textContent).toContain(String(value));
      const rectangles: number[][] = [];
      const strokes: number[][] = [];
      const original = imageAdapter.canvasFor;
      jest.spyOn(imageAdapter, 'canvasFor').mockImplementation((width, height) => {
        const canvas = original(width, height);
        const context = canvas.getContext('2d')!;
        context.fillRect = jest.fn((...args: number[]) => rectangles.push(args));
        context.moveTo = jest.fn((...args: number[]) => strokes.push(args));
        return canvas;
      });
      jest.spyOn(imageAdapter, 'pngBlob').mockResolvedValue(new Blob());
      const download = jest.spyOn(imageAdapter, 'downloadPng').mockImplementation(() => undefined);
      fixture.debugElement
        .query(By.directive(ImageExport))
        .nativeElement.querySelector('button')
        .click();
      await fixture.whenStable();
      expect(download).toHaveBeenCalled();
      const [start, , span] = rectangles[0];
      expect(span).toBeGreaterThan(560);
      widths.forEach((width, index) =>
        expect(rectangles).toContainEqual([
          start + (span * lefts[index]) / 100,
          11 + index * 34,
          (span * width) / 100,
          18,
        ])
      );
      expect(strokes.some(([x]) => x === start + (span * zero) / 100)).toBe(true);
      const mean = parseFloat(fixture.nativeElement.querySelector('.comparison').style.left);
      expect(strokes[1][0]).toBeCloseTo(start + (span * mean) / 100);
    }
  );
  it('bemisst die PNG-Spur nach der Schrift und bricht lange Stufenbeschriftungen um', async () => {
    const data = dataset([1, 2]);
    const longName = 'Eine sehr lange fachliche Bezeichnung für die zweite Stufe des Indikators';
    data.indicator.categories = [
      { value: 1, label: 'Kurz' },
      { value: 2, label: longName },
    ];
    const fixture = setup(data);
    const rectangles: number[][] = [];
    const texts: Array<[string, number, number]> = [];
    const original = imageAdapter.canvasFor;
    jest.spyOn(imageAdapter, 'canvasFor').mockImplementation((width, height, design) => {
      const canvas = original(width, height, design);
      const context = canvas.getContext('2d')!;
      context.measureText = (text: string) => ({ width: text.length * 8 }) as TextMetrics;
      context.fillRect = jest.fn((...args: number[]) => rectangles.push(args));
      context.fillText = jest.fn((text, x, y) => texts.push([text, x, y]));
      return canvas;
    });
    const action = fixture.debugElement.query(By.directive(ImageExport))
      .componentInstance as ImageExport;
    await action.capture()(() => true);
    const tracks = rectangles.filter(([, , , h]) => h === 18);
    const [x, , width] = tracks[0];
    const value = texts.find(([t]) => t.includes('Gebiete ('))!;
    expect(width).toBeGreaterThan(280);
    expect(value[1]).toBeGreaterThan(x + width);
    expect(value[1] + value[0].length * 8).toBeLessThanOrEqual(800 - 12);
    const nameLines = texts.filter(([t, left]) => left < x && longName.includes(t));
    expect(nameLines.length).toBeGreaterThan(1);
    expect(nameLines.map(([t]) => t).join(' ')).toBe(longName);
    expect(nameLines.every(([t, left]) => left + t.length * 8 < x)).toBe(true);
  });
  it('sortiert dieselbe Auswahl und erhält die wertbasierten Ränge', () => {
    const fixture = setup(dataset([2, null, 2, -1]));
    const host: HTMLElement = fixture.nativeElement;
    const toolbar = host.querySelector('.ranking-toolbar')!;
    expect(toolbar.querySelectorAll('button')).toHaveLength(1);
    const arrow = toolbar.querySelector('button')!;
    const headers = host.querySelectorAll<HTMLTableCellElement>('thead th');
    const name = headers[1].querySelector('button')!;
    expect(arrow.textContent?.trim()).toBe('');
    expect(arrow.querySelector('svg')?.classList.contains('descending')).toBe(true);
    const sort = (button: HTMLButtonElement) => {
      button.click();
      fixture.detectChanges();
      return Array.from(host.querySelectorAll<HTMLTableRowElement>('tbody tr'), (row) =>
        row.cells[0].textContent!.trim()
      );
    };
    expect(sort(arrow)).toEqual(['3', '1', '1', 'Kein Rang']);
    expect(arrow.querySelector('svg')?.classList.contains('descending')).toBe(false);
    expect(sort(name)).toEqual(['1', 'Kein Rang', '1', '3']);
    expect(sort(name)).toEqual(['3', '1', 'Kein Rang', '1']);
    expect(sort(arrow)).toEqual(['3', '1', '1', 'Kein Rang']);
    expect(sort(arrow)).toEqual(['1', '1', '3', 'Kein Rang']);
    expect(headers[2].getAttribute('aria-sort')).toBe('descending');
    headers[1].querySelector('button')!.click();
    fixture.detectChanges();
    expect(headers[2].hasAttribute('aria-sort')).toBe(false);
    expect(headers[1].getAttribute('aria-sort')).toBe('ascending');
    expect(arrow.getAttribute('aria-label')).toContain('aufsteigend sortieren');
  });

  it.each([false, true])(
    'bündelt Tabelle und Export geschlossen, Diagramm bleibt sichtbar (%s)',
    (categorical) => {
      const data = dataset([1, 2]);
      if (categorical) data.indicator.categories = [{ value: 1, label: 'Stufe Eins' }];
      const fixture = setup(data);
      const host: HTMLElement = fixture.nativeElement;
      const tools = host.querySelector<HTMLDetailsElement>('details')!;
      expect(host.querySelectorAll('details')).toHaveLength(1);
      expect(tools.open).toBe(false);
      expect(tools.querySelector('summary')?.textContent).toBe('Daten und Export');
      expect(tools.querySelector('table')).not.toBeNull();
      expect(tools.querySelector('app-image-export')).not.toBeNull();
      expect(host.querySelector('.ranking')?.lastElementChild).toBe(tools);
      expect(host.querySelector('.bar')?.closest('details')).toBeNull();
    }
  );
  it.each([0, 1, 7, 15])('zeigt kleinen Bestand mit %s Gebieten vollständig', (count) => {
    const fixture = setup(dataset(Array.from({ length: count }, (_, i) => i)));
    expect(fixture.nativeElement.querySelectorAll('tbody tr')).toHaveLength(count);
    expect(fixture.nativeElement.querySelector('.show-all')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain(`${count} von ${count}`);
  });
  it('erweitert beide Darstellungen gemeinsam und klappt mit bleibendem Knopf wieder ein', () => {
    const fixture = setup(dataset(Array.from({ length: 1200 }, (_, i) => i)));
    const element = fixture.nativeElement as HTMLElement;
    const button = element.querySelector<HTMLButtonElement>('.show-all')!;
    expect(element.querySelectorAll('tbody tr')).toHaveLength(15);
    button.click();
    fixture.detectChanges();
    expect(element.querySelectorAll('tbody tr')).toHaveLength(1200);
    expect(element.querySelectorAll('.bar .row')).toHaveLength(1200);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    button.click();
    fixture.detectChanges();
    expect(element.querySelectorAll('tbody tr')).toHaveLength(15);
    expect(element.querySelector<HTMLButtonElement>('.show-all')).toBe(button);
  });
  it('ordnet fehlende Werte nach echter Null und gibt Gleichständen denselben Rang', () => {
    const data = dataset([null, 0, 4, 4, -2, null]);
    data.rows.reverse();
    const fixture = setup(data);
    const rows = [...fixture.nativeElement.querySelectorAll('tbody tr')] as HTMLTableRowElement[];
    expect(rows.map((row) => row.cells[0].textContent?.trim())).toEqual([
      '1',
      '1',
      '3',
      '4',
      'Kein Rang',
      'Kein Rang',
    ]);
    expect(rows.map((row) => row.cells[1].textContent?.trim())).toEqual([
      'Gebiet 002',
      'Gebiet 003',
      'Gebiet 001',
      'Gebiet 004',
      'Gebiet 000',
      'Gebiet 005',
    ]);
    expect(rows[2].cells[2].textContent?.trim()).toBe('0');
    expect(rows[4].cells[2].textContent).toContain('keine Angabe');
    expect(ranking(data, 2025).map((entry) => entry.area.id)).toEqual(['2', '3', '1', '4']);
  });
  it('sortiert die Topgebiete und die gefilterte Gesamtliste in Balken und Tabelle identisch', () => {
    const data = dataset(Array.from({ length: 20 }, (_, i) => i));
    for (const [i, row] of data.rows.entries()) row.area.parent = i < 10 ? 'West' : 'Ost';
    const fixture = setup(data);
    const host: HTMLElement = fixture.nativeElement;
    const values = () => {
      const bars = Array.from(host.querySelectorAll('.bar .number-big'), (e) =>
        e.textContent?.trim()
      );
      const table = Array.from(host.querySelectorAll('tbody td:last-child'), (e) =>
        e.textContent?.trim()
      );
      expect(bars).toEqual(table);
      return bars;
    };
    host.querySelector<HTMLButtonElement>('.sort-choice')!.click();
    fixture.detectChanges();
    expect(values()).toEqual(Array.from({ length: 15 }, (_, i) => String(i + 5)));
    host.querySelector<HTMLButtonElement>('.show-all')!.click();
    fixture.detectChanges();
    const filter = host.querySelector('select')!;
    filter.value = 'West';
    filter.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(values()).toEqual(Array.from({ length: 10 }, (_, i) => String(i)));
  });
  it('setzt Erweiterung bei Jahr- und Indikatorwechsel zurück und verwendet aktuelle Werte', () => {
    const data = dataset(Array.from({ length: 20 }, (_, i) => i));
    const fixture = setup(data);
    fixture.nativeElement.querySelector('.show-all').click();
    fixture.detectChanges();
    fixture.componentRef.setInput('year', 2024);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('tbody tr')).toHaveLength(15);
    expect(fixture.nativeElement.querySelector('tbody').textContent).toContain('keine Angabe');
    fixture.nativeElement.querySelector('.show-all').click();
    fixture.detectChanges();
    fixture.componentRef.setInput('year', 2025);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('tbody tr')).toHaveLength(15);
    fixture.componentRef.setInput('dataset', dataset([0, null]));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(fixture.nativeElement.querySelector('.show-all')).toBeNull();
  });
  it('zeigt auch vollständig fehlende Werte und keine erfundene Vergleichslinie', () => {
    const fixture = setup(dataset([null, null]));
    expect(fixture.nativeElement.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(fixture.nativeElement.querySelector('.comparison')).toBeNull();
  });
  it('enthält bei Stufen auch fehlende und unzugeordnete Gebiete in beiden Darstellungen', () => {
    const data = dataset([1, 1, null, 99, 0]);
    data.indicator.categories = [
      { value: 0, label: 'Niedrig' },
      { value: 1, label: 'Hoch' },
    ];
    const fixture = setup(data);
    const text = fixture.nativeElement.querySelector('tbody').textContent;
    for (const row of data.rows) expect(text).toContain(row.area.name);
    expect(text).toContain('Keine Angabe');
    expect(text).toContain('Keine zugeordnete Stufe');
    expect(fixture.nativeElement.querySelectorAll('.bar .row')).toHaveLength(4);
    expect(fixture.nativeElement.querySelector('.sort-choice')).toBeNull();
    expect(fixture.nativeElement.querySelector('.comparison')).toBeNull();
  });
  it('F08 zeigt 1.4 als unzugeordnet und erhält exakt definierte Dezimalkategorien', () => {
    const data = dataset([1, 1.4, 2, 2.5]);
    data.indicator.categories = [
      { value: 1, label: 'Eins' },
      { value: 2, label: 'Zwei' },
      { value: 2.5, label: 'Halb' },
    ];
    const fixture = setup(data);
    const rows = [...fixture.nativeElement.querySelectorAll('tbody tr')] as HTMLTableRowElement[];
    const unassigned = rows.find((row) => row.textContent?.includes('Keine zugeordnete Stufe'));
    expect(unassigned?.textContent).toContain('Gebiet 001');
    const exact = rows.find((row) => row.textContent?.includes('Halb'));
    expect(exact?.textContent).toContain('Gebiet 003');
  });
  it('exportiert genau die sichtbare Begrenzung samt Jahr, Einheit und Quelle', async () => {
    const data = dataset(Array.from({ length: 20 }, (_, i) => i));
    data.indicator.source = 'Statistikstelle';
    data.indicator.unit = 'Personen';
    const fixture = setup(data);
    const caption = jest.spyOn(imageAdapter, 'captionedImage');
    const action = fixture.debugElement.query(By.directive(ImageExport))
      .componentInstance as ImageExport;
    await action.capture()(() => true);
    expect(caption.mock.calls[0]![1]).toEqual(
      expect.objectContaining({
        source: 'Statistikstelle',
        context: 'Testgebiete, 2025, Einheit: Personen',
      })
    );
    expect(caption.mock.calls[0]![1].legend[0]!.text).toContain('15 von 20');
    fixture.nativeElement.querySelector('.show-all').click();
    fixture.detectChanges();
    await action.capture()(() => true);
    expect(caption.mock.calls[1]![1].legend[0]!.text).toContain('20 von 20');
    expect(caption.mock.calls[1]![0].height).toBeGreaterThan(caption.mock.calls[0]![0].height);
  });
  it('exportiert Stufen einschließlich fehlender und unzugeordneter Werte ohne Durchschnitt', async () => {
    const data = dataset([1, null, 99]);
    data.indicator.categories = [{ value: 1, label: 'Hoch' }];
    const fixture = setup(data);
    const caption = jest.spyOn(imageAdapter, 'captionedImage');
    const action = fixture.debugElement.query(By.directive(ImageExport))
      .componentInstance as ImageExport;
    await action.capture()(() => true);
    const legend = caption.mock.calls[0]![1].legend.map((row) => row.text).join(' ');
    expect(legend).toContain('Verteilung auf die Stufen');
    expect(legend).not.toContain('Durchschnitt');
    expect(caption.mock.calls[0]![0].height).toBe(2 * (3 * 34 + 20));
  });
});
