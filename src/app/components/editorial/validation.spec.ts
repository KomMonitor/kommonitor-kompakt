import { editorProblems, mediaProblems } from 'app/components/editorial/validation';
import type { TopicView } from 'app/models/topic-view.models';

const COMPLETE: TopicView = {
  id: 'probe',
  topicField: 'Alter & Pflege',
  question: 'Wie alt ist die Bevölkerung?',
  teaser: 'Vier Altersgruppen im Vergleich.',
  leadIndicator: 'Anteil Bevölkerung 65 Jahre oder älter',
  spatialLevel: 'Stadtteile Essen',
  keyStatement: 'Im Mittel sind {mittel} {einheit} 65 Jahre oder älter.',
  interpretation: '',
  caveat: '',
  owner: 'Sozialplanung',
  ownerMail: 'sozialplanung@beispiel.de',
  lastReviewed: '02.10.2026',
};

const messages = (view: TopicView) => editorProblems(view).map((problem) => problem.message);

describe('Prüfung vor dem Veröffentlichen', () => {
  it.each([
    [50, 10],
    [10, 10],
  ])('blocks publication for unordered assessment bounds %s / %s', (lowerBound, upperBound) => {
    expect(
      editorProblems({ ...COMPLETE, thresholds: { lowerBound, upperBound, favourable: 'high' } })
    ).toContainEqual({
      field: 'unten',
      step: 1,
      message: expect.stringContaining('kleiner als die obere Grenze'),
    });
  });

  it('lässt die Startwerte 0 und 0 für die Einordnung zu', () => {
    expect(
      editorProblems({
        ...COMPLETE,
        thresholds: { lowerBound: 0, upperBound: 0, favourable: 'high' },
      }).map((problem) => problem.field)
    ).not.toContain('unten');
  });

  it('findet an einer vollständigen Ansicht nichts', () => {
    expect(messages(COMPLETE)).toEqual([]);
  });

  it.each(['', '   '])(
    'requires an explicitly filled topic field on step one (%s)',
    (topicField) => {
      expect(editorProblems({ ...COMPLETE, topicField })).toEqual([
        { field: 'themenfeldAuswahl', step: 0, message: 'Bitte wählen Sie ein Themenfeld aus.' },
      ]);
    }
  );

  it.each(['', '  ', 'fachstelle@organisation.de', 'name+bereich@sub.organisation.de'])(
    'accepts an optional or valid contact address %p',
    (ownerMail) => {
      expect(editorProblems({ ...COMPLETE, ownerMail })).toEqual([]);
    }
  );
  it.each([
    'kontakt',
    'a@',
    '@organisation.de',
    'a b@organisation.de',
    'a@organisation..de',
    'a@-organisation.de',
    'a@organisation.de, b@organisation.de',
  ])('blocks invalid contact address %p for publication', (ownerMail) => {
    expect(editorProblems({ ...COMPLETE, ownerMail })).toEqual([
      { field: 'mail', step: 4, message: expect.stringContaining('gültige E-Mail-Adresse') },
    ]);
  });

  it.each(['', '2024-02-29', '29.02.2024'])(
    'accepts optional or valid review dates %p',
    (lastReviewed) => {
      expect(editorProblems({ ...COMPLETE, lastReviewed })).toEqual([]);
    }
  );
  it.each(['31.02.2026', '2025-02-29', 'historisch unbekannt'])(
    'allows historical review dates because publication stamps the server day %p',
    (lastReviewed) => {
      expect(editorProblems({ ...COMPLETE, lastReviewed })).toEqual([]);
    }
  );

  it('ordnet den fehlenden Herausgeber dem fünften Schritt zu', () => {
    expect(editorProblems({ ...COMPLETE, owner: '' })).toEqual([
      {
        field: 'verantwortlich',
        step: 4,
        message: 'Es ist keine verantwortliche Stelle genannt.',
      },
    ]);
  });

  it('verlangt Frage, Anriss, Indikator, Raumebene, Kernaussage und Verantwortung', () => {
    const leer: TopicView = {
      ...COMPLETE,
      question: '   ',
      teaser: '',
      leadIndicator: '',
      spatialLevel: undefined,
      keyStatement: '',
      owner: '',
    };
    expect(messages(leer)).toHaveLength(6);
  });

  it('erlaubt beliebig viele weitere Einzelindikatoren ohne willkürliche Obergrenze', () => {
    const viele = {
      ...COMPLETE,
      companionIndicators: Array.from({ length: 12 }, (_, i) => String(i)),
    };
    expect(messages(viele)).toEqual([]);
  });

  it('erkennt Platzhalter, die es nicht gibt', () => {
    const falsch = { ...COMPLETE, keyStatement: 'Im Mittel {durchschnitt} {einheit}.' };
    const m = messages(falsch);
    expect(m).toHaveLength(1);
    expect(m[0]).toContain('{durchschnitt}');
  });

  it('nennt denselben falschen Platzhalter nur einmal', () => {
    const falsch = { ...COMPLETE, keyStatement: '{xyz} und nochmal {xyz}.' };
    expect(messages(falsch)[0]).toBe('Unbekannte Platzhalter: {xyz}');
  });

  it('verlangt zu einem Bild die Textalternative und die Beschriftung', () => {
    const ohne = {
      ...COMPLETE,
      media: { source: 'https://beispiel.de/b.png', caption: '', altText: ' ' },
    };
    expect(messages(ohne)).toHaveLength(2);
  });

  it('lässt eine Ansicht ohne Medium in Ruhe', () => {
    expect(messages({ ...COMPLETE, media: undefined })).toEqual([]);
  });

  it('verlangt zu einem Video die Untertiteldatei', () => {
    const ohne: TopicView = {
      ...COMPLETE,
      media: {
        kind: 'video',
        source: 'https://beispiel.de/v.mp4',
        caption: 'Erklärfilm',
        altText: 'Zeigt den Weg durch die Anwendung.',
      },
    };
    expect(messages(ohne)).toEqual([
      'Dem Video fehlt die Untertiteldatei. WCAG 2.1 verlangt sie bei Ton.',
    ]);

    const mit = { ...ohne, media: { ...ohne.media!, captionsFile: 'https://beispiel.de/v.vtt' } };
    expect(messages(mit)).toEqual([]);
  });

  it('benennt die Medienart im Mangel', () => {
    const extern: TopicView = {
      ...COMPLETE,
      media: { kind: 'external', source: 'https://beispiel.de', caption: '', altText: '' },
    };
    expect(messages(extern).every((m) => m.includes('externen Inhalt'))).toBe(true);
  });

  it('verlangt noch keine Untertitel, solange keine Videodatei gewählt ist', () => {
    const draft: TopicView = {
      ...COMPLETE,
      media: { kind: 'video', caption: 'Erklärfilm', altText: 'Beschreibung.' },
    };
    expect(messages(draft)).toEqual([]);
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,Test',
    '<iframe></iframe>',
    '//example.org/a',
    'https://example.org/\na',
  ])('sperrt ungeeignete Medienadressen %s', (source) => {
    expect(
      messages({
        ...COMPLETE,
        media: { kind: 'external', source, caption: 'Quelle', altText: 'Inhalt' },
      })
    ).toEqual([
      'Die Medienadresse ist ungültig. HTTP, HTTPS oder einen relativen Dateipfad verwenden.',
    ]);
  });

  it('prüft Untertitel mit derselben URL-Grenze und erlaubt relative lokale Dateien', () => {
    const media: NonNullable<TopicView['media']> = {
      kind: 'video',
      source: '/test/video.webm',
      captionsFile: './test/de.vtt',
      caption: 'Film',
      altText: 'Textalternative',
    };
    expect(messages({ ...COMPLETE, media })).toEqual([]);
    expect(
      messages({ ...COMPLETE, media: { ...media, captionsFile: 'file:///test/de.vtt' } })[0]
    ).toContain('Untertiteladresse ist ungültig');
  });
});

