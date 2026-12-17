import { signal } from '@angular/core';
import { Auth } from 'app/services/auth/auth.service';
import { TestBed } from '@angular/core/testing';
import { CENTRAL_MEDIA_CLIENT } from 'app/services/view-store/editorial-media-client';
import { CentralImage } from './central-image.component';

describe('Central image lifecycle', () => {
  const reference = {
    kind: 'central' as const,
    mediaId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    contentType: 'image/png',
  };
  const blob = new Blob(['png'], { type: 'image/png' });
  let load: jest.Mock;
  beforeEach(() => {
    load = jest.fn().mockResolvedValue(blob);
    URL.createObjectURL = jest.fn(() => 'blob:loaded');
    URL.revokeObjectURL = jest.fn();
    TestBed.configureTestingModule({
      providers: [{ provide: CENTRAL_MEDIA_CLIENT, useValue: { load } }],
    });
  });
  const create = () => {
    const fixture = TestBed.createComponent(CentralImage);
    fixture.componentRef.setInput('reference', reference);
    fixture.componentRef.setInput('viewId', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    fixture.componentRef.setInput('altText', 'Synthetische Bildalternative');
    return fixture;
  };
  it('widerruft Bild-URLs und verwirft verspätete Bytes nach Gruppenwechsel', async () => {
    const epoch = signal(0);
    TestBed.configureTestingModule({
      providers: [{ provide: Auth, useValue: { accessEpoch: epoch } }],
    });
    const fixture = create();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    let finish!: (blob: Blob) => void;
    load.mockImplementationOnce(
      () =>
        new Promise((done) => {
          finish = done;
        })
    );
    epoch.set(1);
    fixture.detectChanges();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:loaded');
    expect(fixture.nativeElement.querySelector('img')).toBeNull();
    fixture.destroy();
    finish(blob);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  });
  it('shows authenticated bytes as object URL and revokes on replacement and destroy', async () => {
    const fixture = create();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('img').getAttribute('src')).toBe('blob:loaded');
    expect(URL.createObjectURL).toHaveBeenCalledWith(blob);
    fixture.componentRef.setInput('viewId', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:loaded');
    fixture.destroy();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
  });
  it('shows alternative and visible error without a broken image', async () => {
    load.mockRejectedValue(Error('untrusted'));
    const fixture = create();
    fixture.detectChanges();
    // The plain promise mock is outside Angular's pending-task tracking.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('img')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Synthetische Bildalternative');
    expect(fixture.nativeElement.textContent).toContain('nicht geladen');
    expect(fixture.nativeElement.textContent).not.toContain('untrusted');
  });
  it('ignores bytes arriving after destroy without allocating an object URL', async () => {
    let finish!: (blob: Blob) => void;
    load.mockReturnValue(
      new Promise<Blob>((resolve) => {
        finish = resolve;
      })
    );
    const fixture = create();
    fixture.detectChanges();
    fixture.destroy();
    finish(blob);
    await Promise.resolve();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
  it('replaces an undecodable loaded image with its alternative', async () => {
    const fixture = create();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('img').dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('img')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Synthetische Bildalternative');
    expect(fixture.nativeElement.textContent).toContain('nicht geladen');
  });
});
