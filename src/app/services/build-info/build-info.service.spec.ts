import { Build } from './build-info.service';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  provideZonelessChangeDetection,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

@Component({
  template: '{{ build.info?.revision ?? "nicht verfügbar" }}',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class MarkerHost {
  readonly build = inject(Build);
}

describe('Build marker', () => {
  it('updates a marker loaded after rendering without a zone or manual detection', async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    let finish!: (value: unknown) => void;
    global.fetch = jest.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    const fixture = TestBed.createComponent(MarkerHost);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('nicht verfügbar');
    const pending = TestBed.inject(Build).load();
    finish({
      ok: true,
      json: async () => ({
        revision: 'nachträglich geladen',
        sourceDigest: 'a'.repeat(64),
        workingTree: 'Test',
      }),
    });
    await pending;
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('nachträglich geladen');
  });

  it('finishes a hanging marker request without a confirmed build state', async () => {
    jest.useFakeTimers();
    try {
      global.fetch = jest.fn().mockImplementation(() => new Promise(() => {}));
      const build = new Build();
      let done = false;
      const pending = build.load().then(() => {
        done = true;
      });
      await jest.advanceTimersByTimeAsync(3000);
      expect(done).toBe(true);
      expect((global.fetch as jest.Mock).mock.calls[0][1].signal.aborted).toBe(true);
      expect(build.info).toBeNull();
      await pending;
    } finally {
      jest.useRealTimers();
    }
  });

  afterEach(() => jest.restoreAllMocks());
  it('uses the prepared marker from the application base', async () => {
    jest.spyOn(document, 'baseURI', 'get').mockReturnValue('https://example.test/kompakt/');
    const info = {
      revision: 'abc',
      sourceDigest: 'a'.repeat(64),
      workingTree: 'Mit lokalen Änderungen',
    };
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => info });
    const build = new Build();
    await build.load();
    expect(String((global.fetch as jest.Mock).mock.calls[0][0])).toBe(
      'https://example.test/kompakt/build-info.json'
    );
    expect(build.info).toEqual(info);
  });
  it('does not claim a confirmed build state for fallback HTML', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => {
        throw new SyntaxError('HTML');
      },
    });
    const build = new Build();
    await build.load();
    expect(build.info).toBeNull();
  });
  it('does not accept an incomplete marker', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({ revision: 'abc' }) });
    const build = new Build();
    await build.load();
    expect(build.info).toBeNull();
  });
});
