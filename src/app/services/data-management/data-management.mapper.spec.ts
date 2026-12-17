import {
  categoriesFrom,
  toIndicator,
  toTopic,
  toSeries,
  toGeoresource,
  toPlaces,
  toSpatialLevels,
} from 'app/services/data-management/data-management.mapper';

describe('Raumebenen aus der API', () => {
  const towns = { spatialUnitId: 'stadt', spatialUnitLevel: 'Städte' };
  const districts = { spatialUnitId: 'teil', spatialUnitLevel: 'Prüf-Kreis Stadtteile' };
  const membership = { hierarchyId: 'kreis', hierarchyLevel: 1, nextUpperSpatialUnitId: 'stadt' };

  it('löst den Namen der V6-Oberebene über die ID auf', () => {
    const raw = [{ ...districts, hierarchies: [membership] }, towns];

    expect(toSpatialLevels(raw)[0]).toMatchObject({
      nextCoarser: 'Städte',
      nextCoarserId: 'stadt',
      position: 1,
    });
  });

  it('lässt die V6-Spitzenebene ohne Oberebene', () => {
    const raw = [
      {
        ...towns,
        hierarchies: [{ ...membership, hierarchyLevel: 0, nextUpperSpatialUnitId: null }],
      },
    ];

    expect(toSpatialLevels(raw)[0]?.nextCoarser).toBeUndefined();
  });

  it('übernimmt dieselbe V6-Oberebene aus mehreren Hierarchien', () => {
    const raw = [
      { ...districts, hierarchies: [membership, { ...membership, hierarchyId: 'zweite' }] },
      towns,
    ];

    expect(toSpatialLevels(raw)[0]?.nextCoarser).toBe('Städte');
  });

  it.each(['andere-stadt', null])(
    'lässt die V6-Oberebene bei abweichender Mitgliedschaft %s offen',
    (otherUpperId) => {
      const raw = [
        {
          ...districts,
          hierarchies: [
            membership,
            { ...membership, hierarchyId: 'zweite', nextUpperSpatialUnitId: otherUpperId },
          ],
        },
        towns,
        { ...towns, spatialUnitId: 'andere-stadt', spatialUnitLevel: 'Andere Städte' },
      ];

      expect(toSpatialLevels(raw)[0]?.nextCoarser).toBeUndefined();
    }
  );

  it('lässt eine V6-Oberebene außerhalb der Raumebenenliste offen', () => {
    const raw = [{ ...districts, hierarchies: [membership] }];

    expect(toSpatialLevels(raw)[0]?.nextCoarser).toBeUndefined();
  });

  it('übernimmt die Namen der Nachbarebenen aus 5.x unverändert', () => {
    const raw = [
      {
        ...districts,
        nextUpperHierarchyLevel: 'Städte',
        nextLowerHierarchyLevel: 'Quartiere',
      },
    ];

    expect(toSpatialLevels(raw)[0]).toMatchObject({
      nextCoarser: 'Städte',
      nextFiner: 'Quartiere',
    });
  });
});

describe('Standortdarstellung aus der API', () => {
  it.each([
    [null, null],
    ['', ''],
    [false, false],
    ['7', '51'],
    [7, 95],
    [181, 51],
    [-181, 51],
    [7, -91],
    [NaN, 51],
    [7, Infinity],
  ])('verwirft ungültige WGS84-Koordinaten %s / %s', (longitude, latitude) => {
    expect(
      toPlaces({ features: [{ geometry: { type: 'Point', coordinates: [longitude, latitude] } }] })
    ).toEqual([]);
  });

  it.each([
    [7, 51],
    [0, 0],
    [-180, -90],
    [180, 90],
  ])('bewahrt numerische WGS84-Koordinaten %s / %s', (longitude, latitude) => {
    expect(
      toPlaces({ features: [{ geometry: { type: 'Point', coordinates: [longitude, latitude] } }] })
    ).toEqual([expect.objectContaining({ longitude, latitude })]);
  });

  it('bewahrt die konfigurierten Markerfelder für die sichere lokale Darstellung', () => {
    const raw = {
      georesourceId: 'g',
      poiMarkerStyle: 'symbol',
      poiMarkerText: 'A',
      poiSymbolBootstrap3Name: 'glyphicon-home',
    };
    expect(toGeoresource(raw)).toMatchObject({
      marker: { style: 'symbol', text: 'A', symbol: 'glyphicon-home' },
    });
  });
});

