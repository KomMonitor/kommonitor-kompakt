import type { TopicView } from 'app/models/topic-view.models';

/**
 * Topic view fixtures for tests.
 *
 * Public views come from the central store. Text placeholders in braces are filled from real data
 * by util/facts.ts so the editorial interpretation always uses current figures.
 *
 * These examples use Essen's public instance. The indicator and spatial unit names must match
 * the demo data in the reference environment.
 */
export const VIEWS: TopicView[] = [
  {
    id: 'teilhabechancen',
    // Editors assign these terms. Life situations use Essen's georesource names, and age bands
    // use the labels from the same instance's indicators.
    ageCohorts: ['0 bis unter 18 Jahre'],
    lifeSituations: ['Aufwachsen'],
    topicField: 'Kinder & Familie',
    question: 'Wo starten Kinder mit schlechteren Chancen ins Schulleben?',
    teaser:
      'Die Kette von der Armut über den Kita-Besuch und die Vorsorge bis zum ' +
      'Übergang auf das Gymnasium. Fünf Indikatoren eines Fokusthemas der ' +
      'Stadt Essen, für Stadtteile und Stadtbezirke, nicht für Stadtviertel.',
    leadIndicator: 'Anteil Übergänger/-innen von Grundschulen zu Gymnasien',
    spatialLevel: 'Stadtteile Essen',
    companionIndicators: [
      'Anteil Personen mit Bezug von Leistungen zur Existenzsicherung unter 7 Jahren',
      'Anteil Schulanfänger/-innen ohne Kita-Besuch',
      'Anteil Schulanfänger/-innen mit Teilnahme an U8 und U9',
      'Anteil Schulanfänger/-innen mit Gewichtsproblemen',
    ],
    georesources: [
      'Aufwachsen - Familienzentren',
      'Aufwachsen - Beratungsstellen und Bildungsangebote',
    ],
    thresholds: { lowerBound: 25, upperBound: 50, favourable: 'high' },
    keyStatement:
      'Ob ein Kind in Essen auf ein Gymnasium wechselt, hängt stark vom ' +
      'Wohnort ab: zwischen {hoechster} und {niedrigster} liegen ' +
      '{spannweite} Prozentpunkte.',
    interpretation:
      'Der Übergang auf das Gymnasium ist das Ergebnis einer langen Kette. ' +
      'Die vier Zahlen daneben zeigen Stationen davor: Wie viele Kinder ' +
      'wachsen in Armut auf, wie viele kommen ohne Kita in die Schule, wie ' +
      'viele waren bei den Vorsorgeuntersuchungen, wie viele haben ' +
      'Gewichtsprobleme. Wo der Übergang niedrig ist und zugleich mehrere ' +
      'dieser Zahlen auffällig sind, lohnt der genaue Blick.',
    caveat:
      'Die Zahlen stammen aus verschiedenen Jahren: Der Schulübergang reicht ' +
      'bis 2025 zurück, die Angaben zu den Schulanfängerinnen und ' +
      'Schulanfängern liegen nur für ein Jahr vor. Jede Kachel nennt ihren ' +
      'eigenen Stand. Ein Zusammenhang zwischen den Zahlen wird hier gezeigt, ' +
      'aber nicht berechnet. Anders als die übrigen Ansichten lässt sich diese ' +
      'nicht auf Stadtviertel umschalten: Die Angaben aus der ' +
      'Schuleingangsuntersuchung führt die Stadt Essen nur bis zur ' +
      'Stadtteilebene, vermutlich wegen der kleinen Fallzahlen. Aus demselben ' +
      'Grund fehlen beim Kita-Besuch einzelne Stadtteile.',
    media: {
      caption:
        'Platz für eine Abbildung, etwa das Schaubild der Teilhabekette aus dem Fokusthema der Stadt Essen.',
      altText: 'Platzhalter für ein Schaubild zu den Teilhabechancen von Kindern.',
    },
    owner: 'Sozialplanung, Beispielstelle',
    ownerMail: 'sozialplanung@beispiel.de',
    lastReviewed: '05.10.2026',
  },
  {
    id: 'kinderarmut',
    // Editors assign these terms. Life situations use Essen's georesource names, and age bands
    // use the labels from the same instance's indicators.
    ageCohorts: ['0 bis unter 18 Jahre'],
    lifeSituations: ['Aufwachsen', 'Herausfordernde Lebenslagen'],
    topicField: 'Kinder & Familie',
    question: 'Wo wachsen Kinder mit erhöhtem Armutsrisiko auf?',
    teaser:
      'Anteil der unter 18-Jährigen in Haushalten mit existenzsichernden ' +
      'Leistungen, dazu die Familienzentren und Beratungsstellen vor Ort. ' +
      'Umschaltbar von 9 Stadtbezirken bis zu 129 Stadtvierteln.',
    leadIndicator: 'Anteil Personen mit Bezug von Leistungen zur Existenzsicherung unter 18 Jahren',
    spatialLevel: 'Stadtteile Essen',
    companionIndicators: [
      'Anteil Bevölkerung 0 bis unter 18 Jahre',
      'Anteil Arbeitslose Personen (SGB II+III)',
    ],
    georesources: [
      'Aufwachsen - Familienzentren',
      'Aufwachsen - Beratungsstellen und Bildungsangebote',
    ],
    // Poverty is a disadvantage, so this indicator carries an assessment.
    thresholds: { lowerBound: 12, upperBound: 35, favourable: 'low' },
    keyStatement:
      'In {deutlichDarueber} von {gebiete} Gebieten der Ebene {raumebene} ' +
      'wachsen deutlich mehr Kinder in Haushalten mit existenzsichernden ' +
      'Leistungen auf als im städtischen Mittel.',
    interpretation:
      'Der Indikator beschreibt Einkommensarmut, nicht die Lebenslage eines ' +
      'einzelnen Kindes. Aussagekräftig ist das Nebeneinander: Wo viele ' +
      'Kinder leben und zugleich viele auf Leistungen angewiesen sind, ' +
      'treffen zwei Bedarfe zusammen. Die Punkte auf der Karte zeigen, wo ' +
      'Familienzentren und Beratungsstellen bereits vor Ort sind.',
    caveat:
      'Die Spannweite zwischen den Stadtteilen ist größer als bei jedem ' +
      'anderen Indikator dieser Anwendung. Einzelne Jahre sollten nicht ' +
      'isoliert bewertet werden; die Zeitreihe reicht bis 2008 zurück. Die ' +
      'Arbeitslosigkeit führt die Stadt Essen nicht für Stadtviertel; auf ' +
      'dieser Ebene fehlt die Kennzahl daneben.',
    media: {
      caption:
        'Platz für eine Abbildung der Fachseite, etwa ein Schaubild zu den Handlungsprogrammen gegen Kinderarmut.',
      altText: 'Platzhalter für eine Abbildung, die die Sozialplanung zur Ansicht ergänzt.',
    },
    owner: 'Sozialplanung, Beispielstelle',
    ownerMail: 'sozialplanung@beispiel.de',
    lastReviewed: '05.10.2026',
  },
  {
    id: 'altersstruktur',
    // Editors assign these terms. Life situations use Essen's georesource names, and age bands
    // use the labels from the same instance's indicators.
    ageCohorts: ['65 Jahre oder älter', '80 Jahre oder älter'],
    lifeSituations: ['Älter werden'],
    topicField: 'Alter & Pflege',
    question: 'Wie alt ist die Bevölkerung in Essen?',
    teaser:
      'Vier Altersgruppen im Vergleich, über 24 Jahre hinweg. Umschaltbar ' +
      'von 9 Stadtbezirken bis zu 129 Stadtvierteln.',
    leadIndicator: 'Anteil Bevölkerung 65 Jahre oder älter',
    spatialLevel: 'Stadtteile Essen',
    companionIndicators: [
      'Anteil Bevölkerung 0 bis unter 18 Jahre',
      'Anteil Bevölkerung 80 Jahre oder älter',
    ],
    georesources: ['Vollstationäre Pflegeeinrichtungen', 'Älter werden - Zentren 60plus'],
    // The age structure describes the situation without assigning a value judgment.
    thresholds: {
      lowerBound: 18,
      upperBound: 28,
      favourable: 'none',
      wording: {
        low: 'junger Stadtteil',
        middle: 'wie der Durchschnitt',
        high: 'alter Stadtteil',
      },
    },
    keyStatement:
      'Wie alt ein Stadtteil ist, geht in Essen weit auseinander: zwischen ' +
      '{hoechster} und {niedrigster} liegen {spannweite} Prozentpunkte beim ' +
      'Anteil der Menschen ab 65 Jahren.',
    interpretation:
      'Die Altersstruktur sagt mehr aus als ein einzelner Anteil. Ein Stadtteil ' +
      'mit vielen Älteren und zugleich vielen Kindern steht anders da als einer, ' +
      'in dem beide Gruppen klein sind. Für die Planung sind die Stadtteile mit ' +
      'stark steigendem Anteil aufschlussreicher als die mit dauerhaft hohem ' +
      'Niveau — dort verändert sich der Bedarf gerade.',
    caveat:
      'Der Indikator beschreibt die Altersstruktur, nicht den Versorgungsbedarf. ' +
      'Anteile sagen nichts über absolute Zahlen: Ein kleiner Stadtteil mit hohem ' +
      'Anteil kann weniger ältere Menschen haben als ein großer mit niedrigem. ' +
      'Die Begleitzahlen daneben helfen beim Einordnen.',
    media: {
      caption:
        'Beispielbild, fiktiv. Erklärende Medien lassen sich in jede Themenansicht ' +
        'einbetten, mit Bildunterschrift und Textalternative.',
      altText: 'Platzhalter für ein Bild, das die Fachseite zur Ansicht ergänzen kann.',
    },
    owner: 'Sozialplanung, Beispielstelle',
    ownerMail: 'sozialplanung@beispiel.de',
    lastReviewed: '01.10.2026',
  },
  {
    id: 'junge-menschen',
    // Editors assign these terms. Life situations use Essen's georesource names, and age bands
    // use the labels from the same instance's indicators.
    ageCohorts: ['0 bis unter 18 Jahre'],
    lifeSituations: ['Aufwachsen'],
    topicField: 'Kinder & Familie',
    question: 'Wo leben besonders viele Kinder und Jugendliche?',
    teaser:
      'Anteil der unter 18-Jährigen, mit Einwohnerzahl daneben. Umschaltbar ' +
      'von 9 Stadtbezirken bis zu 129 Stadtvierteln.',
    leadIndicator: 'Anteil Bevölkerung 0 bis unter 18 Jahre',
    spatialLevel: 'Stadtteile Essen',
    companionIndicators: ['Bevölkerung am Ort der Hauptwohnung'],
    thresholds: {
      lowerBound: 14,
      upperBound: 20,
      favourable: 'none',
      wording: {
        low: 'wenige Kinder',
        middle: 'wie der Durchschnitt',
        high: 'viele Kinder',
      },
    },
    keyStatement:
      'Kinder und Jugendliche leben in Essen sehr unterschiedlich verteilt: ' +
      'von {niedrigster} mit {niedrigsterWert} {einheit} bis {hoechster} mit ' +
      '{hoechsterWert} {einheit}.',
    interpretation:
      'Stadtteile mit vielen jungen Menschen brauchen andere Angebote als solche ' +
      'mit alternder Bevölkerung — Betreuung, Schulwege, Freizeit. Die Einwohner' +
      'zahl daneben zeigt, wie viele Menschen hinter dem Anteil stehen.',
    caveat:
      'Der Anteil sagt nichts über die absolute Zahl der Kinder. Ein kleiner ' +
      'Stadtteil mit hohem Anteil kann weniger Kinder haben als ein großer mit ' +
      'niedrigem Anteil.',
    media: {
      caption: 'Platz für eine Abbildung, etwa eine Karte der Spiel- und Freizeitflächen.',
      altText: 'Platzhalter für eine Abbildung zu Angeboten für junge Menschen.',
    },
    owner: 'Sozialplanung, Beispielstelle',
    ownerMail: 'sozialplanung@beispiel.de',
    lastReviewed: '01.10.2026',
  },
  {
    // This view tests how real data is displayed when an indicator classifies areas into levels.
    // It also explains how the index is constructed and what it can describe.
    id: 'sozioekonomische-lage',
    // Editors assign these terms. Life situations use Essen's georesource names, and age bands
    // use the labels from the same instance's indicators.
    ageCohorts: ['0 bis unter 18 Jahre', '18 bis unter 65 Jahre', '65 Jahre oder älter'],
    lifeSituations: ['Herausfordernde Lebenslagen'],
    topicField: 'Soziale Lage',
    question: 'Wo in Essen leben besonders viele Menschen von Sozialleistungen?',
    teaser:
      'Der Statusindex der Stadt Essen fasst den Leistungsbezug dreier ' +
      'Altersgruppen zu vier Stufen zusammen. Er zeigt die Rangfolge der ' +
      'Stadtviertel untereinander, nicht den Zustand der Stadt.',
    leadIndicator: 'Index zur sozioökonomischen Lage - Statusindex',
    spatialLevel: 'Stadtviertel Essen',
    companionIndicators: [
      'Anteil Personen mit Bezug von Leistungen zur Existenzsicherung',
      'Anteil Personen mit Bezug von Leistungen zur Existenzsicherung unter 18 Jahren',
    ],
    keyStatement:
      'Von {gebiete} Gebieten der Ebene {raumebene} liegen ' +
      '{letzteStufeAnzahl} in der ungünstigsten Stufe „{letzteStufe}“ und ' +
      '{ersteStufeAnzahl} in der günstigsten „{ersteStufe}“.',
    interpretation:
      // The view displays the calculation text supplied with Essen's data so it stays current.
      'Der Index beantwortet eine einzige Frage: In welchen Stadtvierteln leben ' +
      'besonders viele Menschen von existenzsichernden Leistungen? Gerechnet wird ' +
      'er von der Stadt Essen selbst, aus dem Leistungsbezug dreier Altersgruppen. ' +
      'Die genaue Vorschrift liefert die Stadt mit den Daten mit; wo sie vorliegt, ' +
      'steht sie in dieser Ansicht im Wortlaut der Quelle. Die beiden Kennzahlen ' +
      'daneben zeigen den Leistungsbezug unmittelbar, einmal insgesamt und einmal ' +
      'für Kinder. Sie machen nachvollziehbar, woher eine Einstufung kommt: Wo ' +
      'beide hoch liegen, steht das Viertel in einer der unteren Stufen.',
    caveat:
      'Dreierlei ist wichtig. Erstens steckt nur ein einziges Thema im Index, ' +
      'nämlich der Bezug existenzsichernder Leistungen. Bildung, Gesundheit, ' +
      'Wohnlage und Arbeitslosigkeit fließen nicht ein. Zweitens sind die vier ' +
      'Stufen ein Vergleich innerhalb Essens, kein fester Maßstab: Es liegen ' +
      'immer etwa gleich viele Viertel im hohen Status, auch wenn sich die Lage ' +
      'der ganzen Stadt ändert. Aus einer Zeitreihe dieses Index lässt sich ' +
      'deshalb nicht ablesen, ob es Essen besser oder schlechter geht — nur, ' +
      'welches Viertel die Stufe gewechselt hat. Drittens ist „hoher Status" ' +
      'die günstige Einstufung und „sehr niedriger Status" die ungünstige; die ' +
      'Benennung ist missverständlich und stammt aus der Quelle. Gerechnet wird ' +
      'der Index nicht in KomMonitor: Die Stadt Essen rechnet ihn außerhalb und ' +
      'liefert nur das Ergebnis.',
    media: {
      caption:
        'Platz für ein Schaubild der Indexbildung: drei Altersgruppen, Vergleich mit dem Durchschnitt, vier Stufen.',
      altText:
        'Platzhalter für ein Schaubild, das die Bildung des Statusindex aus drei Altersgruppen zeigt.',
    },
    owner: 'Sozialplanung, Beispielstelle',
    ownerMail: 'sozialplanung@beispiel.de',
    lastReviewed: '08.10.2026',
  },
  {
    // This numeric index supports a mean, ranking, trend and spatial unit selector.
    // It is the only index in this dataset whose source publishes its formula.
    id: 'abhaengigkeitsindex',
    // Editors assign these terms. Life situations use Essen's georesource names, and age bands
    // use the labels from the same instance's indicators.
    ageCohorts: ['0 bis unter 18 Jahre', '18 bis unter 65 Jahre', '65 Jahre oder älter'],
    topicField: 'Alter & Pflege',
    question: 'Wo kommen auf 100 Erwerbsfähige besonders viele Junge und Alte?',
    teaser:
      'Der Abhängigkeitsindex setzt die unter 18-Jährigen und die ab ' +
      '65-Jährigen ins Verhältnis zu den 18- bis 64-Jährigen. Umschaltbar ' +
      'zwischen Stadtbezirken, Stadtteilen und Stadtvierteln, mit 24 Jahren ' +
      'Zeitreihe.',
    leadIndicator: 'Abhängigkeitsindex',
    spatialLevel: 'Stadtbezirke Essen',
    // The youth and old-age dependency ratios are the two parts of the index and cover
    // the same spatial units.
    companionIndicators: [
      'Anteil Bevölkerung 0 bis unter 18 Jahre',
      'Anteil Bevölkerung 65 Jahre oder älter',
    ],
    // The unit is a full phrase. The statement spells it out in place of {einheit}.
    keyStatement:
      'Die Last, die auf den Erwerbsfähigen liegt, fällt in Essen sehr ' +
      'verschieden aus: zwischen {hoechster} und {niedrigster} liegen ' +
      '{spannweite} Punkte.',
    interpretation:
      'Der Index besteht aus zwei Teilen, und die Quelle legt beide offen: Er ist ' +
      'die Summe aus Altenquotient und Jugendquotient. Der eine setzt die ab ' +
      '65-Jährigen ins Verhältnis zu den 18- bis 64-Jährigen, der andere die unter ' +
      '18-Jährigen. Ein hoher Wert heißt also: Auf wenige Menschen im mittleren ' +
      'Alter kommen viele jüngere und ältere. Welcher der beiden Teile den Wert ' +
      'treibt, verraten die zwei Kennzahlen daneben — und das macht den ' +
      'Unterschied für die Planung: Kitaplätze sind etwas anderes als Pflege.',
    caveat:
      'Zwei ganz verschiedene Lagen ergeben denselben Wert. Ein Viertel voller ' +
      'junger Familien und eines voller Hochbetagter können beide bei 70 liegen. ' +
      'Der Index allein sagt deshalb wenig; erst zusammen mit den beiden ' +
      'Kennzahlen daneben wird er lesbar. Außerdem ist „erwerbsfähiges Alter" nur ' +
      'eine Altersspanne und keine Aussage darüber, wer tatsächlich arbeitet. Die ' +
      'beiden Teilquotienten führt die Stadt Essen als eigene Indikatoren; in ' +
      'dieser Umgebung liegen sie nicht vor, nur der zusammengesetzte Wert.',
    media: {
      caption:
        'Platz für ein Schaubild: Altenquotient und Jugendquotient als zwei Teile desselben Werts.',
      altText:
        'Platzhalter für ein Schaubild, das den Abhängigkeitsindex in Altenquotient und Jugendquotient zerlegt.',
    },
    owner: 'Sozialplanung, Beispielstelle',
    ownerMail: 'sozialplanung@beispiel.de',
    lastReviewed: '08.10.2026',
  },
];
