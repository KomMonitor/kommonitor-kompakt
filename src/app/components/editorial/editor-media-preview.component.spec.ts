import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { Media } from 'app/models/topic-view.models';
import { EditorMediaPreview } from './editor-media-preview.component';

describe('Deliberately loaded media preview', () => {
  let fixture: ComponentFixture<EditorMediaPreview>;
  let host: HTMLElement;
  const media: Media = {
    kind: 'image',
    source: 'https://example.test/image.png',
    caption: '',
    altText: 'Bildbeschreibung',
  };
  const render = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const load = async () => {
    host.querySelector('button')!.click();
    await render();
  };
  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [EditorMediaPreview] });
    fixture = TestBed.createComponent(EditorMediaPreview);
    host = fixture.nativeElement;
    fixture.componentRef.setInput('media', media);
    await render();
  });
  it('loads remote images only deliberately and requires a new action for each source change', async () => {
    expect(host.querySelector('img')).toBeNull();
    await load();
    expect(host.querySelector('img')?.getAttribute('src')).toBe(media.source);
    fixture.componentRef.setInput('media', { ...media, source: 'https://example.test/other.png' });
    await render();
    expect(host.querySelector('img')).toBeNull();
    fixture.componentRef.setInput('media', media);
    await render();
    expect(host.querySelector('img')).toBeNull();
    await load();
    expect(host.querySelector('img')).not.toBeNull();
  });
  it('shows local images immediately and removes an old error when replaced', async () => {
    fixture.componentRef.setInput('localImage', 'blob:first');
    await render();
    expect(host.querySelector('img')?.getAttribute('src')).toBe('blob:first');
    host.querySelector('img')!.dispatchEvent(new Event('error'));
    await render();
    expect(host.querySelector('[role="status"]')).not.toBeNull();
    fixture.componentRef.setInput('localImage', 'blob:second');
    await render();
    expect(host.querySelector('[role="status"]')).toBeNull();
    expect(host.querySelector('img')?.getAttribute('src')).toBe('blob:second');
  });
  it('deliberately loads videos with controls and validated captions', async () => {
    fixture.componentRef.setInput('media', {
      ...media,
      kind: 'video',
      source: 'https://example.test/video.mp4',
      captionsFile: '/captions.vtt',
    });
    await render();
    expect(host.querySelector('video, track')).toBeNull();
    await load();
    expect(host.querySelector('video')?.hasAttribute('controls')).toBe(true);
    expect(host.querySelector('track')?.getAttribute('src')).toBe('/captions.vtt');
  });
  it('isolates external pages and provides the source link as an escape hatch', async () => {
    fixture.componentRef.setInput('media', {
      ...media,
      kind: 'external',
      source: 'https://example.test/page',
    });
    await render();
    expect(host.querySelector('iframe')).toBeNull();
    await load();
    const frame = host.querySelector('iframe')!;
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
    expect(frame.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(host.querySelector('a')?.getAttribute('rel')).toBe('noopener noreferrer');
  });
  it.each(['javascript:alert(1)', 'data:text/html,unsafe', 'http://user:password@example.test'])(
    'does not create a loadable preview for invalid source %s',
    async (source) => {
      fixture.componentRef.setInput('media', { ...media, kind: 'external', source });
      await render();
      expect(host.querySelector('button, a, iframe, img, video')).toBeNull();
    }
  );
});
