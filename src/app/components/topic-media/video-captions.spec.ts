import { TestBed } from '@angular/core/testing';
import { VideoCaptions } from './video-captions';

describe('Lebenszyklus externer Video-Untertitel', () => {
  const fetchOriginal = globalThis.fetch;
  const createOriginal = URL.createObjectURL;
  const revokeOriginal = URL.revokeObjectURL;
  const fetchFixture = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>();
  const createObjectUrl = jest.fn(() => 'blob:http://localhost/fixture');
  const revokeObjectUrl = jest.fn();

  function response(): Response {
    return { ok: true, blob: async () => new Blob(['WEBVTT'], { type: 'text/vtt' }) } as Response;
  }

  async function settle() {
    // One turn covers both the simulated response and the asynchronous body read.
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  beforeEach(() => {
    fetchFixture.mockReset();
    createObjectUrl.mockClear();
    revokeObjectUrl.mockClear();
    globalThis.fetch = fetchFixture;
    URL.createObjectURL = createObjectUrl;
    URL.revokeObjectURL = revokeObjectUrl;
    TestBed.configureTestingModule({ providers: [VideoCaptions] });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    globalThis.fetch = fetchOriginal;
    URL.createObjectURL = createOriginal;
    URL.revokeObjectURL = revokeOriginal;
  });

  it('verwirft eine verspätete alte Antwort nach einem Quellenwechsel', async () => {
    let finish!: (value: Response) => void;
    fetchFixture.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    const captions = TestBed.inject(VideoCaptions);
    captions.prepare('https://example.test/old.vtt');
    const signal = fetchFixture.mock.calls[0][1]?.signal;

    captions.prepare('/current.vtt');
    finish(response());
    await settle();

    expect(signal?.aborted).toBe(true);
    expect(captions.source()).toBe('/current.vtt');
    expect(captions.failed()).toBe(false);
    expect(createObjectUrl).not.toHaveBeenCalled();
    expect(fetchFixture).toHaveBeenCalledTimes(1);
  });

  it('gibt die lokale Track-Adresse beim Ende der Vorschau frei', async () => {
    fetchFixture.mockResolvedValueOnce(response());
    const captions = TestBed.inject(VideoCaptions);
    captions.prepare('https://example.test/captions.vtt');
    await settle();

    expect(captions.source()).toBe('blob:http://localhost/fixture');
    captions.prepare(null);
    expect(captions.source()).toBeNull();
    expect(revokeObjectUrl).toHaveBeenCalledWith('blob:http://localhost/fixture');
  });
});