describe('Regionale Referenzwerte', () => {
  it('bewahrt datierte Gebietswerte neben der unveränderten Jahresprojektion', () => {
    const row = toSeries({
      features: [
        {
          properties: {
            ID: 'a',
            NAME: 'Nord',
            'DATE_2025-01-01': 1,
            'DATE_2025-07-01': 2,
          },
        },
      ],
    })[0];
    expect(row).toEqual(
      expect.objectContaining({
        values: [{ year: 2025, value: null, status: 'invalid' }],
        sourceValues: [
          { year: 2025, date: '2025-01-01', value: 1, status: 'valid' },
          { year: 2025, date: '2025-07-01', value: 2, status: 'valid' },
        ],
      })
    );
  });
  it('erhält alle Referenzwertfelder und beide Stichtage desselben Jahres', () => {
    const regionalReferenceValues = [
      {
        referenceDate: '2025-01-01',
        regionalSum: 120,
        regionalAverage: 12,
        spatiallyUnassignable: 3,
      },
      { referenceDate: '2025-07-01', regionalSum: 140, regionalAverage: 14 },
    ];
    expect(toIndicator({ indicatorId: 'i', regionalReferenceValues })).toEqual(
      expect.objectContaining({ regionalReferenceValues })
    );
  });
});

describe('Indikatorthemen', () => {
  it('übernimmt die tatsächliche Themenreferenz unabhängig vom Namen', () => {
    expect(
      toIndicator({ indicatorId: 'i1', datasetName: 'Quote', topicReference: 't2' }).topicId
    ).toBe('t2');
  });

  it('erfindet keine Referenz bei fehlendem Thema', () => {
    expect(toIndicator({ indicatorId: 'i1', topicReference: null }).topicId).toBeUndefined();
  });

  it('erhält Referenzen und Namen auch in verschachtelten Themen', () => {
    expect(
      toTopic({
        topicId: 't1',
        topicName: ' Bevölkerung ',
        topicResource: 'indicator',
        subTopics: [{ topicId: 't2', topicName: ' Altersstruktur ', topicResource: 'indicator' }],
      }).children[0]
    ).toEqual({ id: 't2', name: 'Altersstruktur', resource: 'indicator', children: [] });
  });
});

/**
 * KomMonitor stores ordinal indicator categories as free text in interpretation notes.
 * The parser must recognize category lists while leaving ordinary notes unchanged.
 *
 * The fixtures quote the public Essen installation as of 8 October 2026.
 * A check of all 315 indicators there found four matches, all correct.
 */
