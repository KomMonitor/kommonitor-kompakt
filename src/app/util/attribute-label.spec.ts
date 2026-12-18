import { attributeLabel } from './attribute-label';

it.each([
  ['anzahl_plaetze', 'Anzahl Plätze'],
  ['StandortAdresse', 'Standort Adresse'],
  ['ÖPNVAnschluss', 'ÖPNV Anschluss'],
  ['PLZ', 'PLZ'],
])('labels %s as %s', (key, label) => expect(attributeLabel(key)).toBe(label));
