import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { IndicatorSearch } from './indicator-search.component';
import {
  toIndicator as mapIndicator,
  toTopic,
} from 'app/services/data-management/data-management.mapper';
import * as axe from 'axe-core';

const toIndicator = (raw: Parameters<typeof mapIndicator>[0]) =>
  mapIndicator({
    applicableDates: ['2025-01-01'],
    applicableSpatialUnits: [{ spatialUnitName: 'Stadtteile' }],
    ...raw,
  });

const indicators = [
  toIndicator({ indicatorId: '4', datasetName: 'Übertritte', unit: 'Personen' }),
  toIndicator({ indicatorId: '1', datasetName: 'Anteil Ältere', unit: '%', topicReference: 'age' }),
  toIndicator({
    indicatorId: '2',
    datasetName: 'Straßenlänge',
    unit: 'km',
    topicReference: 'street',
  }),
  toIndicator({
    indicatorId: '3',
    datasetName: 'Größe der Bevölkerung',
    unit: 'Personen',
    topicReference: 'age',
  }),
];
const topics = [
  toTopic({
    topicId: 'population',
    topicName: 'Bevölkerung',
    topicResource: 'indicator',
    subTopics: [{ topicId: 'age', topicName: 'Altersstruktur', topicResource: 'indicator' }],
  }),
];

