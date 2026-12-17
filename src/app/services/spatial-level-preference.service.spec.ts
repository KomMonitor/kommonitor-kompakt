import { SpatialLevelPreference } from './spatial-level-preference.service';

afterEach(() => {
  jest.restoreAllMocks();
  localStorage.removeItem('kommonitor-kompakt.spatial-level');
});

it('behält die letzte Auswahl auch in einer neuen Sitzung bei', () => {
  new SpatialLevelPreference().save('Stadtteile');
  expect(new SpatialLevelPreference().read()).toBe('Stadtteile');
});

it('behält die Auswahl bei gesperrtem Speicher für die laufende Sitzung', () => {
  jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw Error();
  });
  const preference = new SpatialLevelPreference();
  preference.save('Stadtteile');
  expect(preference.read()).toBe('Stadtteile');
});
