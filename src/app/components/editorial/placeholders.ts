/** Editor labels for the shared, data-backed placeholder resolver. */
import type { Dataset } from 'app/models/domain.models';
import { factsFrom, placeholderValues, statementDifferenceUnit } from 'app/util/facts';

export interface Placeholder {
  mark: string;
  label: string;
  explanation: string;
}

export interface AvailablePlaceholder extends Placeholder {
  value: string;
  displayValue: string;
}

export const PLACEHOLDERS: readonly Placeholder[] = [
  { mark: '{raumebene}', label: 'Raumebene', explanation: 'Name der gewählten Raumebene' },
  {
    mark: '{jahr}',
    label: 'Datenstand',
    explanation: 'Gewähltes, tatsächlich verfügbares Datenjahr',
  },
  {
    mark: '{mittel}',
    label: 'Mittelwert',
    explanation:
      'Ungewichteter Mittelwert der Gebiete mit gültigem Wert, kein Gesamtwert der Kommune',
  },
  { mark: '{einheit}', label: 'Einheit', explanation: 'Gelieferte Einheit des Hauptindikators' },
  {
    mark: '{hoechster}',
    label: 'Gebiet mit Höchstwert',
    explanation:
      'Ein Gebiet mit dem höchsten Wert. Bei Gleichstand können mehrere Gebiete diesen Wert haben.',
  },
  {
    mark: '{hoechsterWert}',
    label: 'Höchster Wert',
    explanation: 'Höchster gültiger Gebietswert im gewählten Jahr',
  },
  {
    mark: '{niedrigster}',
    label: 'Gebiet mit Tiefstwert',
    explanation:
      'Ein Gebiet mit dem niedrigsten Wert. Bei Gleichstand können mehrere Gebiete diesen Wert haben.',
  },
  {
    mark: '{niedrigsterWert}',
    label: 'Niedrigster Wert',
    explanation: 'Niedrigster gültiger Gebietswert im gewählten Jahr',
  },
  {
    mark: '{spannweite}',
    label: 'Spannweite',
    explanation: 'Abstand zwischen höchstem und niedrigstem gültigen Gebietswert',
  },
  {
    mark: '{gebiete}',
    label: 'Gebiete',
    explanation: 'Anzahl der Gebiete im geladenen Datensatz, einschließlich Gebieten ohne Wert',
  },
  {
    mark: '{seit}',
    label: 'Vergleichsjahr',
    explanation: 'Frühestes früheres Jahr mit genau derselben Menge gültiger Gebiete',
  },
  {
    mark: '{veraenderung}',
    label: 'Änderung',
    explanation:
      'Absoluter Betrag der Differenz zweier ungewichteter Gebietsmittelwerte über dieselben gültigen Gebiete',
  },
  {
    mark: '{veraenderungsEinheit}',
    label: 'Änderungseinheit',
    explanation: 'Bei Prozentangaben Prozentpunkte, sonst die gelieferte Indikatoreinheit',
  },
  {
    mark: '{richtung}',
    label: 'Richtung',
    explanation: 'Gestiegen, gesunken oder unverändert anhand der tatsächlichen Differenz',
  },
  {
    mark: '{stufen}',
    label: 'Stufenverteilung',
    explanation: 'Gelieferte Stufennamen mit Anzahl zugeordneter Gebiete im gewählten Jahr',
  },
  {
    mark: '{ersteStufe}',
    label: 'Erste Stufe',
    explanation: 'Erste Stufe in der gelieferten Reihenfolge',
  },
  {
    mark: '{ersteStufeAnzahl}',
    label: 'Anzahl erste Stufe',
    explanation: 'Anzahl zugeordneter Gebiete in der ersten Stufe',
  },
  {
    mark: '{letzteStufe}',
    label: 'Letzte Stufe',
    explanation: 'Letzte Stufe in der gelieferten Reihenfolge',
  },
  {
    mark: '{letzteStufeAnzahl}',
    label: 'Anzahl letzte Stufe',
    explanation: 'Anzahl zugeordneter Gebiete in der letzten Stufe',
  },
  {
    mark: '{haeufigsteStufe}',
    label: 'Häufigste Stufe',
    explanation: 'Eine Stufe mit der höchsten Gebietsanzahl, Gleichstände sind möglich',
  },
  {
    mark: '{haeufigsteStufeAnzahl}',
    label: 'Anzahl häufigste Stufe',
    explanation: 'Höchste Gebietsanzahl einer gelieferten Stufe',
  },
];

/** No demo values and no outdated editorial threshold in the insertion choices. */
export function availablePlaceholders(
  dataset: Dataset,
  year: number
): readonly AvailablePlaceholder[] {
  const values = placeholderValues(dataset, factsFrom(dataset, year));
  return PLACEHOLDERS.flatMap((placeholder) => {
    const name = placeholder.mark.slice(1, -1) as keyof typeof values;
    const value = values[name];
    if (value === null || !value.trim()) return [];
    let displayValue = value;
    if (['mittel', 'hoechsterWert', 'niedrigsterWert'].includes(name))
      displayValue = `${value} ${values.einheit ?? ''}`.trim();
    else if (['veraenderung', 'spannweite'].includes(name))
      displayValue = `${value} ${statementDifferenceUnit(dataset.indicator.unit)}`.trim();
    else if (
      ['gebiete', 'ersteStufeAnzahl', 'letzteStufeAnzahl', 'haeufigsteStufeAnzahl'].includes(name)
    )
      displayValue = `${value} ${value === '1' ? 'Gebiet' : 'Gebiete'}`;
    else if (name === 'jahr') displayValue = `Datenjahr ${value}`;
    else if (name === 'seit') displayValue = `seit ${value}`;
    return [{ ...placeholder, value, displayValue }];
  });
}

/** Only a new, untouched draft may use this data-supported starting sentence. */
export function initialStatementExample(choices: readonly AvailablePlaceholder[]): string {
  const has = (mark: string) => choices.some((choice) => choice.mark === mark);
  if (has('{mittel}'))
    return `Der ungewichtete Mittelwert der Gebiete beträgt {mittel}${has('{einheit}') ? ' {einheit}' : ''}.`;
  if (has('{stufen}')) return 'Die Gebietsanzahl je gelieferter Stufe beträgt {stufen}.';
  return '';
}
