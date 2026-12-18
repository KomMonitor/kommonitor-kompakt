import { TestBed } from '@angular/core/testing';
import type { Media } from 'app/models/topic-view.models';
import { TopicMedia } from './topic-media.component';

describe('Accessible URL media', () => {
  const video: Media = {
    kind: 'video',
    source: '/test/video.webm',
    captionsFile: '/test/de.vtt',
    caption: 'Erklärfilm zur Ansicht',
    altText: 'Die Karte zeigt die Verteilung.\nDanach folgt der Vergleich.',
  };
  function setup(media: Media = video) {
    const fixture = TestBed.createComponent(TopicMedia);
    const set = (value: Media) => {
      fixture.componentRef.setInput('media', value);
      fixture.detectChanges();
    };
    set(media);
    return { fixture, host: fixture.nativeElement as HTMLElement, set };
  }

  it('shows native controls, WebVTT, a caption, the source, and real alternative text', () => {
    const { host } = setup();
    const player = host.querySelector('video')!;
    expect(player.controls).toBe(true);
    expect(player.autoplay).toBe(false);
    expect(player.getAttribute('src')).toBe(video.source);
    const track = player.querySelector('track')!;
    expect(track.getAttribute('src')).toBe(video.captionsFile);
    expect(track.kind).toBe('captions');
    expect(track.default).toBe(true);
    expect(host.querySelector('figcaption')?.textContent).toBe(video.caption);
    expect(host.querySelector('.text-alternative p')?.textContent).toBe(video.altText);
    expect(host.querySelector('a')?.getAttribute('href')).toBe(video.source);
  });

  it('reports file errors and resets player and subtitle errors after a URL change', () => {
    const { host, fixture, set } = setup();
    const old = host.querySelector('video')!;
    old.dispatchEvent(new Event('error'));
    host.querySelector('track')!.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(host.textContent).toContain('nicht abgespielt');
    expect(host.textContent).toContain('Untertitel sind nicht verfügbar');
    expect(host.textContent).toContain(video.altText);
    set({ ...video, source: '/test/second.webm', captionsFile: '/test/second.vtt' });
    expect(host.querySelector('video')).not.toBe(old);
    expect(host.querySelectorAll('[role="status"]')).toHaveLength(0);
    expect(host.querySelector('track')?.getAttribute('src')).toBe('/test/second.vtt');
  });

  it('keeps the active player during text-only changes', () => {
    const { host, set } = setup();
    const old = host.querySelector('video');
    set({ ...video, caption: 'Neue Beschriftung' });
    expect(host.querySelector('video')).toBe(old);
    expect(host.querySelector('figcaption')?.textContent).toBe('Neue Beschriftung');
  });

  it.each([undefined, 'javascript:alert(1)'])(
    'shows missing or unsafe captions %s',
    (captionsFile) => {
      const { host } = setup({ ...video, captionsFile });
      expect(host.querySelector('track')).toBeNull();
      expect(host.textContent).toContain('Untertitel sind nicht verfügbar');
    }
  );

  it.each(['video', 'image', 'external'] as const)(
    'does not load or link an unsafe source for %s',
    (kind) => {
      const { host } = setup({ ...video, kind, source: 'javascript:alert(1)' });
      expect(host.querySelector('video,img,track,a,iframe,script')).toBeNull();
      expect(host.textContent).toContain('Medienadresse ist ungültig');
    }
  );

  it('keeps external HTML text as text and loads only after an explicit link', () => {
    const html = '<script>alert(1)</script><iframe src="/secret"></iframe>';
    const { host } = setup({
      ...video,
      kind: 'external',
      source: 'https://example.org/article',
      altText: html,
    });
    expect(host.querySelector('iframe,script,video,img')).toBeNull();
    expect(host.querySelector('.text-alternative p')?.textContent).toBe(html);
    const link = host.querySelector('a')!;
    expect(link.target).toBe('_blank');
    expect(link.rel).toContain('noopener');
    expect(link.textContent).toContain('neuem Fenster');
  });

  it('shows a prepared background without an empty network request', () => {
    const { host } = setup({ ...video, source: '' });
    expect(host.querySelector('video,img,a,track')).toBeNull();
    expect(host.textContent).toContain('noch keine Medienadresse');
    expect(host.textContent).toContain(video.altText);
  });

  it('handles image errors with a visible alternative and recovers with a new source', () => {
    const { host, fixture, set } = setup({ ...video, kind: 'image' });
    expect(host.querySelector('img')?.alt).toBe(video.altText);
    host.querySelector('img')!.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(host.querySelector('img')).toBeNull();
    expect(host.textContent).toContain('Bild kann nicht geladen');
    expect(host.textContent).toContain(video.altText);
    set({ ...video, kind: 'image', source: '/test/replacement.png' });
    expect(host.querySelector('img')).not.toBeNull();
    expect(host.textContent).not.toContain('Bild kann nicht geladen');
  });
});
