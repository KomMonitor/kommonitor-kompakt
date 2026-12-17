import { DataManagement } from './data-management.service';

describe('Frische autorisierte Datenabfragen', () => {
  it('umgeht den Browsercache bei jeder Anfrage und holt das aktuelle Token', async () => {
    const original = globalThis.fetch;
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, text: async () => '[]' });
    globalThis.fetch = fetchMock;
    try {
      const token = jest.fn().mockResolvedValue('aktuelles-token');
      const data = new DataManagement({ baseUrl: 'https://example.invalid', token });
      await data.fresh().indicators();
      await data.fresh().indicators();
      await data.fresh().spatialLevels();
      expect(token).toHaveBeenCalledTimes(3);
      expect(fetchMock).toHaveBeenCalledTimes(3);
      for (const [url, options] of fetchMock.mock.calls) {
        expect(url).not.toContain('/public/');
        expect(options).toEqual({
          headers: {
            Accept: 'application/json, text/plain, */*',
            Authorization: 'Bearer aktuelles-token',
          },
          cache: 'no-store',
          signal: expect.any(AbortSignal),
        });
      }
    } finally {
      globalThis.fetch = original;
    }
  });
});
