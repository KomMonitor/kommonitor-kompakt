import type {
  Content,
  ContentTable,
  TableCell,
  TDocumentDefinitions,
  TFontDictionary,
} from 'pdfmake/interfaces';
import {
  installationDesign,
  type InstallationDesign,
} from '../services/env-config/installation-design';

const pageWidth = 499;

/** DOM element boundaries can carry a visual gap even when Angular emits no whitespace. */
function semanticText(node: Node | null): string {
  if (!node) return '';
  if (node instanceof HTMLBRElement) return '\n';
  if (node.nodeType === Node.TEXT_NODE) return node.textContent || '';
  if (node instanceof Element && node.matches('pre,code,sup,sub')) return node.textContent || '';
  let result = '';
  let previous: Node | undefined;
  for (const child of Array.from(node.childNodes)) {
    const value = semanticText(child);
    if (!value) continue;
    const script = [previous, child].some(
      (part) => part instanceof Element && part.matches('sup,sub')
    );
    const boundary = previous instanceof Element || child instanceof Element;
    if (
      result &&
      boundary &&
      !script &&
      !/[\s([{/-]$/u.test(result) &&
      !/^[\s),.;:!?\]}/-]/u.test(value)
    )
      result += ' ';
    result += value;
    previous = child;
  }
  return result;
}

/** PDFKit canvas colours accept hex, but not the browser's computed rgb(...) strings. */
function pdfColour(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  const rgb = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/i.exec(value);
  if (!rgb) return /^#[\da-f]{6}$/i.test(value) ? value : fallback;
  const alpha = rgb[4] === undefined ? 1 : Math.min(1, Math.max(0, Number(rgb[4])));
  return `#${rgb
    .slice(1, 4)
    .map((part) =>
      Math.round(Math.min(255, Number(part)) * alpha + 255 * (1 - alpha))
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`;
}

