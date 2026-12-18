import { pdfDefinition, renderPdf } from './pdf-document';
import { installationDesign } from '../services/env-config/installation-design';

describe('PDF document layout', () => {
  function source(html: string) {
    const root = document.createElement('article');
    root.innerHTML = html;
    return root;
  }
  it('separates semantic inline fragments while retaining formulas and source addresses', () => {
    const root = source(`<p class="value"><span>33,1</span><span>Prozent</span></p>
      <p><span>10</span>Gebiete</p><summary>Ansicht<span>2 Indikatoren</span></summary>
      <ul><li><span class="field"></span><span>10,7</span>bis<span>17,8</span><span>8 Gebiete</span></li></ul>
      <p>Formel (A / B) * 100; x<sup>2</sup> + H<sub>2</sub>O</p>
      <p>Quelle <a>https://stadt.test/daten?a=1&amp;b=2</a>, Stand 2025.</p>`);
    const serialized = JSON.stringify(pdfDefinition(root));
    for (const value of [
      '33,1 Prozent',
      '10 Gebiete',
      'Ansicht 2 Indikatoren',
      '10,7 bis 17,8 8 Gebiete',
      'Formel (A / B) * 100; x2 + H2O',
      'Quelle https://stadt.test/daten?a=1&b=2, Stand 2025.',
    ])
      expect(serialized).toContain(value);
  });

  it('uses available space before the named appendix and keeps compact legends together', () => {
    const items = Array.from({ length: 5 }, (_, n) => `<li>Klasse ${n + 1}, 10 Gebiete</li>`).join(
      ''
    );
    const definition = pdfDefinition(
      source(`<h1>Frage</h1><div class="legend-block"><h4>Legende</h4><ul>${items}</ul></div>
      <p class="report-note">Lokale Ausgabe.</p><details class="value-list"><summary>Alle Werte</summary>
      <table><thead><tr><th>Gebiet</th><th>Wert</th></tr></thead><tbody><tr><td>Alpha</td><td>42</td></tr></tbody></table></details>`)
    );
    const content = definition.content as unknown as Record<string, unknown>[];
    expect(
      content.some((node) => node['unbreakable'] && JSON.stringify(node).includes('Klasse 5'))
    ).toBe(true);
    const appendix = content.find((node) => node['text'] === 'Anhang. Werte und Textangaben');
    expect(appendix).toBeDefined();
    expect(appendix?.['pageBreak']).toBeUndefined();
    expect(JSON.stringify(definition)).toContain('"headerRows":1');

    const long = pdfDefinition(
      source(
        `<div class="legend-block"><h4>Legende</h4><ul><li>${'Lange Klasse '.repeat(120)}</li></ul></div>`
      )
    );
    expect(JSON.stringify(long)).not.toContain('"unbreakable":true');
    expect(JSON.stringify(long)).toContain('Lange Klasse '.repeat(100).trim());
  });

  it('normalizes captured CSS colours and preserves the numeric comparison marker', () => {
    const definition = pdfDefinition(
      source(`<div class="legend-block"><ul>
      <li><span class="field" style="background:rgb(255, 180, 48)"></span><span>Klasse A</span></li>
      <li><span class="field" style="background:rgb(24, 116, 92)"></span><span>Klasse B</span></li></ul></div>
      <div class="bar"><div class="comparison" style="left:37%;border-left-color:rgb(165,40,27)"><span class="comparison-text">Durchschnitt 23,0</span></div>
      <div class="zero-axis" style="left:30%"></div>
      <div class="row"><span class="name">Alpha</span><span class="fill" style="left:30%;width:60%;background:rgb(33,96,120)"></span><span class="number-big">33,1</span></div>
      <div class="row"><span class="name">Beta</span><span class="fill" style="left:10%;width:20%;background:rgb(33,96,120)"></span><span class="number-big">-11,0</span></div></div>`)
    );
    const serialized = JSON.stringify(definition);
    for (const colour of ['#ffb430', '#18745c', '#216078', '#a5281b'])
      expect(serialized).toContain(colour);
    expect(serialized).toContain('Durchschnitt 23,0');
    const barTable = (
      definition.content as {
        table?: {
          body: {
            canvas?: { type: string; x: number; w: number; x1: number; dash?: unknown }[];
          }[][];
        };
      }[]
    ).find((node) => node.table?.body[0]?.[1]?.canvas)!.table!;
    const first = barTable.body[0][1].canvas!;
    const second = barTable.body[1][1].canvas!;
    const width = first[0].w;
    expect(width).toBeGreaterThan(350);
    expect(first[1].x).toBeCloseTo(0.3 * width);
    expect(first[1].w).toBeCloseTo(0.6 * width);
    expect(second[1].x + second[1].w).toBeCloseTo(0.3 * width);
    expect(first.find((shape) => shape.type === 'line' && !shape.dash)?.x1).toBeCloseTo(
      0.3 * width
    );
    expect(first.find((shape) => shape.type === 'line' && shape.dash)?.x1).toBeCloseTo(
      0.37 * width
    );
    expect(serialized).not.toContain('rgb(');
  });
  it('keeps long category names and allocates the remaining print width to the unsigned bar', () => {
    const name = 'Stufe mit sehr langem ausgeschriebenem Namen '.repeat(5).trim();
    const category = pdfDefinition(
      source(
        `<div class="bar"><div class="row"><span class="name">${name}</span><span class="fill" style="width:50%"></span><span class="number-big">10</span></div></div>`
      )
    );
    const table = (
      category.content as {
        table?: {
          widths: number[];
          body: { text?: string; canvas?: { type: string; x: number; w: number }[] }[][];
        };
      }[]
    ).find((node) => node.table?.body[0]?.[1]?.canvas)!.table!;
    const [label, track, value] = table.body[0];
    expect(label.text).toBe(name);
    expect(value.text).toBe('10');
    expect(table.widths.reduce((sum, width) => sum + width, 16)).toBe(499);
    expect(track.canvas).toHaveLength(2);
    expect(track.canvas![0].w).toBe(table.widths[1]);
    expect(track.canvas![1]).toMatchObject({ type: 'rect', x: 0, w: table.widths[1] / 2 });
  });
  it('preserves actual block order, all values and metadata in a named appendix', () => {
    const rows = Array.from(
      { length: 120 },
      (_, i) => `<tr><th>Gebiet ${i}</th><td>${i} %</td></tr>`
    ).join('');
    const root = source(`<p class="field">Themenfeld</p><h1>Frage</h1><p>Geprüft am 20.10.2026</p>
      <section data-content-block="trend"><h2>Zeitverlauf zuerst</h2><p>Einordnung</p></section>
      <section data-content-block="map"><h2>Karte danach</h2><details class="value-list"><summary>Alle Kartendaten</summary><table class="numeric-table"><thead><tr><th>Gebiet</th><th>Wert</th></tr></thead><tbody>${rows}</tbody></table></details></section>
      <section class="data-basis"><h2>Datengrundlage</h2><table><thead><tr><th>Rolle</th><th>Indikator</th><th>Einheit</th><th>Ebene</th><th>Stand</th><th>Verfügbar</th><th>Gebiete</th></tr></thead><tbody><tr><td>Karte</td><th>Bevölkerungsentwicklung</th><td>%</td><td>Stadtteile</td><td>2025</td><td>2010 bis 2025</td><td>120</td></tr></tbody></table><details><summary>Metadaten</summary><dl><dt>Quelle</dt><dd>Stadt Münster</dd><dt>Berechnung</dt><dd>Originalmethode vollständig</dd></dl></details></section>`);
    const serialized = JSON.stringify(pdfDefinition(root));
    expect(serialized.indexOf('Zeitverlauf zuerst')).toBeLessThan(
      serialized.indexOf('Karte danach')
    );
    for (const value of [
      'Themenfeld',
      'Geprüft am 20.10.2026',
      'Anhang 1',
      'Gebiet 119',
      '119 %',
      'Stadt Münster',
      'Originalmethode vollständig',
      '2010 bis 2025',
    ])
      expect(serialized).toContain(value);
    expect(serialized).toContain('"headerRows":1');
    expect(serialized).toContain('"alignment":"right"');
  });

  it('keeps a chart as vectors and emits an actual PDF Blob with embedded Unicode fonts', async () => {
    const root = source(
      '<h1>Überörtliche Bevölkerung</h1><svg viewBox="0 0 640 220"><path d="M10,10 L100,100" stroke="#216078" fill="none"/></svg><p>Quelle Stadt Münster, 42 %</p>'
    );
    expect(JSON.stringify(pdfDefinition(root))).toContain('"svg":');
    const blob = await renderPdf(root);
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBeGreaterThan(5000);
    const data = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.readAsText(blob);
    });
    expect(data.startsWith('%PDF-')).toBe(true);
    expect(data).toContain('/FontFile2');
  });

  it('uses validated installation branding and preserves authored line breaks', () => {
    const design = installationDesign({
      name: 'Stadtbericht',
      subtitle: 'Statistik vor Ort',
      font: 'humanist',
      tokens: {
        primary: '#155b45',
        primaryText: '#155b45',
        accent: '#b85600',
        softSurface: '#edf5ef',
        insightSurface: '#fff4df',
      },
    });
    const definition = pdfDefinition(
      source(
        '<h1>Bevölkerung</h1><section class="key-statement"><p>Erste Zeile\nZweite Zeile</p></section><section class="interpretation"><p>Einordnung\nFortsetzung</p></section>'
      ),
      design
    );
    const serialized = JSON.stringify(definition);
    for (const value of [
      'Stadtbericht',
      'Statistik vor Ort',
      '#155b45',
      '#fff4df',
      'Erste Zeile\\nZweite Zeile',
      'Einordnung\\nFortsetzung',
    ])
      expect(serialized).toContain(value);
    expect(definition.defaultStyle?.font).toBe('FiraSans');
  });

  it('renders the documented serif fallback with embedded Unicode fonts', async () => {
    const design = installationDesign({ font: 'serif' });
    const root = source('<h1>Bevölkerung in Münster</h1><p>Unicode Ελληνικά</p>');
    expect(JSON.stringify(pdfDefinition(root, design))).toContain('Roboto');
    await expect(renderPdf(root, design)).resolves.toEqual(
      expect.objectContaining({ type: 'application/pdf' })
    );
  });

  it('rejects an actual renderer failure and can render again afterwards', async () => {
    const broken = source('<h1>Frage</h1><svg viewBox="0 0 0 0"></svg>');
    await expect(renderPdf(broken)).rejects.toThrow();
    await expect(renderPdf(source('<h1>Erneuter Versuch</h1>'))).resolves.toEqual(
      expect.objectContaining({ type: 'application/pdf' })
    );
  });
});
