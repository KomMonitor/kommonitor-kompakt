import { FormControl, Validators } from '@angular/forms';
import type { Media, TopicView } from 'app/models/topic-view.models';
import { PLACEHOLDERS } from 'app/components/editorial/placeholders';
import { mediaUrl } from 'app/util/media-url';

/**
 * Lists issues that block publication.
 *
 * This pure function lets tests check the rules without a UI.
 * Drafts can be saved at any time.
 */
export interface EditorProblem {
  field: string;
  step: number;
  message: string;
}

export function editorProblems(a: TopicView): EditorProblem[] {
  const m: EditorProblem[] = [];
  const add = (field: string, step: number, message: string) => m.push({ field, step, message });

  if (!a.topicField.trim()) add('themenfeldAuswahl', 0, 'Bitte wählen Sie ein Themenfeld aus.');
  if (!a.question.trim()) add('frage', 0, 'Die Frage fehlt. Sie ist die Überschrift der Ansicht.');
  if (!a.teaser.trim())
    add('anriss', 0, 'Die Kurzbeschreibung fehlt. Sie steht auf der Kachel in der Übersicht.');
  if (!a.leadIndicator) add('leit', 1, 'Es ist kein Indikator gewählt.');
  if (!a.spatialLevel)
    add('raumebene', 1, 'Es ist keine Raumebene gewählt. Die Zahlen hängen daran.');
  if (!a.keyStatement.trim()) add('kernaussage', 1, 'Die Kernaussage fehlt.');
  // Both classification values default to zero, which remains valid.
  const startBounds = a.thresholds?.lowerBound === 0 && a.thresholds.upperBound === 0;
  if (a.thresholds && !startBounds && a.thresholds.lowerBound >= a.thresholds.upperBound)
    add('unten', 1, 'Die untere Grenze muss kleiner als die obere Grenze sein.');
  if (!a.owner.trim()) add('verantwortlich', 4, 'Es ist keine verantwortliche Stelle genannt.');
  if (a.ownerMail.trim() && Validators.email(new FormControl(a.ownerMail.trim())))
    add('mail', 4, 'Geben Sie eine gültige E-Mail-Adresse an, zum Beispiel name@organisation.de.');

  const unknown = (a.keyStatement.match(/\{[a-zA-ZäöüÄÖÜ]+\}/g) ?? []).filter(
    (p) => !PLACEHOLDERS.some((x) => x.mark === p)
  );
  if (unknown.length) {
    add('kernaussage', 1, `Unbekannte Platzhalter: ${[...new Set(unknown)].join(', ')}`);
  }

  m.push(...mediaProblems(a.media));

  return m;
}

/** Shared media rules for publication and the pending media form. */
export function mediaProblems(
  media: Media | null | undefined,
  options: { requireSource?: boolean; hasFile?: boolean } = {}
): EditorProblem[] {
  const m: EditorProblem[] = [];
  const add = (field: string, step: number, message: string) => m.push({ field, step, message });
  if (media && options.requireSource && !options.hasFile && !media.media && !media.source?.trim()) {
    add('quelle', 2, 'Geben Sie eine Medienadresse an oder wählen Sie eine Bilddatei.');
  }
  // WCAG 2.1 criterion 1.1.1 requires a text alternative for images.
  if (media) {
    if (media.source && !mediaUrl(media.source)) {
      add(
        'quelle',
        2,
        'Die Medienadresse ist ungültig. HTTP, HTTPS oder einen relativen Dateipfad verwenden.'
      );
    }
    const kind = media.kind ?? 'image';
    if (kind === 'video' && media.captionsFile && !mediaUrl(media.captionsFile)) {
      add(
        'untertitel',
        2,
        'Die Untertiteladresse ist ungültig. Eine WebVTT-Datei über HTTP, HTTPS oder einen relativen Dateipfad angeben.'
      );
    }
    const wort = kind === 'video' ? 'Video' : kind === 'external' ? 'externen Inhalt' : 'Bild';
    if (!media.altText.trim()) {
      add(
        'textalternative',
        2,
        `Dem ${wort} fehlt die Textalternative. Ohne sie ist er für Vorlesesoftware leer.`
      );
    }
    if (!media.caption.trim()) {
      add('bildunterschrift', 2, `Dem ${wort} fehlt die Beschriftung.`);
    }
    // WCAG 2.1 criterion 1.2.2 requires captions for prerecorded videos with audio.
    // Missing captions block publication.
    if (kind === 'video' && media.source?.trim() && !media.captionsFile?.trim()) {
      add('untertitel', 2, 'Dem Video fehlt die Untertiteldatei. WCAG 2.1 verlangt sie bei Ton.');
    }
  }

  return m;
}