/** Only the sanitized, detached snapshot crosses this boundary. No URL resolver is used. */
export function pdfDefinition(
  root: HTMLElement,
  design: InstallationDesign = installationDesign(undefined)
): TDocumentDefinitions {
  const { tokens } = design;
  const ink = tokens.text,
    accent = tokens.primaryText;
  // Only already licensed, embedded project fonts are used. A serif asset is not yet
  // available; the installation's serif preference retains the Unicode Roboto fallback.
  const font = design.font === 'humanist' ? 'FiraSans' : 'Roboto';
  const textFont = (value: string) =>
    font === 'FiraSans' && /[^\x20-\x7e\xa0-\xff\n\r\t€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/u.test(value)
      ? 'Roboto'
      : font;
  const appendices: Content[] = [];
  let appendix = 0;
  const text = (element: Node | null) => {
    const value = semanticText(element);
    const preserve =
      element instanceof Element &&
      (element.matches(
        '.key-statement p,.teaser,.interpretation p,.caveat,.notice,dd,figcaption'
      ) ||
        element.closest('.key-statement,.interpretation'));
    return preserve
      ? value
          .replace(/[^\S\n]+/g, ' ')
          .split('\n')
          .map((line) => line.trim())
          .join('\n')
          .trim()
      : value.replace(/\s+/g, ' ').trim();
  };
  // pdfmake wraps ordinary words itself. Explicit break opportunities also bound long URLs/IDs.
  const wrap = (value: string) =>
    value.replace(/\S{46,}/g, (word) => word.match(/.{1,35}/gu)!.join('\u200b'));
  const paragraph = (value: string, style?: string): Content => ({
    text: wrap(value),
    font: textFont(wrap(value)),
    ...(style ? { style } : {}),
    margin: [0, 0, 0, 7],
  });

  const table = (element: HTMLTableElement): Content[] => {
    const rows = Array.from(element.rows);
    if (!rows.length) return [];
    const headers = Array.from(element.tHead?.rows[0]?.cells || []).map(text);
    if (element.closest('.data-basis')) {
      return Array.from(element.tBodies).flatMap((body) =>
        Array.from(body.rows).flatMap((row) => {
          const cells = Array.from(row.cells);
          return [
            paragraph(text(cells[1]), 'h3'),
            ...cells.flatMap((cell, index) =>
              index === 1
                ? []
                : [
                    {
                      text: [
                        { text: `${headers[index] || 'Angabe'}: `, bold: true },
                        { text: wrap(text(cell)) },
                      ],
                      margin: [0, 0, 0, 5],
                    } as Content,
                  ]
            ),
          ];
        })
      );
    }
    const count = Math.max(...rows.map((row) => row.cells.length));
    const numeric = (index: number) => {
      if (element.closest('app-ranking'))
        return element.classList.contains('numeric-table')
          ? index === 0 || index === 2
          : index === 1 || index === 2;
      return (
        index === 1 &&
        (!!element.closest('app-timeseries') || element.classList.contains('numeric-table'))
      );
    };
    const body: TableCell[][] = rows.map((row) => {
      const cells: TableCell[] = Array.from(row.cells).map((cell, index) => ({
        text: wrap(text(cell)),
        bold: !!cell.closest('thead'),
        font: textFont(wrap(text(cell))),
        fillColor: cell.closest('thead') ? tokens.softSurface : undefined,
        alignment: numeric(index) ? 'right' : 'left',
        margin: [0, 3, 0, 3],
        ...(cell.colSpan > 1 ? { colSpan: cell.colSpan } : {}),
      }));
      // Empty-data rows can span all columns.
      while (cells.length < count) cells.push({ text: '' });
      return cells;
    });
    const widths = count === 2 ? ['*', '*'] : count === 3 ? [38, '*', 76] : [90, 48, 55, '*'];
    const content: ContentTable = {
      table: {
        headerRows: element.tHead ? element.tHead.rows.length : 0,
        widths,
        body,
        keepWithHeaderRows: 1,
      },
      layout: 'lightHorizontalLines',
      fontSize: 9,
      margin: [0, 0, 0, 12],
    };
    const caption = text(element.caption);
    return [...(caption ? [paragraph(caption, 'small')] : []), content];
  };

  const children = (element: Element): Content[] => Array.from(element.children).flatMap(convert);
  const convert = (element: Element): Content[] => {
    if (
      element.matches(
        'app-info-hint,.sort-choice,button,input,script,style,app-image-export,app-pdf-export,[hidden],[data-pdf-brand-logo]'
      )
    )
      return [];
    if (element.matches('[data-content-block="map"]')) {
      const parts = children(element);
      const firstFigure = parts.findIndex(
        (part) =>
          typeof part === 'object' && 'stack' in part && 'unbreakable' in part && part.unbreakable
      );
      return firstFigure >= 0 && firstFigure <= 3
        ? [
            { stack: parts.slice(0, firstFigure + 1), unbreakable: true },
            ...parts.slice(firstFigure + 1),
          ]
        : parts;
    }
    if (element.matches('[data-content-block="glance"]')) {
      const tiles = Array.from(element.querySelectorAll('.tile'));
      const parts = children(element);
      return tiles.length > 0 &&
        tiles.length <= 6 &&
        tiles.every((tile) => text(tile).length <= 220) &&
        text(element).length <= 1700
        ? [{ stack: parts, unbreakable: true }]
        : parts;
    }
    if (element.matches('[data-content-block="media"]')) {
      const parts = children(element);
      if (
        parts.length > 1 &&
        typeof parts[1] === 'object' &&
        'unbreakable' in parts[1] &&
        parts[1].unbreakable
      )
        return [{ stack: parts.slice(0, 2), unbreakable: true }, ...parts.slice(2)];
      return parts;
    }
    if (element.matches('.key-statement')) {
      return [
        {
          table: {
            widths: ['*'],
            body: [
              [
                {
                  stack: children(element),
                  fillColor: tokens.insightSurface,
                  margin: [12, 10, 12, 5],
                },
              ],
            ],
          },
          layout: {
            hLineWidth: () => 0,
            vLineWidth: (i) => (i === 0 ? 3 : 0),
            vLineColor: () => tokens.accent,
            paddingLeft: () => 0,
            paddingRight: () => 0,
            paddingTop: () => 0,
            paddingBottom: () => 0,
          },
          margin: [0, 5, 0, 12],
        },
      ];
    }
    if (element.matches('.tiles')) {
      const tiles = Array.from(element.children);
      const rows: Content[] = [];
      for (let i = 0; i < tiles.length; i += 2) {
        const cells: TableCell[] = tiles.slice(i, i + 2).map((tile) => ({
          stack: children(tile),
          fillColor: tokens.softSurface,
          margin: [9, 8, 9, 3],
        }));
        while (cells.length < 2) cells.push({ text: '' });
        rows.push({
          table: {
            widths: ['*', '*'],
            body: [cells],
            dontBreakRows: tiles.slice(i, i + 2).every((tile) => text(tile).length < 650),
          },
          layout: {
            hLineWidth: () => 0,
            vLineWidth: () => 0,
            paddingLeft: () => 0,
            paddingRight: () => 7,
            paddingTop: () => 0,
            paddingBottom: () => 0,
          },
          margin: [0, 2, 0, 8],
        });
      }
      return rows;
    }
    if (element.matches('.map-figure')) {
      const compact = text(element).length <= 1100 && element.querySelectorAll('li').length <= 8;
      const image = element.querySelector<HTMLImageElement>('img.snapshot-map');
      const legend = element.querySelector('.map-legend-group');
      const surface = element.querySelector('.surface');
      if (
        compact &&
        image &&
        legend &&
        surface &&
        /^data:image\/(png|jpeg);base64,/i.test(image.src)
      ) {
        const heading = element.querySelector('h3');
        const reference = element.querySelector('.reference');
        return [
          {
            stack: [
              ...(heading ? [paragraph(text(heading), 'h3')] : []),
              ...(reference ? [paragraph(text(reference), 'small')] : []),
              {
                columns: [
                  {
                    width: 285,
                    stack: [
                      { image: image.src, fit: [285, 175], margin: [0, 0, 0, 5] },
                      ...(image.alt ? [paragraph(image.alt, 'small')] : []),
                      ...Array.from(surface.children)
                        .filter((child) => child !== image)
                        .flatMap(convert),
                    ],
                  },
                  { width: 200, stack: children(legend), fontSize: 8.5 },
                ],
                columnGap: 14,
              },
            ],
            unbreakable: true,
          },
        ];
      }
      const parts = children(element);
      return compact ? [{ stack: parts, unbreakable: true }] : parts;
    }
    if (element.matches('figure') && element.querySelector('img') && !element.matches('.tile')) {
      const caption = element.querySelector('figcaption');
      const label = text(caption);
      const parts = children(element);
      const index = parts.findIndex(
        (part) => typeof part === 'object' && 'text' in part && part.text === wrap(label)
      );
      // Keep the loaded image and a bounded caption prefix together. Source links and any
      // remaining paragraphs retain their original order and may continue on the next page.
      if (index < 0 || (element.querySelector('img')?.alt.length || 0) > 400) return parts;
      const split = label.length > 500 ? label.lastIndexOf(' ', 280) : label.length;
      const cut = split > 0 ? split : 280;
      return [
        {
          stack: [...parts.slice(0, index), paragraph(label.slice(0, cut), 'small')],
          unbreakable: true,
        },
        ...(label.slice(cut).trim() ? [paragraph(label.slice(cut).trim(), 'small')] : []),
        ...parts.slice(index + 1),
      ];
    }
    if (element.matches('dl')) {
      const result: Content[] = [];
      const nodes = Array.from(element.children);
      for (let i = 0; i < nodes.length; i++) {
        const label = nodes[i]!;
        const value = nodes[i + 1];
        if (label.matches('dt') && value?.matches('dd') && text(value).length <= 500) {
          result.push({ stack: [...convert(label), ...convert(value)], unbreakable: true });
          i++;
        } else result.push(...convert(label));
      }
      return result;
    }
    if (element.matches('.value-list')) {
      const number = ++appendix;
      const label = text(element.querySelector('summary')) || 'Werte';
      const context = text(element.closest('[data-content-block]')?.querySelector('h2') || null);
      appendices.push(
        paragraph(`Anhang ${number}. ${context ? `${context} - ` : ''}${label}`, 'h2')
      );
      appendices.push(
        ...Array.from(element.children)
          .filter((child) => child.tagName !== 'SUMMARY')
          .flatMap(convert)
      );
      return [paragraph(`Vollständige Werte und Textangaben siehe Anhang ${number}.`, 'small')];
    }
    if (element instanceof HTMLTableElement) return table(element);
    if (element.matches('.legend-block')) {
      const entries = Array.from(element.querySelectorAll('li'));
      // Bound both count and label length. Long legends remain ordinary, fragmentable content.
      const compact =
        entries.length > 0 &&
        entries.length <= 8 &&
        entries.every((entry) => text(entry).length <= 90) &&
        text(element.querySelector('h4')).length <= 120;
      const content = children(element);
      return compact ? [{ stack: content, unbreakable: true }] : content;
    }
    if (element.matches('.bar')) {
      const entries = Array.from(element.querySelectorAll('.row'), (row) => ({
        name: text(row.querySelector('.name')),
        value: text(row.querySelector('.number-big')),
        fill: row.querySelector<HTMLElement>('.fill'),
      }));
      const measure = document.createElement('canvas').getContext('2d');
      const columnWidth = (field: 'name' | 'value', limit: number) =>
        entries.reduce((widest, entry) => {
          const label = entry[field];
          if (measure)
            measure.font =
              '10px ' +
              (textFont(label) === 'FiraSans' ? '"Fira Sans"' : 'Roboto') +
              ', sans-serif';
          const measured = measure?.measureText(label).width ?? label.length * 6;
          return Math.max(widest, Math.min(limit, Math.ceil(measured) + 6));
        }, 24);
      const nameWidth = columnWidth('name', 160);
      const valueWidth = columnWidth('value', 95);
      // pdfmake's noBorders table adds 4 pt on each side of both internal boundaries.
      const trackWidth = pageWidth - nameWidth - valueWidth - 16;
      const trackPosition = (percent?: string) =>
        (trackWidth * Math.max(0, Math.min(100, parseFloat(percent || '0') || 0))) / 100;
      const comparison = element.querySelector<HTMLElement>('.comparison');
      const zero = element.querySelector<HTMLElement>('.zero-axis');
      const marker = comparison?.style.left ? trackPosition(comparison.style.left) : null;
      const zeroPosition = zero?.style.left ? trackPosition(zero.style.left) : null;
      const rows = entries.map(({ name, value, fill }) => {
        const colour = pdfColour(fill?.style.backgroundColor, accent);
        const left = trackPosition(fill?.style.left);
        return [
          {
            text: wrap(name),
            font: textFont(name),
            margin: [0, 3, 0, 3],
          },
          {
            canvas: [
              { type: 'rect', x: 0, y: 5, w: trackWidth, h: 9, color: tokens.softSurface },
              {
                type: 'rect',
                x: left,
                y: 5,
                w: Math.min(trackPosition(fill?.style.width), trackWidth - left),
                h: 9,
                color: colour,
              },
              ...(zeroPosition === null
                ? []
                : [
                    {
                      type: 'line' as const,
                      x1: zeroPosition,
                      y1: 2,
                      x2: zeroPosition,
                      y2: 17,
                      lineColor: ink,
                      lineWidth: 0.6,
                    },
                  ]),
              ...(marker === null
                ? []
                : [
                    {
                      type: 'line' as const,
                      x1: marker,
                      y1: 2,
                      x2: marker,
                      y2: 17,
                      lineColor: pdfColour(comparison?.style.borderLeftColor, '#a5281b'),
                      lineWidth: 1,
                      dash: { length: 2, space: 2 },
                    },
                  ]),
            ],
          },
          {
            text: wrap(value),
            font: textFont(value),
            alignment: 'right',
            margin: [0, 3, 0, 3],
          },
        ] as TableCell[];
      });
      const comparisonLabel = text(element.querySelector('.comparison-text'));
      return [
        ...(comparisonLabel ? [paragraph(comparisonLabel, 'small')] : []),
        ...(rows.length
          ? [
              {
                table: { widths: [nameWidth, trackWidth, valueWidth], body: rows },
                layout: 'noBorders',
                margin: [0, 0, 0, 9],
              } as Content,
            ]
          : []),
      ];
    }
    if (element instanceof SVGSVGElement) {
      const svg = element.cloneNode(true) as SVGSVGElement;
      svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      svg
        .querySelectorAll('text')
        .forEach((node) => node.setAttribute('font-family', textFont(node.textContent || '')));
      return [
        {
          svg: new XMLSerializer().serializeToString(svg),
          fit: [pageWidth, 220],
          margin: [0, 2, 0, 9],
        },
        ...(element.getAttribute('aria-label')
          ? [paragraph(element.getAttribute('aria-label')!, 'small')]
          : []),
      ];
    }
    if (element instanceof HTMLImageElement) {
      const image = element.getAttribute('src') || '';
      return /^data:image\/(png|jpeg);base64,/i.test(image)
        ? [
            {
              image,
              fit: [pageWidth, element.matches('.snapshot-map') ? 205 : 285],
              margin: [0, 2, 0, 9],
            },
            ...(element.alt ? [paragraph(element.alt, 'small')] : []),
          ]
        : [
            paragraph(
              `Bild nicht übernommen. Textalternative: ${element.alt || 'nicht hinterlegt'}`,
              'warning'
            ),
          ];
    }
    if (element.matches('.value') && element.querySelector('.number-big')) {
      const number = text(element.querySelector('.number-big'));
      const unit = text(element.querySelector('.unit'));
      return [
        {
          text: [
            { text: number, fontSize: 19, bold: true },
            ...(unit ? [{ text: ` ${unit}`, fontSize: 10 }] : []),
          ],
          color: accent,
          margin: [0, 0, 0, 7],
        },
      ];
    }
    if (element.matches('h1,h2,h3,h4,summary,dt,figcaption')) {
      const style =
        element.matches('figcaption') && !element.closest('.tile')
          ? 'small'
          : element.tagName === 'H1'
            ? 'h1'
            : element.matches('h2,summary')
              ? 'h2'
              : 'h3';
      return text(element) ? [paragraph(text(element), style)] : [];
    }
    if (
      element.matches('p,dd,blockquote footer') ||
      (element.children.length === 0 && text(element))
    ) {
      const style = element.matches('.export-warning,.notice,.caveat')
        ? 'warning'
        : element.matches('.field')
          ? 'eyebrow'
          : element.matches('.value')
            ? 'metric'
            : element.matches('.reference,.byline,.report-note,.note')
              ? 'small'
              : undefined;
      return text(element) ? [paragraph(text(element), style)] : [];
    }
    if (element.matches('li') && !element.querySelector('dl')) {
      const swatch = element.querySelector<HTMLElement>('.field,.point');
      const colour = swatch?.style.backgroundColor && pdfColour(swatch.style.backgroundColor, ink);
      return colour
        ? [
            {
              columns: [
                { width: 16, canvas: [{ type: 'rect', x: 0, y: 2, w: 9, h: 9, color: colour }] },
                { width: '*', text: wrap(text(element)) },
              ],
              margin: [0, 0, 0, 5],
            },
          ]
        : [paragraph(text(element))];
    }
    return children(element);
  };

  const main = children(root);
  const content: Content[] = [
    ...main,
    ...(appendices.length
      ? [{ text: 'Anhang. Werte und Textangaben', style: 'h1' } as Content, ...appendices]
      : []),
  ];
  // Bind headings to the first data-bearing item, including the first row of a long table.
  // Individual rows and bounded captions remain together; long sections still paginate.
  type LayoutNode = {
    id?: string;
    style?: string;
    text?: unknown;
    stack?: LayoutNode[];
    columns?: LayoutNode[];
    table?: { body: LayoutNode[][]; headerRows?: number };
    image?: unknown;
    svg?: unknown;
    canvas?: unknown;
  };
  const targets = new Map<string, string>();
  let serial = 0;
  const identify = (node: LayoutNode): string => (node.id ||= `pdf-part-${++serial}`);
  const anchor = (node: LayoutNode): LayoutNode => {
    const first = node.table
      ? (node.table.body[node.table.headerRows || 0] || node.table.body[0])?.[0]
      : node.stack?.[0] || node.columns?.[0];
    return first && first !== node ? anchor(first) : node;
  };
  const link = (nodes: LayoutNode[]) => {
    nodes.forEach((node, index) => {
      if (['h1', 'h2', 'h3'].includes(node.style || '')) {
        const following: LayoutNode[] = [];
        for (const next of nodes.slice(index + 1)) {
          if (next.style === 'h1' || (next.style === 'h2' && node.style !== 'h1')) break;
          following.push(next);
          if (next.table || next.image || next.svg || next.stack || next.columns) break;
        }
        const target =
          following.find(
            (next) => next.table || next.image || next.svg || next.stack || next.columns
          ) || following.find((next) => !['h1', 'h2', 'h3'].includes(next.style || ''));
        if (target) targets.set(identify(node), identify(anchor(target)));
      }
      if (node.stack) link(node.stack);
      if (node.columns) link(node.columns);
      node.table?.body.forEach((row) =>
        row.forEach((cell) => {
          if (cell.stack) link(cell.stack);
        })
      );
    });
  };
  link(content as LayoutNode[]);
  const logo = root.querySelector<HTMLImageElement>('img[data-pdf-brand-logo]')?.src;
  const brand: Content = {
    columns: [
      ...(logo && /^data:image\/png;base64,/i.test(logo)
        ? [{ image: logo, fit: [70, 35] as [number, number], width: 78 }]
        : []),
      {
        width: '*',
        stack: [
          {
            text: design.name,
            font: textFont(design.name),
            bold: true,
            fontSize: 13,
            color: accent,
          },
          {
            text: design.subtitle,
            font: textFont(design.subtitle),
            fontSize: 8.5,
            color: tokens.mutedText,
          },
        ],
      },
    ],
    margin: [0, 0, 0, 12],
  };
  const applyFont = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(applyFont);
      return;
    }
    if (!value || typeof value !== 'object') return;
    const node = value as Record<string, unknown>;
    if (typeof node['text'] === 'string') node['font'] = textFont(node['text']);
    if (
      Array.isArray(node['text']) &&
      node['text'].some((part) =>
        typeof part === 'string'
          ? textFont(part) === 'Roboto'
          : part && typeof part.text === 'string' && textFont(part.text) === 'Roboto'
      )
    )
      node['font'] = 'Roboto';
    Object.values(node).forEach(applyFont);
  };
  applyFont(content);
  applyFont(brand);
  return {
    info: {
      title: text(root.querySelector('h1')) || 'KomMonitor Themenansicht',
      creator: 'KomMonitor Kompakt',
    },
    pageSize: 'A4',
    pageMargins: [48, 42, 48, 46],
    defaultStyle: { font, fontSize: 10, lineHeight: 1.25, color: ink },
    styles: {
      h1: { fontSize: 23, bold: true, color: ink, margin: [0, 3, 0, 12] },
      h2: { fontSize: 15, bold: true, color: accent, margin: [0, 16, 0, 8] },
      h3: { fontSize: 11, bold: true, margin: [0, 9, 0, 5] },
      eyebrow: { fontSize: 10, bold: true, color: accent },
      metric: { fontSize: 19, bold: true },
      small: { fontSize: 8.5, color: tokens.mutedText },
      warning: { color: ink, italics: true },
    },
    content: [
      brand,
      {
        canvas: [
          {
            type: 'line',
            x1: 0,
            y1: 0,
            x2: pageWidth,
            y2: 0,
            lineWidth: 2,
            lineColor: tokens.primary,
          },
        ],
        margin: [0, 0, 0, 12],
      },
      ...content,
    ],
    header: (page) =>
      page > 1
        ? {
            text: design.name,
            font: textFont(design.name),
            fontSize: 8,
            color: tokens.mutedText,
            margin: [48, 19, 48, 0],
          }
        : { text: '' },
    footer: (page, pages) => ({
      text: `${design.name}  |  ${page} / ${pages}`,
      font: textFont(design.name),
      alignment: 'right',
      fontSize: 8,
      color: tokens.mutedText,
      margin: [48, 12, 48, 0],
    }),
    pageBreakBefore: (node, following, next, previous) => {
      const target = node.id && targets.get(node.id);
      return (
        !!target &&
        previous.length > 0 &&
        !following.some((item) => item.id === target) &&
        next.some((item) => item.id === target)
      );
    },
  };
}

