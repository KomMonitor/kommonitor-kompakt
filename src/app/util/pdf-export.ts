import { mapImage } from './image-export';
import type { InstallationDesign } from 'app/services/env-config/installation-design';

const changed = 'Die Darstellung wurde geändert. Bitte die PDF erneut vorbereiten.';

/** Captures selected DOM content and loaded media without fetching source URLs. */
export async function capturePdfSnapshot(
  root: HTMLElement,
  current: () => boolean,
  notes: readonly string[] = [],
  design?: InstallationDesign
): Promise<HTMLElement> {
  const pairs: { original: Element; copy: Element }[] = [];
  // cloneNode(true) can activate image loading even in a detached subtree. Construct media
  // without source attributes first so cache settings cannot cause a protected URL reload.
  const copyNode = (node: Node): Node | null => {
    if (!(node instanceof Element)) return node.cloneNode(false);
    if (
      node.matches(
        'app-info-hint, .sort-choice, app-pdf-export, app-image-export, [data-timeseries-interaction], script, style, link, iframe, source, track, image, use, foreignObject'
      )
    )
      return null;
    const copy =
      node instanceof HTMLImageElement || node instanceof HTMLVideoElement
        ? document.createElement(node.tagName.toLowerCase())
        : (node.cloneNode(false) as Element);
    for (const attr of Array.from(node.attributes)) {
      if (
        !['src', 'srcset', 'poster', 'background'].includes(attr.name) &&
        !attr.name.startsWith('on')
      )
        copy.setAttribute(attr.name, attr.value);
    }
    pairs.push({ original: node, copy });
    for (const child of Array.from(node.childNodes)) {
      const copied = copyNode(child);
      if (copied) copy.append(copied);
    }
    return copy;
  };
  const clone = copyNode(root) as HTMLElement;
  const assertCurrent = () => {
    if (!current()) throw new Error(changed);
  };
  assertCurrent();

  if (design?.logo) {
    const logo =
      root.querySelector<HTMLImageElement>('img[data-organization-logo]') ||
      root.ownerDocument.querySelector<HTMLImageElement>('img[data-installation-logo]');
    if (
      logo?.complete &&
      logo.naturalWidth &&
      logo.naturalHeight &&
      logo.naturalWidth * logo.naturalHeight <= 1_048_576
    ) {
      try {
        const address = new URL(logo.currentSrc || logo.src, document.baseURI);
        const expected = [design.logo, 'kommonitor-logo.png'].map(
          (path) => new URL(path, document.baseURI).href
        );
        if (
          (address.origin === location.origin ||
            design.logo.startsWith('data:image/png;base64,')) &&
          expected.includes(address.href)
        ) {
          const canvas = document.createElement('canvas');
          canvas.width = logo.naturalWidth;
          canvas.height = logo.naturalHeight;
          const context = canvas.getContext('2d');
          if (context) {
            context.drawImage(logo, 0, 0);
            const captured = document.createElement('img');
            captured.src = canvas.toDataURL('image/png');
            captured.dataset['pdfBrandLogo'] = '';
            captured.alt = '';
            clone.prepend(captured);
          }
        }
      } catch {
        // Branding text remains available if the already loaded logo cannot be captured.
      }
    }
  }

  clone.querySelector('.organization-brand')?.remove();

  for (const { original, copy } of pairs) {
    // Keep SVG drawing attributes and the existing bar/legend colours, not screen dimensions.
    copy.removeAttribute('style');
    if (original instanceof SVGElement) {
      const style = getComputedStyle(original);
      for (const key of [
        'fill',
        'fill-opacity',
        'stroke',
        'stroke-opacity',
        'stroke-width',
        'stroke-dasharray',
        'font-size',
        'font-weight',
        'opacity',
        'text-anchor',
      ])
        (copy as SVGElement).style.setProperty(key, style.getPropertyValue(key));
    }
    if (original.matches('.fill, .field, .point, .comparison, .zero-axis')) {
      const style = getComputedStyle(original);
      (copy as HTMLElement).style.backgroundColor = style.backgroundColor;
      if (original.matches('.fill'))
        (copy as HTMLElement).style.width = (original as HTMLElement).style.width;
      if (original.matches('.fill, .comparison, .zero-axis'))
        (copy as HTMLElement).style.left = (original as HTMLElement).style.left;
      if (original.matches('.comparison')) {
        (copy as HTMLElement).style.borderLeftColor = style.borderLeftColor;
      }
    }
    if (original instanceof HTMLInputElement) {
      const label = copy.closest('label');
      if (label && !original.checked) label.remove();
      copy.remove();
    }
    if (original instanceof HTMLDetailsElement) {
      // Keep metadata and value tables as report content.
      if (original.closest('.data-basis') || original.classList.contains('value-list'))
        copy.setAttribute('open', '');
      else if (!original.open) copy.replaceChildren(copy.querySelector('summary')!);
    }
  }

  // Remove live widgets before serializing, including hidden sources and controls inside Leaflet.
  for (const button of clone.querySelectorAll('th > button.column-sort')) {
    button.querySelectorAll('[aria-hidden="true"]').forEach((icon) => icon.remove());
    button.replaceWith(button.textContent?.trim() ?? '');
  }
  clone
    .querySelectorAll(
      'app-info-hint, .sort-choice, app-pdf-export, app-image-export, button, script, style, link, iframe, source, track, .visually-hidden, .indicator-choice, app-map-choices'
    )
    .forEach((node) => node.remove());

  for (const { original, copy } of pairs) {
    if (!clone.contains(copy)) continue;
    if (original.matches('app-map .surface')) {
      try {
        const canvas = await mapImage(original as HTMLElement, current);
        assertCurrent();
        const image = document.createElement('img');
        image.src = canvas.toDataURL('image/png');
        image.alt = original.getAttribute('aria-label') || 'Kartenausschnitt';
        image.className = 'snapshot-map';
        const attribution = document.createElement('p');
        attribution.textContent =
          'Kartenhintergrund © OpenStreetMap. Dargestellt ist der aktuelle Kartenausschnitt.';
        copy.replaceChildren(image, attribution);
      } catch (error) {
        assertCurrent();
        copy.replaceChildren(
          message(
            `Karte nicht übernommen. ${error instanceof Error ? error.message : 'Die Kartenaufnahme ist fehlgeschlagen.'}`
          )
        );
      }
    } else if (original instanceof HTMLImageElement && !original.closest('app-map .surface')) {
      try {
        if (!original.complete || !original.naturalWidth) throw new Error();
        // Drawing an already loaded element makes no HTTP request, including for protected media.
        if (original.naturalWidth * original.naturalHeight > 16_000_000) throw new Error();
        const canvas = document.createElement('canvas');
        canvas.width = original.naturalWidth;
        canvas.height = original.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error();
        ctx.drawImage(original, 0, 0);
        copy.setAttribute('src', canvas.toDataURL('image/png'));
        copy.removeAttribute('srcset');
        copy.removeAttribute('loading');
      } catch {
        copy.replaceWith(
          message(
            `Bild nicht übernommen. Es ist nicht vollständig geladen, zu groß oder der Browser erlaubt keine lokale Aufnahme (CORS). Textalternative: ${original.alt || 'nicht hinterlegt'}`
          )
        );
      }
    } else if (original instanceof HTMLVideoElement) {
      copy.replaceWith(
        message(
          'Video wird in der PDF nicht wiedergegeben. Die Textalternative und die Quelle stehen darunter.'
        )
      );
    }
  }
  assertCurrent();
  clone.querySelectorAll('app-map .map').forEach((map) => {
    const heading = map.querySelector('h3');
    const reference = map.querySelector('.reference');
    const surface = map.querySelector('.surface');
    if (!heading || !reference || !surface) return;
    const figure = document.createElement('div');
    figure.className = 'map-figure';
    heading.before(figure);
    figure.append(heading, reference, surface);
    const legend = map.querySelector('.map-legend-group');
    const entries = Array.from(legend?.querySelectorAll('li') ?? []);
    if (
      legend &&
      entries.length > 0 &&
      entries.length <= 8 &&
      entries.every((item) => (item.textContent?.length ?? 0) <= 120)
    )
      figure.append(legend);
  });
  clone.querySelectorAll('.standorte').forEach((legend) => {
    const heading = legend.querySelector('h4');
    if (heading) heading.textContent = 'Eingeblendete Standorte';
    legend.querySelectorAll('li').forEach((item) => {
      if (!item.textContent?.trim()) item.remove();
    });
    if (!legend.querySelector('li')) {
      const note = document.createElement('p');
      note.textContent = 'Keine zusätzlichen Standorte eingeblendet.';
      legend.append(note);
    }
  });
  // Nothing executable or remotely embedded may survive the snapshot boundary.
  clone.querySelectorAll('*').forEach((node) => {
    for (const attr of Array.from(node.attributes)) {
      if (attr.name.startsWith('on') || ['srcset', 'poster', 'background'].includes(attr.name))
        node.removeAttribute(attr.name);
    }
    if (node instanceof SVGElement && node.matches('image, use, foreignObject')) node.remove();
  });
  clone.querySelectorAll('a[href]').forEach((link) => {
    const address = link.getAttribute('href') || '';
    if (/^https?:\/\//i.test(address)) link.append(document.createTextNode(` (${address})`));
    else link.removeAttribute('href');
  });
  const reportNote = document.createElement('p');
  reportNote.className = 'report-note';
  reportNote.textContent =
    'Lokale Ausgabe der aktuellen Themenansicht. Enthalten sind die eingeblendeten Inhaltsblöcke und die geladenen Werte, ergänzt um Datengrundlage und Metadaten. Eine begrenzte Gebietsauswahl bleibt begrenzt. Das Prüfdatum ist der redaktionelle Prüfstand und keine neue fachliche Freigabe.';
  clone.append(reportNote);
  notes.forEach((note) => reportNote.after(message(note)));
  return clone;
}

function message(text: string): HTMLParagraphElement {
  const p = document.createElement('p');
  p.className = 'export-warning';
  p.textContent = text;
  return p;
}

/** The renderer and embedded fonts are loaded only for an explicit export. */
export async function createPdf(
  root: HTMLElement,
  current: () => boolean,
  notes: readonly string[] = [],
  design?: InstallationDesign
): Promise<Blob> {
  const snapshot = await capturePdfSnapshot(root, current, notes, design);
  const { renderPdf } = await import('./pdf-document');
  if (!current()) throw new Error(changed);
  const blob = await renderPdf(snapshot, design);
  if (!current()) throw new Error(changed);
  return blob;
}

/** Called only after the component's final stale-state check. */
export function downloadPdf(blob: Blob, title: string): void {
  if (blob.type !== 'application/pdf' || blob.size === 0)
    throw new Error('Die PDF-Datei konnte nicht erstellt werden. Bitte erneut versuchen.');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const name = title
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N} -]/gu, '')
    .trim()
    .slice(0, 90);
  link.download = `kommonitor-${name || 'themenansicht'}.pdf`;
  try {
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
