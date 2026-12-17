import { TestBed } from '@angular/core/testing';
import { Series } from './timeseries.component';
import { toIndicator } from 'app/services/data-management/data-management.mapper';
import { type Dataset } from 'app/models/domain.models';
import * as adapter from 'app/util/image-export';

describe('Time series image export', () => {
  function setup(values: (number | null)[], categorical = false) {
    const data: Dataset = {
      indicator: {
        ...toIndicator({ indicatorId: 'i', indicatorName: 'Bevölkerung' }),
        source: 'Statistikstelle',
        unit: 'Personen',
        categories: categorical ? [{ value: 1, label: 'Stufe Eins' }] : undefined,
      },
      spatialLevel: { id: 'l', name: 'Stadtteile' },
      rows: [
        {
          area: { id: 'a', name: 'Nord' },
          values: values.map((value, index) => ({ year: 2020 + index, value })),
        },
      ],
    };
    const fixture = TestBed.createComponent(Series);
    fixture.componentRef.setInput('dataset', data);
    fixture.componentRef.setInput('areaId', 'a');
    fixture.detectChanges();
    return { fixture, data };
  }
  afterEach(() => jest.restoreAllMocks());
  it.each([
    [-5, 5],
    [-100, -1],
    [-5, -5],
    [0, 0],
  ])('F04 keeps signed values %j inside an ascending scale', (...values: number[]) => {
    const { fixture } = setup(values);
    const svg = fixture.nativeElement.querySelector('svg');
    const scale = [...svg.querySelectorAll('text.scale')].slice(0, 2) as SVGTextElement[];
    const numbers = scale.map((label) => Number(label.textContent!.trim().replace(',', '.')));
    expect(numbers[0]).toBeGreaterThan(numbers[1]);
    for (const point of svg.querySelectorAll('circle.point')) {
      expect(Number(point.getAttribute('cy'))).toBeGreaterThanOrEqual(16);
      expect(Number(point.getAttribute('cy'))).toBeLessThanOrEqual(188);
    }
  });

  it('reserviert Platz für große positive und negative Achsenwerte mit Nachkommastellen', () => {
    jest
      .spyOn(CanvasRenderingContext2D.prototype, 'measureText')
      .mockImplementation((label: string) => ({ width: label.length * 9 }) as TextMetrics);
    const { fixture, data } = setup([-1234567.89, 2345678.91]);
    fixture.componentRef.setInput('dataset', {
      ...data,
      indicator: { ...data.indicator, decimals: 2 },
    });
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const labels = Array.from(host.querySelectorAll<SVGTextElement>('text.scale')).slice(0, 2);
    expect(labels.every((label) => Number(label.getAttribute('x')) > 64)).toBe(true);
    expect(labels[0].textContent).toMatch(/\d\.\d{3}\.\d{3},\d{2}/);
    expect(labels[1].textContent).toContain('-');
  });

  it('F05 uses elapsed calendar time and breaks the line at explicit gaps', async () => {
    const { fixture, data } = setup([1]);
    fixture.componentRef.setInput('dataset', {
      ...data,
      rows: [
        {
          area: data.rows[0].area,
          values: [
            { year: 2020, date: '2020-01-01', value: 1 },
            { year: 2020, date: '2020-01-11', value: 2 },
            { year: 2020, date: '2020-01-21', value: null, status: 'missing' },
            { year: 2020, date: '2020-02-10', value: 3 },
            { year: 2020, date: '2020-02-20', value: 99, status: 'suppressed' },
            { year: 2020, date: '2020-03-01', value: 4 },
          ],
        },
      ],
    });
    fixture.detectChanges();
    const svg = fixture.nativeElement.querySelector('svg');
    const points = [...svg.querySelectorAll('circle.point')] as SVGCircleElement[];
    const x = points.map((point) => Number(point.getAttribute('cx')));
    expect((x[2] - x[1]) / (x[1] - x[0])).toBeCloseTo(3);
    expect(svg.querySelector('path.series').getAttribute('d').match(/M/g)).toHaveLength(3);
    expect(svg.getAttribute('aria-label')).toContain('Messlücken');
    expect(fixture.nativeElement.querySelector('tbody').textContent).toContain('Wert unterdrückt');
    const raster = jest.spyOn(adapter, 'rasterSvg').mockResolvedValue(new Image());
    jest.spyOn(adapter, 'pngBlob').mockResolvedValue(new Blob());
    jest.spyOn(adapter, 'downloadPng').mockImplementation(() => undefined);
    const caption = jest.spyOn(adapter, 'captionedImage');
    fixture.nativeElement.querySelector('app-image-export button').click();
    await fixture.whenStable();
    expect(raster).toHaveBeenCalledWith(svg);
    expect(caption.mock.calls[0][1].legend[0].text).toContain('Messlücken');
  });

  it('F05 orders irregular years chronologically and retains missing boundary dates in the scale', () => {
    const { fixture, data } = setup([1]);
    fixture.componentRef.setInput('dataset', {
      ...data,
      rows: [
        {
          area: data.rows[0].area,
          values: [
            { year: 2025, value: 5 },
            { year: 2020, value: 1 },
            { year: 2021, value: 2 },
            { year: 2019, value: null },
            { year: 2026, value: null },
          ],
        },
      ],
    });
    fixture.detectChanges();
    const points = [
      ...fixture.nativeElement.querySelectorAll('circle.point'),
    ] as SVGCircleElement[];
    expect(points.map((point) => point.getAttribute('aria-label')?.slice(0, 4))).toEqual([
      '2020',
      '2021',
      '2025',
    ]);
    const x = points.map((point) => Number(point.getAttribute('cx')));
    expect((x[2] - x[1]) / (x[1] - x[0])).toBeCloseTo(4, 1);
    expect(x[0]).toBeGreaterThan(48);
    expect(x[2]).toBeLessThan(624);
    const dates = [...fixture.nativeElement.querySelectorAll('tbody tr')].map(
      (row: unknown) => (row as HTMLElement).textContent
    );
    expect(dates[0]).toContain('2019');
    expect(dates.at(-1)).toContain('2026');
  });

  it.each(['missing', 'suppressed', 'invalid'] as const)(
    'F05 leaves a visible line gap at %s measurements',
    (status) => {
      const { fixture, data } = setup([1, 2, 3]);
      fixture.componentRef.setInput('dataset', {
        ...data,
        rows: [
          {
            ...data.rows[0],
            values: [
              { year: 2020, value: 1 },
              { year: 2021, value: status === 'missing' ? null : 2, status },
              { year: 2022, value: 3 },
            ],
          },
        ],
      });
      fixture.detectChanges();
      const path = fixture.nativeElement.querySelector('path.series');
      expect(path.getAttribute('d').match(/M/g)).toHaveLength(2);
      expect(path.getAttribute('d')).not.toContain('L');
    }
  );
  function pointEvent(type: string, clientX = 100, pointerType = 'mouse', clientY = 100): Event {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY });
    Object.defineProperty(event, 'pointerType', { value: pointerType });
    return event;
  }

  function interactive() {
    const { fixture, data } = setup([12, 24, 36]);
    const svg = fixture.nativeElement.querySelector('svg') as SVGSVGElement;
    jest.spyOn(svg, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 640,
      height: 220,
    } as DOMRect);
    const tooltip = () => fixture.nativeElement.querySelector('[data-timeseries-tooltip]');
    return { fixture, data, svg, tooltip };
  }

  it('shows the nearest point across the plot with date, value and unit, then closes on leave and Escape', () => {
    const { fixture, svg, tooltip } = interactive();
    // The pointer is away from the tiny visible point, inside the same plot column.
    svg.dispatchEvent(pointEvent('pointermove', 66));
    fixture.detectChanges();
    expect(tooltip().textContent).toContain('2020');
    expect(tooltip().textContent).toContain('12');
    expect(tooltip().textContent).toContain('Personen');
    expect(fixture.nativeElement.querySelector('[data-active-point]')).not.toBeNull();
    svg.dispatchEvent(pointEvent('pointermove', 620));
    fixture.detectChanges();
    expect(tooltip().textContent).toContain('2022');
    expect(tooltip().textContent).toContain('36');
    svg.dispatchEvent(pointEvent('pointerleave'));
    fixture.detectChanges();
    expect(tooltip()).toBeNull();
    svg.dispatchEvent(pointEvent('pointermove', 330));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(tooltip()).toBeNull();
    svg.dispatchEvent(pointEvent('pointermove', 20));
    fixture.detectChanges();
    expect(tooltip()).toBeNull();
  });

  it('exposes the same content on keyboard focus and activation and closes on blur', () => {
    const { fixture, svg, tooltip } = interactive();
    const points = svg.querySelectorAll('circle.point');
    expect([...points].every((point) => point.getAttribute('tabindex') === '0')).toBe(true);
    expect(points[1].getAttribute('aria-label')).toContain('2021: 24,0 Personen');
    points[1].dispatchEvent(new FocusEvent('focus'));
    fixture.detectChanges();
    expect(tooltip().textContent).toContain('2021');
    expect(points[1].getAttribute('aria-describedby')).toBe(tooltip().id);
    points[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(tooltip()).toBeNull();
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    points[1].dispatchEvent(enter);
    fixture.detectChanges();
    expect(enter.defaultPrevented).toBe(true);
    expect(tooltip().textContent).toContain('24');
    points[1].dispatchEvent(new FocusEvent('blur'));
    fixture.detectChanges();
    expect(tooltip()).toBeNull();
  });

  it('keeps a tapped value after synthetic touch leave, allows scrolling and closes outside', () => {
    const { fixture, svg, tooltip } = interactive();
    const move = pointEvent('pointermove', 330, 'touch');
    svg.dispatchEvent(move);
    fixture.detectChanges();
    expect(move.defaultPrevented).toBe(false);
    expect(tooltip()).toBeNull();
    const tap = pointEvent('pointerup', 330, 'touch');
    svg.dispatchEvent(tap);
    svg.dispatchEvent(pointEvent('pointerleave', 330, 'touch'));
    fixture.detectChanges();
    expect(tap.defaultPrevented).toBe(false);
    expect(tooltip().textContent).toContain('2021');
    document.dispatchEvent(pointEvent('pointerdown'));
    fixture.detectChanges();
    expect(tooltip()).toBeNull();
    svg.dispatchEvent(pointEvent('pointerup', 330, 'touch'));
    svg.dispatchEvent(pointEvent('pointercancel', 330, 'touch'));
    fixture.detectChanges();
    expect(tooltip()).toBeNull();
  });

  it.each(['dataset', 'areaId'])('discards transient values when %s changes', (input) => {
    const { fixture, data, svg, tooltip } = interactive();
    svg.dispatchEvent(pointEvent('pointermove', 66));
    fixture.detectChanges();
    expect(tooltip()).not.toBeNull();
    fixture.componentRef.setInput(input, input === 'dataset' ? { ...data } : 'other');
    fixture.detectChanges();
    expect(tooltip()).toBeNull();
  });

  it('keeps transient tooltip and active marker outside the exported SVG', async () => {
    const raster = jest.spyOn(adapter, 'rasterSvg').mockResolvedValue(new Image());
    jest.spyOn(adapter, 'pngBlob').mockResolvedValue(new Blob());
    const download = jest.spyOn(adapter, 'downloadPng').mockImplementation(() => undefined);
    const { fixture, svg } = interactive();
    svg.dispatchEvent(pointEvent('pointermove', 66));
    fixture.detectChanges();
    expect(svg.getAttribute('viewBox')).toBe('0 0 640 220');
    expect(svg.querySelector('[data-timeseries-interaction]')).toBeNull();
    expect(svg.querySelector('circle')?.getAttribute('r')).toBe('3');
    fixture.nativeElement.querySelector('app-image-export button').click();
    await fixture.whenStable();
    expect(raster).toHaveBeenCalledWith(svg);
    expect(download).toHaveBeenCalled();
  });
  it('bündelt Tabelle und Export geschlossen unter dem sichtbaren Diagramm', () => {
    const { fixture } = setup([1, 2]);
    const host: HTMLElement = fixture.nativeElement;
    const tools = host.querySelector<HTMLDetailsElement>('details')!;
    expect(host.querySelectorAll('details')).toHaveLength(1);
    expect(tools.open).toBe(false);
    expect(tools.querySelector('summary')?.textContent).toBe('Daten und Export');
    expect(tools.querySelector('table')).not.toBeNull();
    expect(tools.querySelector('app-image-export')).not.toBeNull();
    expect(host.querySelector('.timeseries')?.lastElementChild).toBe(tools);
    expect(host.querySelector('svg')?.closest('details')).toBeNull();
  });
  function setupDates(firstYear: number, count: number) {
    const { fixture, data } = setup([1]);
    fixture.componentRef.setInput('dataset', {
      ...data,
      rows: [
        {
          area: data.rows[0].area,
          values: Array.from({ length: count }, (_, index) => ({
            year: firstYear + index,
            date: `${firstYear + index}-12-31`,
            value: index + 1,
          })),
        },
      ],
    });
    fixture.detectChanges();
    const labels = Array.from(
      fixture.nativeElement.querySelectorAll('svg text.scale') as NodeListOf<SVGTextElement>
    ).slice(2);
    return { fixture, labels };
  }

  it('anchors the first and last dates inside the unchanged drawing width', () => {
    const { fixture, labels } = setupDates(2002, 24);
    const first = labels[0]!;
    const last = labels.at(-1)!;
    expect(first.getAttribute('text-anchor')).toBe('start');
    expect(last.getAttribute('text-anchor')).toBe('end');
    expect(Number(first.getAttribute('x'))).toBeGreaterThanOrEqual(0);
    expect(Number(last.getAttribute('x'))).toBeLessThanOrEqual(640);
    expect(last.textContent?.trim()).toBe('2025');
    expect(fixture.nativeElement.querySelector('svg').getAttribute('viewBox')).toBe('0 0 640 220');
  });

  it.each([
    [2002, 24],
    [2004, 22],
  ])(
    'keeps the final date and separates ticks for %i with %i annual points',
    (firstYear, count) => {
      const { labels } = setupDates(firstYear, count);
      expect(labels[0]!.textContent?.trim()).toBe(`${firstYear}`);
      expect(labels.at(-1)!.textContent?.trim()).toBe('2025');
      // Ten-character dates at 16px need room for the end anchor and a gap.
      for (let index = 1; index < labels.length; index++) {
        const distance =
          Number(labels[index].getAttribute('x')) - Number(labels[index - 1].getAttribute('x'));
        expect(distance).toBeGreaterThanOrEqual(130);
      }
      expect(labels.map((label) => label.textContent?.trim())).not.toContain('2024');
    }
  );

  it('keeps only the final tick when valid dates cluster between missing boundaries, including export', async () => {
    const { fixture, data } = setup([1]);
    fixture.componentRef.setInput('dataset', {
      ...data,
      rows: [
        {
          area: data.rows[0].area,
          values: [
            { year: 2020, date: '2020-01-01', value: null, status: 'missing' },
            { year: 2020, date: '2020-06-01', value: 1 },
            { year: 2020, date: '2020-06-02', value: 2 },
            { year: 2020, date: '2020-12-31', value: null, status: 'missing' },
          ],
        },
      ],
    });
    fixture.detectChanges();
    const svg = fixture.nativeElement.querySelector('svg') as SVGSVGElement;
    const points = [...svg.querySelectorAll('circle.point')];
    const x = points.map((point) => Number(point.getAttribute('cx')));
    // Missing boundaries must still widen the calendar scale, leaving points one day apart.
    expect(x[0]).toBeCloseTo(64 + (152 / 365) * 560);
    expect(x[1] - x[0]).toBeCloseTo(560 / 365);
    expect(svg.querySelector('path.series')?.getAttribute('d')).toContain('L');
    const labels = [...svg.querySelectorAll('text.scale')].slice(2);
    expect(labels.map((label) => label.textContent?.trim())).toEqual(['02.06.2020']);
    expect(Number(labels[0].getAttribute('x'))).toBe(x[1]);
    expect(fixture.nativeElement.querySelector('tbody').textContent).toContain('31.12.2020');
    const raster = jest.spyOn(adapter, 'rasterSvg').mockResolvedValue(new Image());
    jest.spyOn(adapter, 'pngBlob').mockResolvedValue(new Blob());
    jest.spyOn(adapter, 'downloadPng').mockImplementation(() => undefined);
    fixture.nativeElement.querySelector('app-image-export button').click();
    await fixture.whenStable();
    expect(raster).toHaveBeenCalledWith(svg);
  });

  it('zeigt fehlende und unterdrückte Messungen mit Stichtag in der Wertetabelle', () => {
    const { fixture, data } = setup([1]);
    fixture.componentRef.setInput('dataset', {
      ...data,
      rows: [
        {
          area: data.rows[0].area,
          values: [
            { year: 2025, date: '2025-01-01', value: null, status: 'missing' },
            { year: 2025, date: '2025-07-01', value: null, status: 'suppressed' },
          ],
        },
      ],
    });
    fixture.detectChanges();
    const rows = [...fixture.nativeElement.querySelectorAll('tbody tr')].map(
      (r: unknown) => (r as HTMLElement).textContent
    );
    expect(rows).toEqual([
      expect.stringMatching(/01\.01\.2025.*Wert fehlt/),
      expect.stringMatching(/01\.07\.2025.*Wert unterdrückt/),
    ]);
  });
  it('exports an honest no-data image with source and selected area', async () => {
    const caption = jest.spyOn(adapter, 'captionedImage');
    jest.spyOn(adapter, 'pngBlob').mockResolvedValue(new Blob());
    jest.spyOn(adapter, 'downloadPng').mockImplementation(() => undefined);
    const { fixture } = setup([null]);
    fixture.nativeElement.querySelector('app-image-export button').click();
    await fixture.whenStable();
    expect(caption.mock.calls[0]![1]).toEqual(
      expect.objectContaining({
        source: 'Statistikstelle',
        context: expect.stringContaining('Nord, Stadtteile, Einheit: Personen'),
      })
    );
    expect(caption.mock.calls[0]![1].legend[0]!.text).toContain('keine Werte');
    expect(caption.mock.calls[0]![1].context).toContain('Zeitraum: 2020 bis 2020');
  });
  it('does not expose a numeric export for categorical indicators', () => {
    const { fixture } = setup([1], true);
    expect(fixture.nativeElement.querySelector('svg')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-image-export')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('kein Zahlenverlauf');
  });
  it('invalidates an in-flight image when area changes', async () => {
    let finish!: (image: HTMLImageElement) => void;
    jest.spyOn(adapter, 'rasterSvg').mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    jest.spyOn(adapter, 'pngBlob').mockResolvedValue(new Blob());
    const download = jest.spyOn(adapter, 'downloadPng').mockImplementation(() => undefined);
    const { fixture } = setup([1, 2]);
    fixture.nativeElement.querySelector('app-image-export button').click();
    fixture.componentRef.setInput('areaId', 'changed');
    fixture.detectChanges();
    finish(new Image());
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(download).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[role=alert]').textContent).toContain('geändert');
  });
});