export async function renderPdf(
  snapshot: HTMLElement,
  design: InstallationDesign = installationDesign(undefined)
): Promise<Blob> {
  const [{ default: pdfMake }, { default: fonts }] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    import('pdfmake/build/vfs_fonts'),
  ]);
  // Since 0.2.15 the bundled VFS exports the file map directly; 0.2 typings use the old wrapper.
  const vfs = { ...(fonts as unknown as Record<string, string>) };
  const families: TFontDictionary = {
    Roboto: {
      normal: 'Roboto-Regular.ttf',
      bold: 'Roboto-Medium.ttf',
      italics: 'Roboto-Italic.ttf',
      bolditalics: 'Roboto-MediumItalic.ttf',
    },
  };
  if (design.font === 'humanist') {
    const loaded = await Promise.all(
      ['400', '700'].map(async (weight) => {
        const response = await fetch(
          new URL(`fonts/fira-sans-latin-${weight}.ttf`, document.baseURI),
          { credentials: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(5000) }
        );
        if (!response.ok) throw new Error('Die lokale PDF-Schrift konnte nicht geladen werden.');
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (bytes.length > 250000) throw new Error('Die lokale PDF-Schrift ist zu groß.');
        let binary = '';
        bytes.forEach((byte) => (binary += String.fromCharCode(byte)));
        return [`FiraSans-${weight}.ttf`, btoa(binary)] as const;
      })
    );
    loaded.forEach(([name, data]) => (vfs[name] = data));
    families['FiraSans'] = {
      normal: 'FiraSans-400.ttf',
      bold: 'FiraSans-700.ttf',
      italics: 'FiraSans-400.ttf',
      bolditalics: 'FiraSans-700.ttf',
    };
  }
  // getBlob in pdfmake 0.2 loses synchronous layout errors inside its URL-resolver Promise.
  // Our assets are already embedded. The synchronous stream API needs no URL resolver and
  // puts both layout exceptions and subsequent stream errors behind this rejection boundary.
  return new Promise((resolve, reject) => {
    const stream = pdfMake
      .createPdf(pdfDefinition(snapshot, design), undefined, families, vfs)
      .getStream();
    const chunks: BlobPart[] = [];
    const timeout = setTimeout(() => {
      reject(
        new Error('Die PDF-Datei konnte nicht vollständig erstellt werden. Bitte erneut versuchen.')
      );
      stream.destroy();
    }, 15000);
    stream.on('data', (chunk: Uint8Array) => chunks.push(new Uint8Array(chunk)));
    stream.on('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    stream.on('end', () => {
      clearTimeout(timeout);
      resolve(new Blob(chunks, { type: 'application/pdf' }));
    });
    try {
      stream.end();
    } catch (error) {
      clearTimeout(timeout);
      reject(error);
    }
  });
}
