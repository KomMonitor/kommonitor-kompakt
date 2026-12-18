import {
  installationDesign,
  type DesignTokens,
  type InstallationDesign,
  DEFAULT_TOKENS,
} from '../env-config/installation-design';

export interface OrganizationDesign {
  name: string;
  subtitle: string;
  font: InstallationDesign['font'];
  tokens: DesignTokens;
  logo: string;
}
export interface DesignSnapshot {
  revision: string | null;
  design: OrganizationDesign | null;
}
export const MAX_LOGO_BYTES = 256 * 1024;
export const MAX_LOGO_EDGE = 1024;
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/** Bounded PNG header. Full PNG integrity is also checked by the server. */
export function validOrganizationLogo(value: unknown): value is string {
  if (value === '') return true;
  if (
    typeof value !== 'string' ||
    value.length > Math.ceil(MAX_LOGO_BYTES / 3) * 4 + 22 ||
    !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
  )
    return false;
  try {
    const bytes = Uint8Array.from(atob(value.slice(22)), (char) => char.charCodeAt(0));
    if (
      bytes.length < 33 ||
      bytes.length > MAX_LOGO_BYTES ||
      [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82].some((n, i) => bytes[i] !== n)
    )
      return false;
    const header = new DataView(bytes.buffer);
    return (
      header.getUint32(16) > 0 &&
      header.getUint32(16) <= MAX_LOGO_EDGE &&
      header.getUint32(20) > 0 &&
      header.getUint32(20) <= MAX_LOGO_EDGE &&
      bytes[24] === 8 &&
      [2, 6].includes(bytes[25]!) &&
      bytes[26] === 0 &&
      bytes[27] === 0 &&
      bytes[28] === 0
    );
  } catch {
    return false;
  }
}

/** Remove optional encoder metadata while retaining original chunk bytes and CRCs. */
export function canonicalLogo(value: string): string {
  const bytes = Uint8Array.from(atob(value.slice(22)), (char) => char.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  const chunks: Uint8Array[] = [bytes.slice(0, 8)];
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset);
    if (length > bytes.length - offset - 12) throw new Error('Das erzeugte Logo ist beschädigt.');
    const kind = String.fromCharCode(...bytes.slice(offset + 4, offset + 8));
    if (['IHDR', 'IDAT', 'IEND'].includes(kind))
      chunks.push(bytes.slice(offset, offset + length + 12));
    offset += length + 12;
  }
  if (offset !== bytes.length) throw new Error('Das erzeugte Logo ist beschädigt.');
  let binary = '';
  chunks.forEach((chunk) => chunk.forEach((byte) => (binary += String.fromCharCode(byte))));
  return 'data:image/png;base64,' + btoa(binary);
}

export function organizationDesign(value: unknown): OrganizationDesign {
  if (
    !object(value) ||
    Object.keys(value).sort().join(',') !== 'font,logo,name,subtitle,tokens' ||
    typeof value['name'] !== 'string' ||
    !value['name'].trim() ||
    value['name'].length > 100 ||
    typeof value['subtitle'] !== 'string' ||
    value['subtitle'].length > 160 ||
    /[<>]/.test(value['name'] + value['subtitle']) ||
    Array.from(value['name'] + value['subtitle']).some((char) => char.charCodeAt(0) < 32) ||
    !['system', 'humanist', 'serif'].includes(String(value['font'])) ||
    !validOrganizationLogo(value['logo']) ||
    !object(value['tokens']) ||
    Object.keys(value['tokens']).sort().join(',') !==
      Object.keys(DEFAULT_TOKENS).sort().join(',') ||
    !Object.values(value['tokens']).every(
      (colour) => typeof colour === 'string' && /^#[\da-f]{6}$/i.test(colour)
    )
  )
    throw new Error('Prüfen Sie Name, Unterzeile, Farben und das lokale Rasterlogo.');
  const result = installationDesign({ ...value, logo: undefined });
  if (result.warnings.length)
    throw new Error(
      'Die Farben erfüllen die erforderlichen Kontraste nicht. Prüfen Sie Text- und Flächenfarben.'
    );
  return {
    name: value['name'].trim(),
    subtitle: value['subtitle'].trim(),
    font: result.font,
    tokens: result.tokens,
    logo: value['logo'] as string,
  };
}

export function designSnapshot(value: unknown): DesignSnapshot {
  if (
    !object(value) ||
    Object.keys(value).sort().join(',') !== 'design,revision' ||
    !(
      value['revision'] === null ||
      (typeof value['revision'] === 'string' && value['revision'].length > 0)
    ) ||
    (value['design'] !== null && value['revision'] === null)
  )
    throw new Error('Der Server hat keine gültige Designversion geliefert.');
  return {
    revision: value['revision'] as string | null,
    design: value['design'] === null ? null : organizationDesign(value['design']),
  };
}
export function effectiveDesign(
  base: InstallationDesign,
  design: OrganizationDesign | null
): InstallationDesign {
  return design ? { ...base, ...design, maps: base.maps, warnings: [] } : base;
}

/** Decode only local raster files, then emit a new RGB/RGBA PNG. */
export async function normalizeLogo(file: File): Promise<string> {
  if (
    !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
    file.size > 10 * 1024 * 1024
  )
    throw new Error('Wählen Sie eine lokale PNG-, JPEG- oder WebP-Datei bis 10 MiB.');
  const { bounded } = await import('app/util/image-export');
  const address = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = address;
    await bounded(
      image.decode(),
      10000,
      'Das Logo konnte nicht gelesen werden. Wählen Sie eine andere Rasterdatei.'
    );
    if (
      !image.naturalWidth ||
      !image.naturalHeight ||
      image.naturalWidth * image.naturalHeight > 40_000_000
    )
      throw new Error('Das Rasterlogo ist zu groß oder beschädigt.');
    let scale = Math.min(1, MAX_LOGO_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
    for (let attempt = 0; attempt < 10; attempt++) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Der Browser kann das Logo nicht aufbereiten.');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const result = canonicalLogo(canvas.toDataURL('image/png'));
      if (validOrganizationLogo(result)) return result;
      scale *= 0.75;
    }
    throw new Error(
      'Das Logo lässt sich nicht auf 256 KiB begrenzen. Wählen Sie eine einfachere Grafik.'
    );
  } finally {
    URL.revokeObjectURL(address);
  }
}
