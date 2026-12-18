import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { resolveClassification } from 'app/util/classification';
import {
  installationDesign,
  applyInstallationDesign,
  DEFAULT_TOKENS,
  contrast,
} from './installation-design';

describe('Installation design', () => {
  it.each([
    { override: 'Blues' },
    { override: { classificationMethod: '<script>', numClasses: '5', colorBrewerSchemeName: [] } },
  ])('reports invalid runtime override formats in the map as well', (maps) => {
    const design = installationDesign({ maps });
    const result = resolveClassification(
      [1, 2, 3],
      {
        defaultClassificationMapping: {
          classificationMethod: 'QUANTILE',
          numClasses: 3,
          colorBrewerSchemeName: 'OrRd',
        },
      },
      design.maps
    );
    expect(design.warnings.length).toBeGreaterThan(0);
    expect(result.fallbackNotice).toContain('Installationsvorgabe');
    expect(result.fallbackNotice).not.toContain('<script>');
    expect(result.scheme).toBe('OrRd');
  });
  it('passes runtime map overrides to the shared resolver without changing the markers', () => {
    const override = {
      classificationMethod: 'EQUAL_INTERVAL',
      numClasses: 5,
      colorBrewerSchemeName: 'Blues',
    };
    const design = installationDesign({ maps: { override } });
    const result = resolveClassification(
      [0, 1, 2, 3, 20],
      {
        defaultClassificationMapping: {
          classificationMethod: 'QUANTILE',
          numClasses: 3,
          colorBrewerSchemeName: 'OrRd',
        },
      },
      design.maps
    );
    expect(result.scheme).toBe('Blues');
    expect(result.method).toBe('EQUAL_INTERVAL');
    expect(result.classes).toHaveLength(5);
    expect(design.tokens).toEqual(DEFAULT_TOKENS);
    expect(design.warnings).toEqual([]);
  });
  it('keeps the existing design when no configuration is provided', () => {
    const design = installationDesign(undefined);
    expect(design.tokens).toEqual(DEFAULT_TOKENS);
    expect(design.warnings).toEqual([]);
    expect(design.name).toBe('KomMonitor Kompakt');
  });
  it('accepts safe tokens, font, and local logo path without CSS injection', () => {
    const design = installationDesign({
      name: 'Stadtportal',
      font: 'humanist',
      logo: 'branding/stadt.png',
      tokens: { primary: '#176b55', primaryText: '#12513f' },
    });
    applyInstallationDesign(design, document.documentElement);
    expect(design.warnings).toEqual([]);
    expect(document.documentElement.style.getPropertyValue('--kommonitor-primary')).toBe('#176b55');
    expect(document.documentElement.style.getPropertyValue('--custom-font-family')).toContain(
      'Verdana'
    );
    expect(design.logo).toBe('branding/stadt.png');
  });
  it('rejects active sources, foreign fonts, and unreadable color combinations', () => {
    const design = installationDesign({
      font: 'url(https://x.test/font)',
      logo: 'javascript:alert(1)',
      tokens: { text: '#ffffff', primary: '#eeeeee', surface: '#ffffff;display:none' },
    });
    expect(design.tokens).toEqual(DEFAULT_TOKENS);
    expect(design.font).toBe('system');
    expect(design.logo).toBe('kommonitor-logo.png');
    expect(design.warnings.length).toBeGreaterThan(2);
    expect(contrast(design.tokens.primaryText, design.tokens.surface)).toBeGreaterThanOrEqual(4.5);
  });
  it('separates map palettes from UI colors and validates their steps', () => {
    const colours = ['#eef4fa', '#c6d9ec', '#8eb5d8', '#4d85b4', '#24547d'];
    const design = installationDesign({
      maps: { palettes: { Stadtblau: { 5: colours }, Invalid: { 3: ['red'] } } },
    });
    expect(design.maps.palettes?.['Stadtblau']?.[5]).toEqual(colours);
    expect(design.maps.palettes?.['Invalid']?.[3]).toBeUndefined();
    expect(design.tokens).toEqual(DEFAULT_TOKENS);
  });
});

describe('Contrast limits and supplied examples', () => {
  it('accepts the Essen map specification without additional branding or connection data', () => {
    const config = JSON.parse(
      readFileSync(
        resolve(__dirname, '../../../../public/config/examples/design-essen.json'),
        'utf8'
      )
    ) as { design: unknown };
    const design = installationDesign(config.design);
    const result = resolveClassification([0, 1, 2, 3, 20], {}, design.maps);
    expect(result.scheme).toBe('Blues');
    expect(result.method).toBe('EQUAL_INTERVAL');
    expect(result.classes).toHaveLength(5);
    expect(result.fallbackNotice).toBe('');
    expect(design.tokens).toEqual(DEFAULT_TOKENS);
    expect(design.warnings).toEqual([]);
  });
  it('rejects gray surfaces on which domain status colors would be unreadable', () => {
    const design = installationDesign({
      tokens: {
        surface: '#888888',
        background: '#888888',
        softSurface: '#888888',
        insightSurface: '#888888',
        text: '#000000',
        mutedText: '#000000',
        primaryText: '#000000',
        primary: '#000000',
      },
    });
    expect(design.tokens).toEqual(DEFAULT_TOKENS);
    expect(design.warnings).toHaveLength(1);
  });
  it.each(['design-standard', 'design-testkommune'])(
    'accepts the configuration actually supplied at runtime %s',
    (name) => {
      const config = JSON.parse(
        readFileSync(
          resolve(__dirname, '../../../../public/config/examples', name + '.json'),
          'utf8'
        )
      ) as { design: { tokens: { primary: string }; font: string } };
      const design = installationDesign(config.design);
      expect(design.warnings).toEqual([]);
      expect(design.tokens.primary).toBe(config.design.tokens.primary);
      expect(design.font).toBe(config.design.font);
    }
  );
});
