import { installationDesign, DESIGN_FONTS } from 'app/services/env-config/installation-design';
import { canvasFor, captionedImage } from './image-export';

describe('PNG-Markenprofil', () => {
  it('übernimmt Schriftprofil, Textfarbe und Markenbeschriftung', () => {
    const design = {
      ...installationDesign(undefined),
      name: 'Stadtgestaltung',
      subtitle: 'Lokale Daten',
      font: 'serif' as const,
    };
    const body = canvasFor(640, 60, design);
    expect(body.getContext('2d')!.font.replace(/"/g, "'")).toBe(`14px ${DESIGN_FONTS.serif}`);
    const result = captionedImage(
      body,
      { title: 'Indikator', context: 'Jahr 2025', source: 'Datenquelle', legend: [] },
      design
    );
    const context = result.getContext('2d')!;
    expect(context.fillText).toHaveBeenCalledWith('Stadtgestaltung', 40, 24);
    expect(context.fillText).toHaveBeenCalledWith('Lokale Daten', 40, 46);
    expect(context.fillStyle).toBe(design.tokens.text);
  });
});