describe('Indicator search', () => {
  let fixture: ComponentFixture<IndicatorSearch>;
  let input: HTMLInputElement;
  let selected: jest.Mock;
  const render = () => fixture.detectChanges();
  const search = (value: string) => {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    render();
  };
  const key = (value: string) => {
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true })
    );
    render();
  };
  const options = (): HTMLElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll('button[role="option"]'));

  beforeEach(() => {
    fixture = TestBed.createComponent(IndicatorSearch);
    fixture.componentRef.setInput('fieldId', 'test-indicator');
    fixture.componentRef.setInput('label', 'Indikator');
    fixture.componentRef.setInput('indicators', indicators);
    fixture.componentRef.setInput('topics', topics);
    selected = jest.fn((value: string) => fixture.componentRef.setInput('value', value));
    fixture.componentInstance.valueChange.subscribe(selected);
    render();
    input = fixture.nativeElement.querySelector('input');
  });

  it('shows a search hint and allows a matching custom placeholder', () => {
    expect(input.placeholder).toBe('Indikator suchen oder auswählen');
    fixture.componentRef.setInput('placeholder', 'Hauptindikator suchen');
    render();
    expect(input.placeholder).toBe('Hauptindikator suchen');
    expect(input.value).toBe('');
  });

  it('describes only the optional note and existing errors', () => {
    expect(fixture.nativeElement.textContent).not.toContain('Nach Name oder Thema suchen');
    expect(input.getAttribute('aria-describedby')).toBeNull();
    fixture.componentRef.setInput('note', 'Nur verfügbare Einzelindikatoren.');
    render();
    expect(input.getAttribute('aria-describedby')).toBe('test-indicator-hint');
    expect(fixture.nativeElement.querySelector('#test-indicator-hint')?.textContent).toBe(
      'Nur verfügbare Einzelindikatoren.'
    );
    // The containing selection panel renders the error targeted by this reusable search.
    const error = document.createElement('small');
    error.id = 'test-indicator-error';
    error.textContent = 'Auswahl prüfen.';
    fixture.nativeElement.appendChild(error);
    fixture.componentRef.setInput('error', 'Auswahl prüfen.');
    render();
    expect(input.getAttribute('aria-describedby')).toBe('test-indicator-hint test-indicator-error');
    fixture.componentRef.setInput('note', '');
    render();
    expect(input.getAttribute('aria-describedby')).toBe('test-indicator-error');
    expect(fixture.nativeElement.querySelector('#test-indicator-error')?.textContent).toContain(
      'Auswahl prüfen.'
    );
    expect(fixture.nativeElement.querySelector('#test-indicator-hint')).toBeNull();
  });

  it('opens the available catalog on focus and filters short input', () => {
    input.dispatchEvent(new Event('focus'));
    render();
    expect(options()).toHaveLength(indicators.length);
    expect(input.getAttribute('aria-expanded')).toBe('true');
    search('An');
    expect(options()).toHaveLength(1);
    expect(input.getAttribute('aria-expanded')).toBe('true');
    search('Ant');
    expect(options()).toHaveLength(1);
    expect(options()[0]!.textContent).toContain('Anteil Ältere (%)');
  });

  it.each([
    ['ÄLT', 'Anteil Ältere'],
    ['A\u0308lt', 'Anteil Ältere'],
    ['GRÖ', 'Größe der Bevölkerung'],
    ['ÜBER', 'Übertritte'],
    ['STRAẞE', 'Straßenlänge'],
  ])('finds names with literal umlauts regardless of case for %s', (query, name) => {
    fixture.componentRef.setInput('topics', []);
    search(query);
    expect(options()).toHaveLength(1);
    expect(options()[0]!.textContent).toContain(name);
  });

  it.each(['groesse', 'grosse', 'grösse', 'strasse'])(
    'does not find alternate spellings without topics in the name for %s',
    (query) => {
      fixture.componentRef.setInput('topics', []);
      search(query);
      expect(options()).toHaveLength(0);
    }
  );

  describe.each(['Name', 'Thema'])('Umlaut transliterations in %s', (field) => {
    const setSearchText = (value: string) => {
      fixture.componentRef.setInput('topics', [
        toTopic({
          topicId: 'test',
          topicName: field === 'Thema' ? value : '',
          topicResource: 'indicator',
        }),
      ]);
      fixture.componentRef.setInput('indicators', [
        toIndicator({
          indicatorId: '5',
          datasetName: field === 'Name' ? value : 'Testindikator',
          topicReference: 'test',
        }),
      ]);
    };

    it.each([
      ['Ältere', 'aelter'],
      ['Ältere', 'AELTER'],
      ['Aeltere', 'älter'],
      ['Größe', 'groeße'],
      ['Größe', 'GROEẞE'],
      ['Groeße', 'größe'],
      ['Übertritte', 'ueber'],
      ['Übertritte', 'UEBER'],
      ['Uebertritte', 'über'],
    ])('finds %s with %s', (value, query) => {
      setSearchText(value);
      search(query);
      expect(options()).toHaveLength(1);
    });

    it.each([
      ['Ältere', 'Alter'],
      ['Alter', 'älter'],
      ['Größe', 'große'],
      ['Große', 'größe'],
      ['Übertritte', 'uber'],
      ['Ubertritte', 'über'],
      ['Aeltere', 'alter'],
      ['Alter', 'aelter'],
      ['Groesse', 'grosse'],
      ['Grosse', 'groesse'],
      ['Uebertritte', 'uber'],
      ['Ubertritte', 'ueber'],
      ['Café', 'Cafe'],
      ['Cafe', 'Café'],
      ['Straße', 'Strasse'],
      ['Strasse', 'Straße'],
    ])('distinguishes %s from %s', (value, query) => {
      setSearchText(value);
      search(query);
      expect(options()).toHaveLength(0);
    });
  });

  it('finds age only in the actually assigned topic', () => {
    search('Alter');
    expect(options()).toHaveLength(2);
    expect(options()[0]!.textContent).toContain('Anteil Ältere');
    expect(options()[1]!.textContent).toContain('Größe der Bevölkerung');
    fixture.componentRef.setInput('topics', []);
    render();
    expect(options()).toHaveLength(0);
  });

  it('separates Alter and aelter in the local preview catalog and disables selected IDs', () => {
    fixture.componentRef.setInput('topics', []);
    fixture.componentRef.setInput('indicators', [
      toIndicator({ indicatorId: '65', datasetName: 'Anteil Bevölkerung 65 Jahre oder älter' }),
      toIndicator({ indicatorId: '80', datasetName: 'Anteil Bevölkerung 80 Jahre oder älter' }),
      toIndicator({
        indicatorId: 'benefits',
        datasetName:
          'Anteil Personen mit Bezug von Leistungen zur Existenzsicherung im Alter von 65 oder mehr Jahren',
      }),
    ]);
    search('Alter');
    expect(options()).toHaveLength(1);
    expect(options()[0]!.textContent).toContain('Leistungen zur Existenzsicherung im Alter');
    fixture.componentRef.setInput('excludedIds', ['benefits']);
    render();
    expect(options()).toHaveLength(0);
    search('aelter');
    expect(options()).toHaveLength(2);
    expect(options()[0]!.textContent).toContain('65 Jahre oder älter');
    expect(options()[1]!.textContent).toContain('80 Jahre oder älter');
    fixture.componentRef.setInput('excludedIds', ['65']);
    render();
    expect(options()).toHaveLength(1);
    expect(
      options()
        .map((option) => option.textContent)
        .join('')
    ).not.toContain('65 Jahre oder älter');
  });

  describe('Literal topic search', () => {
    beforeEach(() => {
      fixture.componentRef.setInput('topics', [
        toTopic({
          topicId: 'age',
          topicName: 'Ältere, Größe, Übertritte, Straße',
          topicResource: 'indicator',
        }),
      ]);
      fixture.componentRef.setInput('indicators', [
        toIndicator({ indicatorId: '5', datasetName: 'Testindikator', topicReference: 'age' }),
      ]);
    });

    it.each(['ÄLT', 'GRÖ', 'ÜBER', 'STRAẞE', 'A\u0308lt'])(
      'finds topics with literal umlauts for %s',
      (query) => {
        search(query);
        expect(options()).toHaveLength(1);
        expect(options()[0]!.textContent).toContain('Testindikator');
      }
    );

    it.each(['groesse', 'grosse', 'grösse', 'strasse'])(
      'finds no alternate spelling in the topic for %s',
      (query) => {
        search(query);
        expect(options()).toHaveLength(0);
      }
    );
  });

  it.each(['Straße', 'Strasse'])('distinguishes ß and ss in both directions for %s', (query) => {
    fixture.componentRef.setInput('indicators', [
      toIndicator({ indicatorId: '5', datasetName: 'Straße' }),
      toIndicator({ indicatorId: '6', datasetName: 'Strasse' }),
    ]);
    search(query);
    expect(options()).toHaveLength(1);
    expect(options()[0]!.textContent).toContain(query);
  });

  it('finds topics by their full path without matching unrelated topics', () => {
    search('altersstruktur');
    expect(options()).toHaveLength(2);
    expect(
      options()
        .map((option) => option.textContent)
        .join('')
    ).not.toContain('Straßenlänge');
    search('Bevölkerung');
    expect(options()).toHaveLength(2);
    expect(options()[0]?.textContent).toContain('Bevölkerung / Altersstruktur');
  });

  it('selects a unique result directly with Enter and nothing after Escape', () => {
    search('straße');
    key('Enter');
    expect(selected).toHaveBeenCalledWith('Straßenlänge');
    key('Escape');
    key('Enter');
    expect(selected).toHaveBeenCalledTimes(1);
  });

  it('selects with the arrow keys and Enter and keeps focus in the input', () => {
    input.focus();
    search('altersstruktur');
    key('ArrowUp');
    const last = options()[1]!;
    expect(input.getAttribute('aria-activedescendant')).toBe(last.id);
    key('ArrowDown');
    key('Enter');
    expect(selected).toHaveBeenCalledWith('Anteil Ältere');
    expect(input.value).toBe('Anteil Ältere');
    expect(input.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(input);
  });

  it('keeps the saved selection on Escape and blur', () => {
    fixture.componentRef.setInput('value', 'Anteil Ältere');
    render();
    search('straße');
    key('Escape');
    expect(input.value).toBe('Anteil Ältere');
    expect(input.getAttribute('aria-activedescendant')).toBeNull();
    search('unbekannt');
    input.dispatchEvent(new Event('blur'));
    render();
    expect(input.value).toBe('Anteil Ältere');
    expect(selected).not.toHaveBeenCalled();
  });

  it('allows a selection to be removed by clearing the input and visibly reports missing results', () => {
    fixture.componentRef.setInput('value', 'Anteil Ältere');
    search('');
    expect(selected).toHaveBeenCalledWith('');
    search('nicht vorhanden');
    const status = fixture.nativeElement.querySelector('[role="status"]');
    expect(status.textContent).toContain('Keine Indikatoren zu diesem Suchbegriff gefunden');
    const empty = fixture.nativeElement.querySelector('.suggestions .empty-option');
    expect(empty.textContent).toContain('Keine Indikatoren zu diesem Suchbegriff gefunden');
    expect(empty.getAttribute('aria-disabled')).toBe('true');
  });

  it('allows a mouse click without losing focus first', () => {
    search('straße');
    const option = options()[0]!;
    const down = new Event('pointerdown', { cancelable: true });
    option.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    option.click();
    render();
    expect(input.value).toBe('Straßenlänge');
  });

  it('selects highlighted and unique results with Enter in add mode without a plus button', () => {
    fixture.componentRef.setInput('addMode', true);
    const changed = jest.fn();
    fixture.componentInstance.selectionChange.subscribe(changed);
    input.dispatchEvent(new Event('focus'));
    render();
    expect(fixture.nativeElement.querySelector('.add-indicator')).toBeNull();
    key('Enter');
    expect(changed).not.toHaveBeenCalled();
    key('ArrowDown');
    key('Enter');
    render();
    expect(changed).toHaveBeenCalledWith(expect.objectContaining({ id: '4' }));
    expect(input.value).toBe('');
    search('Straße');
    key('Enter');
    render();
    expect(changed).toHaveBeenLastCalledWith(expect.objectContaining({ id: '2' }));
  });

  it.each(['Klick', 'Enter'])(
    'keeps the list closed after selection via %s until the next input',
    (method) => {
      fixture.componentRef.setInput('addMode', true);
      search('Straße');
      if (method === 'Klick') options()[0]!.click();
      else key('Enter');
      render();
      expect(selected).toHaveBeenCalledWith('');
      expect(input.value).toBe('');
      expect(document.activeElement).toBe(input);
      expect(options()).toHaveLength(0);
      expect(input.getAttribute('aria-expanded')).toBe('false');
      input.click();
      render();
      expect(options()).toHaveLength(indicators.length);
      key('Escape');
      key('ArrowDown');
      expect(options()).toHaveLength(indicators.length);
      key('Escape');
      search('Straße');
      expect(options()).toHaveLength(1);
    }
  );

  it('shows an empty topic area in the overlay and preserves the filter', () => {
    fixture.componentRef.setInput('topicIds', new Set(['age']));
    fixture.componentRef.setInput('excludedIds', ['1', '3']);
    input.click();
    render();
    const panel = fixture.nativeElement.querySelector('.search .suggestions');
    expect(panel.getAttribute('popover')).toBe('manual');
    expect(panel.textContent).toContain(
      'Keine weiteren Indikatoren in diesem Themenfeld verfügbar'
    );
    expect(options()).toHaveLength(0);
    expect(input.getAttribute('aria-expanded')).toBe('true');
    key('Escape');
    expect(fixture.nativeElement.querySelector('.suggestions')).toBeNull();
    input.click();
    render();
    input.dispatchEvent(new Event('blur'));
    render();
    expect(fixture.nativeElement.querySelector('.suggestions')).toBeNull();
    fixture.componentRef.setInput('excludedIds', []);
    input.click();
    render();
    expect(options()).toHaveLength(2);
  });

  it('distinguishes a missing topic assignment from an exhausted selection', () => {
    fixture.componentRef.setInput('topicIds', new Set(['missing']));
    input.dispatchEvent(new Event('focus'));
    render();
    expect(fixture.nativeElement.querySelector('.empty-option').textContent).toContain(
      'Für dieses Themenfeld sind im Katalog keine Indikatoren verfügbar'
    );
  });

  it('places the list at the top browser level and anchors it to the input', () => {
    const showPopover = jest.fn();
    Object.defineProperty(HTMLElement.prototype, 'showPopover', {
      configurable: true,
      value: showPopover,
    });
    const rect = jest
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        return this.tagName === 'INPUT'
          ? ({ left: 20, top: 100, bottom: 148, width: 400, height: 48 } as DOMRect)
          : ({ height: 60 } as DOMRect);
      });
    const viewport = jest
      .spyOn(document.documentElement, 'clientHeight', 'get')
      .mockReturnValue(800);
    try {
      input.click();
      render();
      const panel = fixture.nativeElement.querySelector('.suggestions') as HTMLElement;
      expect(showPopover).toHaveBeenCalled();
      expect(panel.style.left).toBe('20px');
      expect(panel.style.top).toBe('148px');
      expect(panel.style.width).toBe('400px');
      document.dispatchEvent(new Event('scroll'));
      expect(panel.style.top).toBe('148px');
    } finally {
      rect.mockRestore();
      viewport.mockRestore();
      delete (HTMLElement.prototype as Partial<HTMLElement>).showPopover;
    }
  });

  it('continues to return name matches when topics are missing', () => {
    fixture.componentRef.setInput('topics', []);
    search('Anteil');
    expect(options()).toHaveLength(1);
  });

  it('has a named and linked accessible suggestion list', async () => {
    search('altersstruktur');
    key('ArrowDown');
    const result = await axe.run(fixture.nativeElement, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(result.violations).toEqual([]);
  });
  it('also filters short NFC-normalized input', () => {
    search(' A\u0308l ');
    expect(options()).toHaveLength(1);
  });

  it('does not select randomly with multiple results and allows deliberate arrow-key selection', () => {
    input.dispatchEvent(new Event('focus'));
    render();
    key('Enter');
    expect(selected).not.toHaveBeenCalled();
    key('ArrowDown');
    key('Enter');
    expect(selected).toHaveBeenCalledWith('Übertritte');
  });

  it('removes duplicate IDs and disables selected IDs with identical names', () => {
    fixture.componentRef.setInput('indicators', [
      indicators[0],
      indicators[0],
      { ...indicators[0], id: 'other', unit: '%' },
    ]);
    search('Über');
    expect(options()).toHaveLength(2);
    expect(options()[0].textContent).toContain('4');
    expect(options()[1].textContent).toContain('other');
    fixture.componentRef.setInput('excludedIds', ['4']);
    render();
    expect(options()).toHaveLength(1);
    expect(options()[0].textContent).toContain('other');
  });

  it('passes on the ID of the selected result with the same name', () => {
    fixture.componentRef.setInput('indicators', [indicators[0], { ...indicators[0], id: 'other' }]);
    const changed = jest.fn();
    fixture.componentInstance.selectionChange.subscribe(changed);
    search('Über');
    key('ArrowUp');
    key('Enter');
    expect(changed).toHaveBeenCalledWith(expect.objectContaining({ id: 'other' }));
  });

  describe('at most five visible results', () => {
    const heights = [48, 80, 120, 60, 100, 300];
    let resized: ResizeObserverCallback;
    let observer: { observe: jest.Mock; disconnect: jest.Mock };
    const originalObserver = globalThis.ResizeObserver;

    beforeEach(() => {
      observer = { observe: jest.fn(), disconnect: jest.fn() };
      globalThis.ResizeObserver = jest.fn((callback) => {
        resized = callback;
        return observer;
      }) as unknown as typeof ResizeObserver;
      jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: HTMLElement
      ) {
        const index = Number(this.id.split('-option-')[1]);
        return { height: heights[index] ?? 0 } as DOMRect;
      });
    });

    afterEach(() => {
      jest.restoreAllMocks();
      globalThis.ResizeObserver = originalObserver;
      heights[1] = 80;
    });

    const show = (count: number) => {
      fixture.componentRef.setInput(
        'indicators',
        Array.from({ length: count }, (_, index) => ({
          ...indicators[0],
          id: String(index),
          name: 'Übertritte ' + index,
        }))
      );
      search('Über');
      return fixture.nativeElement.querySelector('[role="listbox"]') as HTMLElement;
    };

    it.each([0, 1, 5])('does not limit %s results with a fixed height', (count) => {
      const list = show(count);
      expect(options()).toHaveLength(count);
      expect(list.style.maxHeight).toBe('');
      expect(list.classList.contains('scrollable')).toBe(false);
    });

    it('limits six results to the actual total height of the first five', async () => {
      const list = show(6);
      expect(options()).toHaveLength(6);
      expect(list.classList.contains('scrollable')).toBe(true);
      const border = Number.parseFloat(getComputedStyle(list).borderTopWidth) || 0;
      expect(Number.parseFloat(list.style.maxHeight)).toBe(408 + 2 * border);
      heights[1] = 160;
      resized([], observer as unknown as ResizeObserver);
      await new Promise(requestAnimationFrame);
      expect(Number.parseFloat(list.style.maxHeight)).toBe(488 + 2 * border);
      expect(observer.observe).toHaveBeenCalledTimes(6);
      show(5);
      expect(list.style.maxHeight).toBe('');
      expect(observer.disconnect).toHaveBeenCalledTimes(1);
    });

    it('stops observing size on close and destruction', () => {
      show(6);
      key('Escape');
      expect(observer.disconnect).toHaveBeenCalledTimes(1);
      show(6);
      fixture.destroy();
      expect(observer.disconnect).toHaveBeenCalledTimes(2);
    });
  });

  it('filters a large list completely and reaches the last result with the keyboard', () => {
    fixture.componentRef.setInput(
      'indicators',
      Array.from({ length: 10000 }, (_, index) => ({
        ...indicators[0],
        id: String(index),
        name: 'Übertritte ' + index,
      }))
    );
    search('UEBER');
    expect(options()).toHaveLength(10000);
    key('ArrowUp');
    expect(input.getAttribute('aria-activedescendant')).toBe(options()[9999].id);
    key('Enter');
    expect(selected).toHaveBeenCalledWith('Übertritte 9999');
  });
  it('marks unavailable options and rejects mouse and keyboard selection without hiding metadata', () => {
    fixture.componentRef.setInput('indicators', [
      toIndicator({ indicatorId: 'empty', datasetName: 'Ohne Daten', applicableDates: [] }),
    ]);
    search('Ohne');
    expect(options()[0]!.getAttribute('aria-disabled')).toBe('true');
    expect(options()[0]!.textContent).toContain('Keine verfügbaren Datenstände');
    options()[0]!.click();
    key('ArrowDown');
    key('Enter');
    expect(selected).not.toHaveBeenCalled();
  });

  it('restricts topic identity even when another indicator shares topic words', () => {
    fixture.componentRef.setInput('topicIds', new Set(['age']));
    search('');
    expect(options()).toHaveLength(2);
    expect(
      options()
        .map((option) => option.textContent)
        .join(' ')
    ).not.toContain('Straßenlänge');
    fixture.componentRef.setInput('topicIds', null);
    render();
    expect(options()).toHaveLength(4);
  });
});
