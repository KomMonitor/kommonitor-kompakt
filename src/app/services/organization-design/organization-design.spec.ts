import { installationDesign } from '../env-config/installation-design';
import {
  canonicalLogo,
  designSnapshot,
  effectiveDesign,
  normalizeLogo,
  organizationDesign,
  validOrganizationLogo,
} from './organization-design';

const base = installationDesign(undefined);
export const sampleDesign = () => ({
  name: 'Stadt Beispiel',
  subtitle: '',
  font: 'humanist' as const,
  tokens: { ...base.tokens },
  logo: '',
});

describe('Begrenzter Organisationsdesignvertrag', () => {
  it('erlaubt leere Unterzeile und leeres Logo', () => {
    expect(organizationDesign(sampleDesign())).toEqual(sampleDesign());
  });
  it.each(['<script>', ' ', 'a'.repeat(101), 'Name\nZusatz'])(
    'verwirft ungültigen Namen %s',
    (name) => {
      expect(() => organizationDesign({ ...sampleDesign(), name })).toThrow();
    }
  );
  it('verwirft freie CSS-Werte und unzureichenden Kontrast ohne stillen Standardersatz', () => {
    expect(() =>
      organizationDesign({ ...sampleDesign(), tokens: { ...base.tokens, text: '#ffffff' } })
    ).toThrow('Kontrast');
    expect(() =>
      organizationDesign({ ...sampleDesign(), tokens: { ...base.tokens, accent: 'url(test)' } })
    ).toThrow();
  });
  it('verwirft zusätzliche Felder, unbekannte Schrift und externe Logos', () => {
    expect(() => organizationDesign({ ...sampleDesign(), css: '*' })).toThrow();
    expect(() => organizationDesign({ ...sampleDesign(), font: 'upload' })).toThrow();
    expect(validOrganizationLogo('https://example.org/logo.png')).toBe(false);
    expect(validOrganizationLogo('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
  });
  it('erhält die gesamte Kartenkonfiguration im wirksamen Design', () => {
    const maps = { ...base.maps, palettes: { Test: { 3: ['#123456', '#234567', '#345678'] } } };
    const installation = { ...base, maps };
    expect(effectiveDesign(installation, sampleDesign()).maps).toBe(maps);
    expect(effectiveDesign(installation, null)).toBe(installation);
  });
  it('erhält Tombstone-Revisionen und verlangt eine Revision für ein Design', () => {
    expect(designSnapshot({ revision: 'reset-version', design: null }).revision).toBe(
      'reset-version'
    );
    expect(() => designSnapshot({ revision: null, design: sampleDesign() })).toThrow();
    expect(() =>
      designSnapshot({ revision: 'version', design: null, ownerOrg: 'hidden' })
    ).toThrow();
  });
  it('entfernt Canvas-Metadaten und erhält die Chunks mit ihren CRCs', () => {
    const signature = [137, 80, 78, 71, 13, 10, 26, 10];
    const chunk = (kind: string, data: number[]) => [
      0,
      0,
      0,
      data.length,
      ...Array.from(kind, (c) => c.charCodeAt(0)),
      ...data,
      1,
      2,
      3,
      4,
    ];
    const ihdr = chunk('IHDR', [0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]);
    const idat = chunk('IDAT', [42]);
    const iend = chunk('IEND', []);
    const uri = (bytes: number[]) => 'data:image/png;base64,' + btoa(String.fromCharCode(...bytes));
    const actual = canonicalLogo(
      uri([...signature, ...ihdr, ...chunk('sRGB', [0]), ...idat, ...iend])
    );
    expect(actual).toBe(uri([...signature, ...ihdr, ...idat, ...iend]));
    expect(validOrganizationLogo(actual)).toBe(true);
    expect(
      validOrganizationLogo(
        uri([...signature, ...chunk('IHDR', [0, 0, 8, 0, 0, 0, 0, 1, 8, 6, 0, 0, 0]), ...iend])
      )
    ).toBe(false);
  });
  it('dekodiert SVG und zu große Dateien gar nicht', async () => {
    await expect(
      normalizeLogo(new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' }))
    ).rejects.toThrow('PNG');
  });
});
