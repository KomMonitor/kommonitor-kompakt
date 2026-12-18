import { metadataDisplayText } from './metadata-display';

describe('Safe metadata display', () => {
  it.each([
    [undefined, ''],
    ['', ''],
    ['Klartext\nZweite Zeile', 'Klartext\nZweite Zeile'],
    ['A<B', 'A<B'],
    ['$A<B$', '$A<B$'],
    ['<b>$A<B$</b>', '$A<B$'],
    ['<b title="A > B">$A<B$</b>', '$A<B$'],
    ['<unbekannt>Text</unbekannt>', '<unbekannt>Text</unbekannt>'],
    ['A<b>B', 'AB'],
    ['A < B und B > C, A <= 5, C >= 0', 'A < B und B > C, A <= 5, C >= 0'],
    ['gem&auml;&szlig; &#252; &#xDF; &amp; &nbsp; Ende', 'gemäß ü ß &   Ende'],
    ['<b>Offen<br>Weitere <em>Zeile', 'Offen\nWeitere Zeile'],
    ['<p>Absatz eins</p><p>Absatz zwei</p>', 'Absatz eins\n\nAbsatz zwei'],
    ['<ul><li>Erster</li><li>Zweiter</li></ul>', 'Erster\n\nZweiter'],
    ['&lt;b&gt;Text&lt;/b&gt; &amp;lt;img&amp;gt;', '<b>Text</b> &lt;img&gt;'],
    ['<!--Kommentar--><b>Lesbar</b>', 'Lesbar'],
  ])('renders %s as text', (source, expected) => {
    expect(metadataDisplayText(source)).toBe(expected);
  });

  it('removes active content and attributes without inserting source nodes into the page', () => {
    const append = jest.spyOn(document.body, 'appendChild');
    const source =
      '<script>alert(1)</script><style>body{display:none}</style>' +
      '<iframe src="https://example.org/frame">Rahmen</iframe>' +
      '<svg onload="alert(1)"><text>SVG</text></svg>' +
      '<img src="https://example.org/image" onerror="alert(1)">' +
      '<object data="https://example.org/object">Objekt</object>' +
      '<b onclick="alert(1)" style="background:url(https://example.org/css)">Lesbar</b>' +
      '<a href="javascript:alert(1)"> Link</a> https://example.org';
    expect(metadataDisplayText(source)).toBe('Lesbar Link https://example.org');
    expect(append).not.toHaveBeenCalled();
    append.mockRestore();
  });
});

