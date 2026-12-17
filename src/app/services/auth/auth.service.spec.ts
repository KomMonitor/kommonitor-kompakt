import { mayEdit } from 'app/services/auth/auth.service';

/** Synthetic roles based on the KomMonitor role model. */
describe('Wer Themenansichten bearbeiten darf', () => {
  it.each(['kommonitor-publisher', 'kommonitor-editor'])(
    'verweigert die frühere Editorrolle %s',
    (role) => {
      expect(mayEdit([role])).toBe(false);
    }
  );

  it.each(['.unit-resources-creator', '.client-resources-creator', 'unit-resources-creator'])(
    'verlangt einen Organisationsnamen für %s',
    (role) => {
      expect(mayEdit([role])).toBe(false);
    }
  );

  it('erlaubt Organisationsnamen mit Punkten', () => {
    expect(mayEdit(['Kreis.mit.Punkt.unit-resources-creator'])).toBe(true);
  });
  it('lässt niemanden ohne Rollen', () => {
    expect(mayEdit([])).toBe(false);
  });

  it('lässt die reinen Lesenden nicht', () => {
    expect(mayEdit(['kommonitor-viewer', 'offline_access'])).toBe(false);
  });

  it('lässt die bearbeitenden Realm-Rollen', () => {
    expect(mayEdit(['kommonitor-creator'])).toBe(true);
  });

  it('lässt die Rollen, die auch die Client Config zum Schreiben verlangt', () => {
    expect(mayEdit(['Demo Kreis.client-resources-creator'])).toBe(true);
    expect(mayEdit(['Demo Kreis.unit-resources-creator'])).toBe(true);
  });

  it('lässt die auf andere Gegenstände beschränkten Rollen nicht', () => {
    expect(mayEdit(['Demo Kreis.unit-users-creator'])).toBe(false);
    expect(mayEdit(['Demo Kreis.client-themes-creator'])).toBe(false);
  });
});