describe('Medienprüfung vor dem Übernehmen', () => {
  const media = {
    kind: 'image' as const,
    source: '',
    altText: 'Beschreibung',
    caption: 'Beschriftung',
  };
  it('akzeptiert URL, ausgewählte Datei oder vorhandene Zentralreferenz als Quelle', () => {
    expect(mediaProblems(media, { requireSource: true }).map((p) => p.field)).toEqual(['quelle']);
    expect(mediaProblems({ ...media, source: '/image.png' }, { requireSource: true })).toEqual([]);
    expect(mediaProblems(media, { requireSource: true, hasFile: true })).toEqual([]);
    expect(
      mediaProblems(
        { ...media, media: { kind: 'central', mediaId: 'stored', contentType: 'image/png' } },
        { requireSource: true }
      )
    ).toEqual([]);
  });
  it('verwendet dieselben inhaltlichen Regeln wie die Veröffentlichungsprüfung', () => {
    const pending = { ...media, source: 'javascript:invalid', altText: '', caption: '' };
    expect(mediaProblems(pending, { requireSource: true })).toEqual(
      editorProblems({ ...COMPLETE, media: pending })
    );
    expect(
      mediaProblems({ ...pending, source: '' }, { hasFile: true, requireSource: true }).map(
        (p) => p.field
      )
    ).toEqual(['textalternative', 'bildunterschrift']);
  });
});