describe('Short formulas with a separate legend in the metadata display', () => {
  it.each(
    ['65 Jahre oder älter', '0 bis unter 18 Jahre', '80 Jahre oder älter'].flatMap((age) =>
      ['\\', '\\\\'].map((slash) => [age, slash])
    )
  )('shows the actual percentage formula for %s with %s and a legend', (age, slash) => {
    const source =
      `<b>Berechnung gem&auml;&szlig; Formel<br/>$$ ${slash}frac{ A}{ I_{ref}} ${slash}times 100 $$<br/><br/>` +
      `<b>Legende zur Formel</b><br/>$A$: Bevölkerung ${age} [Zahl der Personen]<br/>` +
      '$ I_{ref} $: Bevölkerung [Zahl der Personen]<br/><br/>';
    expect(metadataDisplayText(source)).toBe(
      `Berechnung gemäß Formel\n(A / B) × 100\n\nLegende zur Formel\nA = Bevölkerung ${age} [Zahl der Personen]\nB = Bevölkerung [Zahl der Personen]`
    );
  });

  it.each([
    ['$$A$$', 'A'],
    ['$\\frac{A}{B}$', '(A / B)'],
    ['$\\frac{A+B}{B+A} \\times 100$', '((A + B) / (B + A)) × 100'],
    ['$ (A+B) / B * 100 $', '(A + B) / B × 100'],
  ])('fully resolves only the supported notation %s', (formula, expected) => {
    expect(metadataDisplayText(`${formula}\nLegende zur Formel\n$ A $: Anteil\n$B$: Grenze`)).toBe(
      `${expected}\n\nLegende zur Formel\nA = Anteil\nB = Grenze`
    );
  });

  it('replaces indexed tokens without partial matches or reparsing the terms', () => {
    expect(
      metadataDisplayText(
        '$I_{ref}+I_ref1+I$\nLegende zur Formel\n$ I_ref $: Referenz\n$I_ref1$: Andere\n$I$: &lt;img src=x onerror=alert(1)&gt;'
      )
    ).toBe(
      'A + B + C\n\nLegende zur Formel\nA = Referenz\nB = Andere\nC = <img src=x onerror=alert(1)>'
    );
  });

  it('shows the dependency index as a short addition with a complete legend', () => {
    expect(
      metadataDisplayText(
        '<b>Berechnung gem&auml;&szlig; Formel<br/>$ A + B $<br/><br/>' +
          '<b>Legende zur Formel</b><br/>$A$: Altenquotient<br/>$B$: Jugendquotient'
      )
    ).toBe(
      'Berechnung gemäß Formel\nA + B\n\nLegende zur Formel\nA = Altenquotient\nB = Jugendquotient'
    );
  });

  it('replaces only complete variable tokens within formulas', () => {
    expect(
      metadataDisplayText(
        'A und AB bleiben im Text.\n$A+AB+A1$\nLegende zur Formel\n' +
          '$A$: Anteil\n$AB$: Altenquotient\n$A1$: Jugendquotient'
      )
    ).toBe(
      'A und AB bleiben im Text.\nA + B + C\n\nLegende zur Formel\nA = Anteil\nB = Altenquotient\nC = Jugendquotient'
    );
  });

  it('preserves comparison signs when resolving an HTML-formatted formula', () => {
    expect(
      metadataDisplayText('<b>$A<B$</b><br/>Legende zur Formel<br/>$A$: Anteil<br/>$B$: Grenze')
    ).toBe('A < B\n\nLegende zur Formel\nA = Anteil\nB = Grenze');
  });

  it('orders placeholders by their first formula occurrence despite swapped legend and source names', () => {
    expect(
      metadataDisplayText('$B+A+B$\nLegende zur Formel\n$A$: Jugendquotient\n$B$: Altenquotient')
    ).toBe('A + B + A\n\nLegende zur Formel\nA = Altenquotient\nB = Jugendquotient');
  });

  it('reuses canonical indices across formulas and preserves unused definitions', () => {
    expect(
      metadataDisplayText(
        '$I_{ref}+X$ und $X/I_ref$\nLegende zur Formel\n$Extra$: Zusätzlich\n$X$: Anteil\n$I_ref$: Referenz'
      )
    ).toBe('A + B und B / A\n\nLegende zur Formel\nA = Referenz\nB = Anteil\nC = Zusätzlich');
  });

  it('keeps long and identical terms unchanged in the legend', () => {
    const term = 'Bevölkerung 65 Jahre oder älter [Zahl der Personen], Referenz A + B und I_{ref}';
    expect(metadataDisplayText(`$X+Y$\nLegende zur Formel\n$Y$: ${term}\n$X$: ${term}`)).toBe(
      `A + B\n\nLegende zur Formel\nA = ${term}\nB = ${term}`
    );
  });

  it('preserves unique placeholders after Z and all terms', () => {
    const variables = Array.from({ length: 28 }, (_, index) => `X${index}`);
    const source = `$${variables.join('+')}$\nLegende zur Formel\n${variables
      .map((variable, index) => `$${variable}$: Begriff ${index + 1}`)
      .reverse()
      .join('\n')}`;
    const display = metadataDisplayText(source);
    const [formula, legend] = display.split('\n\nLegende zur Formel\n');
    expect(formula).toBe(
      'A + B + C + D + E + F + G + H + I + J + K + L + M + N + O + P + Q + R + S + T + U + V + W + X + Y + Z + AA + AB'
    );
    expect(legend.split('\n')).toHaveLength(28);
    expect(legend).toContain('A = Begriff 1\nB = Begriff 2');
    expect(legend).toContain('Z = Begriff 26\nAA = Begriff 27\nAB = Begriff 28');
  });

  it.each([
    '$AB$\nLegende zur Formel\n$A$: Anteil',
    '$A+B$\nLegende zur Formel\n$A$: Anteil',
    '$A$\nLegende zur Formel\n$A$: Anteil\n$A$: Anderer Begriff',
    '$A$\nLegende zur Formel\n$A$: Anteil\nWeitere Erklärung',
    '$A$\nLegende zur Formel\n$A$: ',
    '$A$\nLegende zur Formel',
    'A ist Klartext.\nLegende zur Formel\n$A$: Anteil',
    '$A$ und $B\nLegende zur Formel\n$A$: Anteil',
    ...[
      '$\\sqrt{A}$',
      '$\\fraction{A}{B}$',
      '$\\\\\\frac{A}{B}$',
      '$\\frac{A}{B}$ und $C$',
      '$\\frac{A}{}$',
      '$\\frac{A}{B$',
      '$\\frac{A}{B}}$',
      '$A(B)$',
      '$A B$',
      '$A+*B$',
      '$A+$',
      '$(A+B$',
      '$A+B)$',
      '$$A+B$',
      '$A+B$$',
      '$$$A+B$$$',
      '$A^2$',
      '$A \\timesUnknown B$',
      '$A_{x+y}$',
    ].map((formula) => `${formula}\nLegende zur Formel\n$A$: Anteil\n$B$: Grenze`),
    '$I_{ref}$\nLegende zur Formel\n$I_ref$: Referenz\n$I_{ref}$: Andere',
    '$I_{ref}$\nLegende zur Formel\n$I_{ref}$: Referenz\n$I_ref$: Andere',
    `$${'('.repeat(14)}A${')'.repeat(14)}$\nLegende zur Formel\n$A$: Anteil`,
  ])('leaves an ambiguous or incomplete resolution unchanged', (source) => {
    expect(metadataDisplayText(source)).toBe(source.trim());
  });
});
