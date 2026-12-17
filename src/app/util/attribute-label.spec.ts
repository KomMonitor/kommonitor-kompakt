import { attributeLabel } from './attribute-label';

it.each([
  ['anzahl_plaetze', 'Anzahl Plätze'],
  ['StandortAdresse', 'Standort Adresse'],
  ['ÖPNVAnschluss', 'ÖPNV Anschluss'],
  ['PLZ', 'PLZ'],
])('beschriftet %s als %s', (key, label) => expect(attributeLabel(key)).toBe(label));