describe('Stufen aus dem Deutungshinweis lesen', () => {
  it('liest den Statusindex, durch Komma getrennt', () => {
    expect(
      categoriesFrom(
        '1 = hoher Status, 2 = mittlerer Status, 3 = niedriger Status, 4 = sehr niedriger Status'
      )
    ).toEqual([
      { value: 1, label: 'hoher Status' },
      { value: 2, label: 'mittlerer Status' },
      { value: 3, label: 'niedriger Status' },
      { value: 4, label: 'sehr niedriger Status' },
    ]);
  });

  it('liest auch durch Zeilenumbruch getrennte Stufen mit krummen Abständen', () => {
    const text =
      '1 = hoher Status & positive Dynamik\n' +
      '2 = hoher Status & stabile Dynamik\n' +
      '3 = hoher Status & negative Dynamik\n' +
      '4 = mittlerer Status & positive Dynamik\n' +
      '5  = mittlerer Status & stabile Dynamik \n' +
      '6 =  mittlerer Status & negative Dynamik';
    const stufen = categoriesFrom(text);
    expect(stufen).toHaveLength(6);
    expect(stufen?.[4]).toEqual({ value: 5, label: 'mittlerer Status & stabile Dynamik' });
  });

  it('lässt einen gewöhnlichen Deutungshinweis unberührt', () => {
    expect(
      categoriesFrom(
        'Niedrige Werte deuten auf eine durchschnittlich bessere Zahngesundheit hin, ' +
          'hohe Werte auf eine durchschnittlich schlechtere Zahngesundheit'
      )
    ).toBeUndefined();
  });

  // Essen's aggregate index for low and very low status omits four of six equals signs.
  // Accepting a partial list would silently leave some areas uncoloured.
  it('verwirft eine lückenhafte Aufzählung, statt sie halb zu lesen', () => {
    expect(
      categoriesFrom(
        '1 = niedriger Status & positive Dynamik, 2 niedriger Status & stabile Dynamik, ' +
          '3 niedriger Status & negative Dynamik  4 = sehr niedriger Status & positive Dynamik'
      )
    ).toBeUndefined();
  });

  it('verlangt mindestens zwei Stufen', () => {
    expect(categoriesFrom('1 = einziger Wert')).toBeUndefined();
  });

  it('kommt ohne Deutungshinweis zurecht', () => {
    expect(categoriesFrom(undefined)).toBeUndefined();
    expect(categoriesFrom('')).toBeUndefined();
  });

  it('hängt die Stufen an den übersetzten Indikator', () => {
    const i = toIndicator({
      indicatorId: 'i1',
      indicatorName: 'Statusindex',
      unit: 'Status',
      precision: 0,
      interpretation: '1 = hoher Status, 2 = mittlerer Status',
      applicableDates: ['2024-12-31'],
    });
    expect(i.categories).toHaveLength(2);
  });

  it('setzt bei gewöhnlichen Indikatoren kein Stufenfeld', () => {
    const i = toIndicator({
      indicatorId: 'i2',
      indicatorName: 'Anteil Arbeitslose',
      unit: 'Prozent',
      interpretation: 'Hohe Werte deuten auf eine hohe Arbeitslosigkeit hin.',
    });
    expect(i.categories).toBeUndefined();
  });
});

/**
 * The topic view reads the calculation method from the data so it stays current
 * when the source changes its method.
 */
describe('Rechenvorschrift aus den Metadaten', () => {
  // Verbatim excerpt from the Essen installation as of 8 October 2026.
  const essen =
    'Die Grundlage für die Berechnung des Index zur sozioökonomischen Lage stellen ' +
    'Daten zum Leistungsbezug nach Altersgruppen dar:     •  Personen mit Bezug von ' +
    'existenzsichernden Leistungen unter 18 Jahren     Anschließend erfolgt eine ' +
    'Standardisierung der Anteilswerte mittels z-Transformation.';

  it('übernimmt sie und fasst gestückelte Leerzeichen zusammen', () => {
    const i = toIndicator({
      indicatorId: 'i1',
      indicatorName: 'Statusindex',
      metadata: { note: essen, datasource: 'Amt für Statistik der Stadt Essen' },
    });
    expect(i.method).toContain('z-Transformation');
    expect(i.method).not.toMatch(/ {2,}/);
    expect(i.source).toBe('Amt für Statistik der Stadt Essen');
  });

  // Essen uses a single hyphen for empty metadata fields.
  it('wertet einen Bindestrich als leer', () => {
    const i = toIndicator({ indicatorId: 'i2', metadata: { note: '-', datasource: '  ' } });
    expect(i.method).toBeUndefined();
    expect(i.source).toBeUndefined();
  });

  // The field is empty for all 21 indicators in the reference environment.
  // A topic view must remain complete without it.
  it('kommt ohne Metadaten aus', () => {
    const i = toIndicator({ indicatorId: 'i3', indicatorName: 'Ohne Metadaten' });
    expect(i.method).toBeUndefined();
    expect(i.source).toBeUndefined();
  });
});
