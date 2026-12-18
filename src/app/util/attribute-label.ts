/** Make dataset field keys readable while retaining acronyms such as PLZ. */
export function attributeLabel(key: string): string {
  const trimmed = key.trim();
  if (trimmed === 'anzahl_plaetze') return 'Anzahl Plätze';
  const words = trimmed
    .replace(/[_-]+/g, ' ')
    .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
    .replace(/([\p{Ll}\d])(\p{Lu})/gu, '$1 $2')
    .trim();
  return words.charAt(0).toLocaleUpperCase('de') + words.slice(1);
}
