import { normalizeTopicView } from './topic-view.contract';
import { VIEWS } from 'app/components/topic-view/topic-views.data';

describe('Vorläufiger lokaler Simulationsvertrag', () => {
  it.each([
    [50, 10],
    [10, 10],
  ])(
    'retains unordered thresholds in stored drafts for correction %s / %s',
    (lowerBound, upperBound) => {
      const thresholds = { lowerBound, upperBound, favourable: 'high' as const };
      const stored = JSON.parse(
        JSON.stringify(
          normalizeTopicView({
            ...VIEWS[0],
            published: false,
            thresholds,
          })
        )
      );
      expect(normalizeTopicView(stored).thresholds).toEqual(thresholds);
    }
  );

  it.each([
    { kind: 'regional-reference', indicatorId: 'i', field: 'regionalSum', label: 'Gesamtstadt' },
    {
      kind: 'regional-reference',
      indicatorId: 'i',
      field: 'regionalAverage',
      label: 'Gesamtstadt',
    },
    { kind: 'area', indicatorId: 'i', spatialLevelId: 'l', areaId: 'a', label: 'Nord' },
  ])(
    'erhält eine explizite Zeitreihenquelle beim Speichern und erneuten Lesen %#',
    (timeSeriesSource) => {
      const stored = JSON.parse(
        JSON.stringify(normalizeTopicView({ ...VIEWS[0], leadIndicatorId: 'i', timeSeriesSource }))
      );
      expect(normalizeTopicView(stored).timeSeriesSource).toEqual(timeSeriesSource);
    }
  );
  it.each([
    {
      kind: 'regional-reference',
      indicatorId: 'i',
      field: 'spatiallyUnassignable',
      label: 'Gesamtstadt',
    },
    { kind: 'regional-reference', indicatorId: 'i', label: 'Gesamtstadt' },
    { kind: 'regional-reference', indicatorId: '', field: 'regionalSum', label: 'Gesamtstadt' },
    { kind: 'area', indicatorId: 'i', spatialLevelId: 'l', areaId: '', label: 'Nord' },
    { kind: 'area', indicatorId: 'i', spatialLevelId: 'l', areaId: 'a', label: '' },
  ])('verwirft unvollständige oder ungeeignete Zeitreihenquellen %#', (timeSeriesSource) => {
    expect(() =>
      normalizeTopicView({ ...VIEWS[0], leadIndicatorId: 'i', timeSeriesSource })
    ).toThrow('Zeitreihenquelle');
  });
  it.each([
    { leadIndicatorId: undefined, extra: false },
    { leadIndicatorId: 'other', extra: false },
    { leadIndicatorId: 'i', extra: true },
  ])('verweigert einen vom Server abgelehnten Quellenvertrag %#', (fields) => {
    const timeSeriesSource = {
      kind: 'regional-reference',
      indicatorId: 'i',
      field: 'regionalAverage',
      label: 'Gesamtstadt',
      ...(fields.extra ? { extra: true } : {}),
    };
    expect(() =>
      normalizeTopicView({ ...VIEWS[0], leadIndicatorId: fields.leadIndicatorId, timeSeriesSource })
    ).toThrow('Zeitreihenquelle');
  });
  it.each([
    { kind: 'central', mediaId: '../other', contentType: 'image/png' },
    {
      kind: 'central',
      mediaId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      contentType: 'image/svg+xml',
    },
    { kind: 'remote', mediaId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', contentType: 'image/png' },
  ])('rejects malformed central references %#', (media) => {
    expect(() =>
      normalizeTopicView({ ...VIEWS[0], media: { kind: 'image', caption: '', altText: '', media } })
    ).toThrow();
  });
  it.each([
    [{ question: 42 }, 'Frage muss Text enthalten.'],
    [{ companionIndicators: 42 }, 'Liste weiterer Indikatoren muss eine Textliste sein.'],
    [{ media: { caption: 42, altText: '' } }, 'Medienbeschreibung muss Text enthalten.'],
    [{ layout: [{ id: '' }] }, 'Ein Inhaltsblock hat keine gültige Kennung.'],
  ])('meldet verständliche Feldbezeichnungen ohne technische Namen (%#)', (fields, message) => {
    expect(() => normalizeTopicView({ ...VIEWS[0], ...fields })).toThrow(message);
  });

  it('erlaubt unvollständige redaktionelle Entwürfe und ergänzt nur dokumentierte Legacyvorgaben', () => {
    const raw = {
      ...VIEWS[0],
      question: '',
      leadIndicator: '',
      companionIndicators: [],
      published: false,
    };
    const view = normalizeTopicView(raw);
    expect(view.question).toBe('');
    expect(view.leadIndicator).toBe('');
    expect(view.published).toBe(false);
    expect(view.schemaVersion).toBe(1);
    expect(view.layout).toBeUndefined();
    expect(raw).not.toHaveProperty('schemaVersion');
    expect(normalizeTopicView(view)).toEqual(view);
  });

  it.each([
    { media: { kind: 'iframe', caption: 'Text', altText: 'Text' } },
    { media: { kind: ['image'], caption: 'Text', altText: 'Text' } },
    { media: { source: '/bild.png', caption: 'Text' } },
    { layout: { unknown: true } },
    { layout: [null] },
    { layout: [{ id: '' }] },
    { year: '2025' },
    { thresholds: { lowerBound: Infinity, upperBound: 4, favourable: 'low' } },
    { thresholds: { lowerBound: 2, upperBound: 4, favourable: 'other' } },
    { thresholds: { lowerBound: 2, upperBound: 4, favourable: ['low'] } },
    { published: 'public' },
  ])('weist ungeeignete Feldtypen vor Serialisierung zurück (%#)', (fields) => {
    expect(() => normalizeTopicView({ ...VIEWS[0], ...fields })).toThrow('bleibt erhalten');
  });
});
