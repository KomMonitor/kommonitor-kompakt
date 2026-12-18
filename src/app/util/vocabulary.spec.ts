import { cohortsFrom, focusTopicsFrom, lifeSituationsFrom } from 'app/util/vocabulary';
import type { Topic } from 'app/models/domain.models';

/**
 * Vocabulary comes from installation data. The fixtures reproduce topic trees and names
 * from Essen's public instance and a small demo instance.
 */
function thema(name: string, children: Topic[] = [], resource = 'indicator'): Topic {
  return { id: name, name, resource, children };
}

describe('Age cohorts from the topic tree', () => {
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

  it('takes the three bands offered by Essen', () => {
    expect(cohortsFrom(essen)).toEqual([
      'Bevölkerung 0 bis unter 18 Jahren',
      'Bevölkerung 18 bis unter 65 Jahren',
      'Bevölkerung 65 oder älter',
    ]);
  });

  // Essen's dependency ratio folder holds metrics rather than age cohorts.
  it('omits the folder without an age designation', () => {
    expect(cohortsFrom(essen)).not.toContain('Abhängigkeitsindex & Altersquotienten');
  });

  // A demo instance may have a single topic, "Demografie".
  it('stays empty when the installation has no topics', () => {
    expect(cohortsFrom([thema('Demografie')])).toEqual([]);
    expect(cohortsFrom([])).toEqual([]);
  });
});

describe('Life situations from georesource names', () => {
  // Exact names of all seven georesources in the demo instance.
  const sample = [
    'Aufwachsen - Beratungsstellen und Bildungsangebote',
    'Aufwachsen - Familienzentren',
    'Herausfordernde Lebenslagen - Beratungsstellen und Bildungsangebote',
    'Hospize',
    'Vollstationäre Pflegeeinrichtungen',
    'Älter werden - Beratungsstellen und Bildungsangebote',
    'Älter werden - Zentren 60plus',
  ];

  it('finds the three life situations in the sample georesources', () => {
    expect(lifeSituationsFrom(sample)).toEqual([
      'Älter werden',
      'Aufwachsen',
      'Herausfordernde Lebenslagen',
    ]);
  });

  // "Hospize" names a facility type. It has no separator and contributes no life situation.
  it('skips names without a separator', () => {
    expect(lifeSituationsFrom(sample)).not.toContain('Hospize');
  });

  it('works without georesources', () => {
    expect(lifeSituationsFrom([])).toEqual([]);
  });
});

describe('Topic fields from focus topics', () => {
  it('takes the children of the focus-topic branch', () => {
    const t = [
      thema('Fokusthemen', [thema('Teilhabechancen von Kindern und Jugendlichen')]),
      thema('Bildung'),
    ];
    expect(focusTopicsFrom(t)).toEqual(['Teilhabechancen von Kindern und Jugendlichen']);
  });

  it('stays empty when the branch is missing', () => {
    expect(focusTopicsFrom([thema('Demografie')])).toEqual([]);
  });
});
