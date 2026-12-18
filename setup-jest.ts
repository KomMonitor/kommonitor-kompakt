// Global test setup. The Angular test environment is initialised by
// @angular-builders/jest itself; this file only adds what jsdom lacks.

// Leaflet draws on a canvas, which jsdom does not implement.
import 'jest-canvas-mock';
