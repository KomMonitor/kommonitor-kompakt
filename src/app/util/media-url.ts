/** Shared boundary for editorial input and rendered media, without fetching a URL. */
export function mediaUrl(value: string | undefined): string | null {
  // eslint-disable-next-line no-control-regex -- Controls are deliberately rejected at the URL boundary.
  if (!value || /[\u0000-\u0020\u007f-\u009f<>"'`\\]/.test(value)) return null;
  // Encoded controls and backslashes must not be normalized into a different address.
  if (/%(?:0[0-9a-f]|1[0-9a-f]|20|7f|5c)/i.test(value) || value.startsWith('//')) return null;
  const scheme = /^[a-z][a-z0-9+.-]*:/i.test(value);
  if (scheme && !/^https?:\/\//i.test(value)) return null;
  if (!scheme && !/^(?:\.?\.?\/|[a-z0-9_-])/i.test(value)) return null;
  try {
    const url = new URL(value, 'https://media.invalid/');
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    return value;
  } catch {
    return null;
  }
}
