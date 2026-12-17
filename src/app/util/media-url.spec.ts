import { mediaUrl } from './media-url';

describe('Geeignete Medienadressen', () => {
  it.each([
    'https://example.org/video.webm?version=2#start',
    'http://localhost:4200/video.mp4',
    '/assets/video.webm',
    './assets/captions.vtt',
    '../media/bild.png',
    'assets/video.webm',
  ])('erhält geeignete Adresse %s', (value) => {
    expect(mediaUrl(value)).toBe(value);
  });

  it.each([
    undefined,
    '',
    ' ',
    ' https://example.org/a',
    'https://example.org/a b',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///C:/video.mp4',
    'blob:https://example.org/id',
    'ftp://example.org/a',
    '//example.org/a',
    '\\example.org\\a',
    'https:example.org/a',
    '<iframe src="https://example.org"></iframe>',
    'https://example.org/\nvideo',
    'java\tscript:alert(1)',
    'https://example.org/%0avideo',
    'https://example.org/%5cvideo',
    'https://user:pass@example.org/video',
    'https://',
    '?redirect=other',
    '#fragment',
  ])('verwirft ungeeignete Adresse %s', (value) => {
    expect(mediaUrl(value)).toBeNull();
  });
});
