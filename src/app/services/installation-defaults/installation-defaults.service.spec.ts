import { TestBed } from '@angular/core/testing';
import { EnvConfig } from '../env-config/env-config.service';
import { InstallationDefaults } from './installation-defaults.service';

describe('Begrenzte Installationsvorgaben', () => {
  it.each(['network', 'body'])(
    'lässt hängende %s-Abrufe ohne Vorgabe weiterlaufen',
    async (phase) => {
      jest.useFakeTimers();
      try {
        TestBed.configureTestingModule({
          providers: [
            { provide: EnvConfig, useValue: { clientConfigUrl: 'https://example.test' } },
          ],
        });
        global.fetch = jest
          .fn()
          .mockImplementation(() =>
            phase === 'network'
              ? new Promise(() => {})
              : Promise.resolve({ ok: true, text: () => new Promise(() => {}) })
          );
        let settled = false;
        const pending = TestBed.inject(InstallationDefaults)
          .spatialLevel()
          .then((value) => {
            settled = true;
            return value;
          });
        await jest.advanceTimersByTimeAsync(15000);
        expect(settled).toBe(true);
        expect(await pending).toBeNull();
        expect((global.fetch as jest.Mock).mock.calls[0][1].signal.aborted).toBe(true);
      } finally {
        jest.useRealTimers();
      }
    }
  );
});
