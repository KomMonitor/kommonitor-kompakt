import { cohortsFrom, focusTopicsFrom, lifeSituationsFrom } from 'app/util/vocabulary';
import type { Topic } from 'app/models/domain.models';

/**
 * Vocabulary comes from installation data. The fixtures reproduce topic trees and names
 * from Essen's public instance and the reference instance as of 8 October 2026.
 */
function thema(name: string, children: Topic[] = [], resource = 'indicator'): Topic {
  return { id: name, name, resource, children };
}

describe('Alterskohorten aus dem Themenbaum', () => {
  const essen = [
    thema('Bevölkerung', [
      thema('Altersstruktur', [
        thema('Bevölkerung 0 bis unter 18 Jahren'),
        thema('Bevölkerung 18 bis unter 65 Jahren'),
        thema('Bevölkerung 65 oder älter'),
        thema('Abhängigkeitsindex & Altersquotienten'),
      ]),
      thema('Geschlecht', [thema('Männliche Bevölkerung')]),
    ]),
  ];

  it('nimmt die drei Bänder, die Essen führt', () => {
    expect(cohortsFrom(essen)).toEqual([
      'Bevölkerung 0 bis unter 18 Jahren',
      'Bevölkerung 18 bis unter 65 Jahren',
      'Bevölkerung 65 oder älter',
    ]);
  });

  // Essen's dependency ratio folder holds metrics rather than age cohorts.
  it('lässt den Ordner ohne Altersangabe weg', () => {
    expect(cohortsFrom(essen)).not.toContain('Abhängigkeitsindex & Altersquotienten');
  });

  // The reference instance has a single topic, "Demografie".
  it('bleibt leer, wo die Installation keine Themen pflegt', () => {
    expect(cohortsFrom([thema('Demografie')])).toEqual([]);
    expect(cohortsFrom([])).toEqual([]);
  });
});

describe('Lebenslagen aus den Namen der Georessourcen', () => {
  // Exact names of all seven georesources in the reference instance.
  const referenz = [
    'Aufwachsen - Beratungsstellen und Bildungsangebote',
    'Aufwachsen - Familienzentren',
    'Herausfordernde Lebenslagen - Beratungsstellen und Bildungsangebote',
    'Hospize',
    'Vollstationäre Pflegeeinrichtungen',
    'Älter werden - Beratungsstellen und Bildungsangebote',
    'Älter werden - Zentren 60plus',
  ];

  it('findet die drei Lebenslagen der Referenzumgebung', () => {
    expect(lifeSituationsFrom(referenz)).toEqual([
      'Älter werden',
      'Aufwachsen',
      'Herausfordernde Lebenslagen',
    ]);
  });

  // "Hospize" names a facility type. It has no separator and contributes no life situation.
  it('übergeht Namen ohne Trenner', () => {
    expect(lifeSituationsFrom(referenz)).not.toContain('Hospize');
  });

  it('kommt ohne Georessourcen aus', () => {
    expect(lifeSituationsFrom([])).toEqual([]);
  });
});

describe('Themenfelder aus den Fokusthemen', () => {
  it('nimmt die Kinder des Fokusthemen-Astes', () => {
    const t = [
      thema('Fokusthemen', [thema('Teilhabechancen von Kindern und Jugendlichen')]),
      thema('Bildung'),
    ];
    expect(focusTopicsFrom(t)).toEqual(['Teilhabechancen von Kindern und Jugendlichen']);
  });

  it('bleibt leer, wo der Ast fehlt', () => {
    expect(focusTopicsFrom([thema('Demografie')])).toEqual([]);
  });
});
