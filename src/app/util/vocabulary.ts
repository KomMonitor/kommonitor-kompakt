/**
 * Derives editorial vocabulary from installation data: age cohorts, life situations
 * and topic fields. The functions are pure and were checked against Essen's public
 * instance and the reference instance on 8 October 2026.
 */
import type { Topic } from 'app/models/domain.models';

/** Flattens the tree, including child nodes. */
function flach(topics: readonly Topic[]): Topic[] {
  return topics.flatMap((t) => [t, ...flach(t.children)]);
}

function geordnet(werte: readonly string[]): string[] {
  return [...new Set(werte.map((w) => w.trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'de')
  );
}

/**
 * Reads age cohorts from the topic tree. Essen groups them under
 * "Bevölkerung" / "Altersstruktur": under 18, 18 to under 65, and 65 or older.
 * A sibling folder for dependency ratios has no age limit and is ignored.
 * Indicator names would yield 27 finer bands, beyond the city's intended grouping.
 */
export function cohortsFrom(topics: readonly Topic[]): string[] {
  return geordnet(
    flach(topics)
      .filter((t) => t.name.toLowerCase() === 'altersstruktur')
      .flatMap((t) => t.children.map((k) => k.name))
      // An age limit contains a number. The sibling folder for dependency ratios has none.
      // "Bevölkerung 65 oder älter" shows why wording such as "bis" or "Jahre" is optional.
      .filter((n) => /\d/.test(n))
  );
}

/**
 * Reads life situations from georesource name prefixes. In Essen, the same terms
 * also appear under "Soziale Einrichtungen" in the topic tree. Name prefixes work
 * in both the public and reference instances, yielding six and three terms respectively.
 */
export function lifeSituationsFrom(georesourceNames: readonly string[]): string[] {
  // Require a separator so standalone facility names such as "Hospize" are ignored.
  return geordnet(georesourceNames.filter((n) => n.includes(' - ')).map((n) => n.split(' - ')[0]!));
}

/**
 * Reads topic fields from focus topics, which group indicators across subject areas.
 * Essen's topic on participation opportunities for children and young people combines
 * population, benefits, education and health. Without the focus branch, editors define
 * their own topic fields.
 */
export function focusTopicsFrom(topics: readonly Topic[]): string[] {
  return geordnet(
    flach(topics)
      .filter((t) => t.name.toLowerCase() === 'fokusthemen')
      .flatMap((t) => t.children.map((k) => k.name))
  );
}
