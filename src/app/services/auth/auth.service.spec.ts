import { mayEdit } from 'app/services/auth/auth.service';

/** Synthetic roles based on the KomMonitor role model. */
describe('Who may edit topic views', () => {
  it.each(['kommonitor-publisher', 'kommonitor-editor'])(
    'rejects the previous editor role %s',
    (role) => {
      expect(mayEdit([role])).toBe(false);
    }
  );

  it.each(['.unit-resources-creator', '.client-resources-creator', 'unit-resources-creator'])(
    'requires an organization name for %s',
    (role) => {
      expect(mayEdit([role])).toBe(false);
    }
  );

  it('allows organization names with dots', () => {
    expect(mayEdit(['Kreis.mit.Punkt.unit-resources-creator'])).toBe(true);
  });
  it('allows no one without roles', () => {
    expect(mayEdit([])).toBe(false);
  });

  it('rejects read-only roles', () => {
    expect(mayEdit(['kommonitor-viewer', 'offline_access'])).toBe(false);
  });

  it('allows editable realm roles', () => {
    expect(mayEdit(['kommonitor-creator'])).toBe(true);
  });

  it('allows the roles required by client configuration for writing', () => {
    expect(mayEdit(['Demo Kreis.client-resources-creator'])).toBe(true);
    expect(mayEdit(['Demo Kreis.unit-resources-creator'])).toBe(true);
  });

  it('rejects roles restricted to other resources', () => {
    expect(mayEdit(['Demo Kreis.unit-users-creator'])).toBe(false);
    expect(mayEdit(['Demo Kreis.client-themes-creator'])).toBe(false);
  });
});
