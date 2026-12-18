import { SpatialLevelPreference } from './spatial-level-preference.service';

afterEach(() => {
  jest.restoreAllMocks();
  localStorage.removeItem('kommonitor-kompakt.spatial-level');
});

it('preserves the last selection in a new session', () => {
  new SpatialLevelPreference().save('Stadtteile');
  expect(new SpatialLevelPreference().read()).toBe('Stadtteile');
});

it('preserves the selection for the current session when storage is blocked', () => {
  jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw Error();
  });
  const preference = new SpatialLevelPreference();
  preference.save('Stadtteile');
  expect(preference.read()).toBe('Stadtteile');
});
