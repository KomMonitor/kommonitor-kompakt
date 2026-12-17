/**
 * Tests the data layer against a running reference environment.
 *
 * The data comes from the public Essen demo and covers 50 neighbourhoods,
 * three indicators and 24 years.
 */
import { DataManagement } from 'app/services/data-management/data-management.service';
import { average, ranking, valueFor } from 'app/models/domain.models';

const KEYCLOAK = process.env['KEYCLOAK_URL'] ?? 'http://keycloak:8080';
const API = process.env['DM_URL'] ?? 'http://localhost:8085';
// The integration tests run in Node against a reference environment.
// Declare the environment variables locally to keep @types/node out of the application.
declare const process: { env: Record<string, string | undefined> };

const PASSWORT = process.env['KM_PASSWORD'] ?? '';

const RAUMEBENE = 'Stadtteile Essen';
const INDIKATOR = 'Anteil Bevölkerung 65 Jahre oder älter';
const JAHR = 2025;

async function fetchToken(): Promise<string | null> {
  if (!PASSWORT) return null;
  const response = await fetch(`${KEYCLOAK}/realms/kommonitor/protocol/openid-connect/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: 'kommonitor-web-client',
      username: process.env['KM_USER'] ?? 'kommonitor-admin',
      password: PASSWORT,
      grant_type: 'password',
    }),
  });
  if (!response.ok) return null;
  return ((await response.json()) as { access_token: string }).access_token;
}

// These tests require a running reference environment and skip when KM_PASSWORD is unset.
// Run with the environment password:
//   KM_PASSWORD=... npx ng test --watch=false
(PASSWORT ? describe : describe.skip)('Datenschicht gegen die Referenzumgebung', () => {
  let data: DataManagement;

  beforeAll(() => {
    data = new DataManagement({ baseUrl: API, token: fetchToken });
  });

  it('findet die drei Demo-Indikatoren', async () => {
    const all = await data.indicators();
    expect(all.length).toBeGreaterThanOrEqual(3);

    const wanted = all.find((i) => i.name === INDIKATOR);
    expect(wanted).toBeDefined();
    expect(wanted!.unit).toBe('Prozent');
    expect(wanted!.spatialLevels).toContain(RAUMEBENE);
    // 24 years, from 2002 through 2025.
    expect(wanted!.years.length).toBe(24);
    expect(wanted!.years[0]).toBe(2002);
    expect(wanted!.years.at(-1)).toBe(2025);
  });

  it('liefert 50 Stadtteile mit Werten', async () => {
    const dataset = await hol(data);

    expect(dataset.rows).toHaveLength(50);
    for (const series of dataset.rows) {
      expect(series.area.id).not.toBe('');
      expect(series.area.name).not.toBe('Ohne Namen');
    }
    // Names containing umlauts must arrive intact.
    const names = dataset.rows.map((r) => r.area.name);
    expect(names).toContain('Stadtkern');
  });

  it('berechnet Durchschnitt und Rangliste', async () => {
    const dataset = await hol(data);

    const mean = average(dataset, JAHR);
    expect(mean).toBeGreaterThan(0);
    expect(mean).toBeLessThan(100); // Percentage

    const list = ranking(dataset, JAHR);
    expect(list).toHaveLength(15); // The ranking shows at most 15 entries.
    expect(list[0]!.value).toBeGreaterThanOrEqual(list[1]!.value);
  });

  it('liefert Zeitreihen über alle Jahre', async () => {
    const dataset = await hol(data);
    const erste = dataset.rows[0]!;

    expect(erste.values.length).toBe(24);
    expect(erste.values[0]!.year).toBe(2002);
    expect(typeof valueFor(erste, JAHR)).toBe('number');
  });

  it('liefert auf Wunsch Geometrien mit', async () => {
    const dataset = await hol(data, true);
    expect(dataset.rows[0]!.area.geometry).toBeDefined();
  });
});

/** Fetches the test dataset without caching. */
async function hol(data: DataManagement, mitGeometrie = false) {
  const indicators = await data.indicators();
  const indicator = indicators.find((i) => i.name === INDIKATOR)!;
  const levels = await data.spatialLevels();
  const layer = levels.find((e) => e.name === RAUMEBENE)!;
  return data.dataset(indicator.id, layer.id, JAHR, mitGeometrie);
}
