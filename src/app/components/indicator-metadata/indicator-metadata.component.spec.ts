import { TestBed } from '@angular/core/testing';
import { IndicatorMetadataView } from './indicator-metadata.component';
import { toIndicator } from 'app/services/data-management/data-management.mapper';

describe('Metadaten je Indikator', () => {
  it('interpoliert auch ersetzte Legendenbegriffe ausschließlich als Text', () => {
    const method =
      '$$ \\frac{A}{B} \\times 100 $$<br/>Legende zur Formel<br/>' +
      '$A$: &lt;img src=x onerror=alert(1)&gt;<br/>$B$: Bevölkerung';
    const indicator = toIndicator({ indicatorId: 'encoded-term', processDescription: method });
    const fixture = TestBed.createComponent(IndicatorMetadataView);
    fixture.componentRef.setInput('indicators', [indicator]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('dd').textContent).toBe(
      '(A / B) × 100\n\nLegende zur Formel\nA = <img src=x onerror=alert(1)>\nB = Bevölkerung'
    );
    expect(fixture.nativeElement.querySelectorAll('img,[onerror]')).toHaveLength(0);
    expect(indicator.metadata?.method).toBe(method);
  });

  it.each(['65 Jahre oder älter', '0 bis unter 18 Jahre', '80 Jahre oder älter'])(
    'zeigt den realen Bevölkerungsquotienten für %s mit kurzen Platzhaltern und Legende',
    (age) => {
      const method =
        '<b>Berechnung gem&auml;&szlig; Formel<br/>$$ \\frac{ A}{ I_{ref}} \\times 100 $$<br/><br/>' +
        `<b>Legende zur Formel</b><br/>$A$: Bevölkerung ${age} [Zahl der Personen]<br/>` +
        '$ I_{ref} $: Bevölkerung [Zahl der Personen]<br/>';
      const indicator = toIndicator({ indicatorId: 'quotient', processDescription: method });
      const fixture = TestBed.createComponent(IndicatorMetadataView);
      fixture.componentRef.setInput('indicators', [indicator]);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('dd').textContent).toBe(
        `Berechnung gemäß Formel\n(A / B) × 100\n\nLegende zur Formel\nA = Bevölkerung ${age} [Zahl der Personen]\nB = Bevölkerung [Zahl der Personen]`
      );
      expect(indicator.metadata?.method).toBe(method);
      expect(indicator.method).toBe(method);
    }
  );

  it('zeigt die gelieferte Berechnung mit Umlauten und Zeilen ohne HTML-Artefakte', () => {
    const method =
      '<b>Berechnung gem&auml;&szlig; Formel<br/>$ A + B $<br/><br/><b>Legende zur Formel</b><br/>$A$: Altenquotient<br/>$B$: Jugendquotient';
    const indicator = toIndicator({ indicatorId: 'formula', processDescription: method });
    const fixture = TestBed.createComponent(IndicatorMetadataView);
    fixture.componentRef.setInput('indicators', [indicator]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('dd').textContent).toBe(
      'Berechnung gemäß Formel\nA + B\n\nLegende zur Formel\nA = Altenquotient\nB = Jugendquotient'
    );
    expect(indicator.metadata?.method).toBe(method);
    expect(indicator.method).toBe(method);
  });

  const first = toIndicator({
    indicatorId: 'lead',
    indicatorName: 'Gleicher Name',
    processDescription: 'Rechenweg',
    referenceDateNote: 'Hinweis',
    metadata: {
      description: 'Beschreibung',
      databasis: 'Register',
      datasource: 'Amt',
      lastUpdate: '2025-01-01',
    },
  });
  const second = toIndicator({
    indicatorId: 'companion"[]',
    indicatorName: 'Gleicher Name',
    metadata: {
      description: '<img src=x onerror=alert(1)>\nhttps://example.org',
      datasource: 'javascript:alert(1)',
    },
  });

  function setup() {
    const fixture = TestBed.createComponent(IndicatorMetadataView);
    fixture.componentRef.setInput('indicators', [
      first,
      second,
      toIndicator({ indicatorId: 'empty' }),
    ]);
    fixture.detectChanges();
    return fixture;
  }

  it('zeigt sechs gelieferte Felder und blendet leere Feldbezeichnungen aus', () => {
    const fixture = setup();
    const sections = fixture.nativeElement.querySelectorAll('details');
    expect(
      [...sections[0].querySelectorAll('dt')].map((e) => (e as HTMLElement).textContent)
    ).toEqual([
      'Beschreibung',
      'Berechnung',
      'Datengrundlage',
      'Quelle',
      'Aktualisierung',
      'Hinweise',
    ]);
    expect(sections[1].querySelectorAll('dt')).toHaveLength(2);
    expect(sections[2].querySelectorAll('dt')).toHaveLength(0);
    expect(sections[2].textContent).toContain('keine Metadaten geliefert');
  });

  it('entfernt HTML und erhält URLs als Text ohne aktive Elemente und Links', () => {
    const fixture = setup();
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelectorAll('img,script,a')).toHaveLength(0);
    expect(host.textContent).not.toContain('<img');
    expect(host.textContent).toContain('javascript:alert(1)');
    expect(host.textContent).toContain('https://example.org');
  });

  it('interpoliert auch decodiertes Markup nur einmal als Text', () => {
    const fixture = TestBed.createComponent(IndicatorMetadataView);
    fixture.componentRef.setInput('indicators', [
      {
        ...first,
        metadata: {
          description:
            '<script>alert(1)</script><style>body{display:none}</style>' +
            '<iframe src="https://example.org/frame"></iframe><svg onload="alert(1)"></svg>' +
            '<img src="https://example.org/image" onerror="alert(1)">' +
            '<b onclick="alert(1)">Lesbar</b> &lt;img src=x onerror=alert(1)&gt;' +
            '<a href="https://example.org"> Quelle</a>',
        },
      },
    ]);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    expect(
      host.querySelectorAll('script,style,iframe,svg,img,a,b,[onclick],[onerror]')
    ).toHaveLength(0);
    expect(host.querySelector('dd')!.textContent).toBe(
      'Lesbar <img src=x onerror=alert(1)> Quelle'
    );
  });

  it('öffnet trotz gleicher Namen gezielt die Kennung und setzt den Fokus auf summary', () => {
    const fixture = setup();
    document.body.append(fixture.nativeElement);
    const sections = fixture.nativeElement.querySelectorAll(
      'details'
    ) as NodeListOf<HTMLDetailsElement>;
    sections[1].scrollIntoView = jest.fn();
    fixture.componentInstance.focusIndicator(second.id);
    expect(sections[0].open).toBe(false);
    expect(sections[1].open).toBe(true);
    expect(document.activeElement).toBe(sections[1].querySelector('summary'));
    expect(sections[1].scrollIntoView).toHaveBeenCalled();
    fixture.destroy();
  });

  it('hält ältere lokale Indikatordaten mit method und source lesbar', () => {
    const fixture = TestBed.createComponent(IndicatorMetadataView);
    fixture.componentRef.setInput('indicators', [
      { ...first, metadata: undefined, method: 'Alt', source: 'Archiv' },
    ]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Alt');
    expect(fixture.nativeElement.textContent).toContain('Archiv');
  });
});
