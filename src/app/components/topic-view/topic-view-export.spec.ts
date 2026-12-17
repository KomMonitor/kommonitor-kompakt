import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Auth } from 'app/services/auth/auth.service';
import { InstallationDefaults } from 'app/services/installation-defaults/installation-defaults.service';
import { EnvConfig } from 'app/services/env-config/env-config.service';
import { VIEW_EXPORT_AUTHORIZATION } from 'app/services/view-store/published-view-store';
import type { Dataset, Georesource, Indicator } from 'app/models/domain.models';
import { TopicView } from './topic-view.component';
import { VIEWS } from './topic-views.data';

describe('Frische Fachdatenfreigabe vor jedem Themenansichtexport', () => {
  async function setup() {
    const accessEpoch = signal(7);
    const readerToken = jest.fn().mockResolvedValue('gleiche-identität');
    const indicators: Indicator[] = ['lead', 'companion'].map((id) => ({
      id,
      name: id,
      unit: '%',
      interpretation: '',
      decimals: 1,
      years: [2025],
      spatialLevels: ['Stadtteile', 'Stadt'],
    }));
    const levels = [
      { id: 'district', name: 'Stadtteile' },
      { id: 'city', name: 'Stadt' },
    ];
    const loaded = new Map<string, Dataset>();
    const dataset = jest.fn(async (id: string, level: string, year: number, geometry = false) => {
      const result: Dataset = {
        indicator: indicators.find((indicator) => indicator.id === id)!,
        spatialLevel: levels.find((item) => item.id === level)!,
        rows: [{ area: { id: 'a', name: 'Gebiet A' }, values: [{ year, value: 12 }] }],
      };
      loaded.set(JSON.stringify([id, level, year, geometry]), result);
      return result;
    });
    const freshDataset = jest.fn(
      async (...args: [string, string, number, boolean]) =>
        JSON.parse(JSON.stringify(loaded.get(JSON.stringify(args)))) as Dataset
    );
    const place: Georesource = {
      id: 'places',
      name: 'Standorte',
      description: '',
      places: [{ id: 'p', name: 'Angebot', longitude: 7, latitude: 51, details: {} }],
    };
    const freshPlace = jest.fn().mockResolvedValue(place);
    const fresh = jest.fn(() => ({ dataset: freshDataset, georesource: freshPlace }));
    TestBed.configureTestingModule({
      imports: [TopicView],
      providers: [
        { provide: Auth, useValue: { accessEpoch, readerToken } },
        { provide: InstallationDefaults, useValue: { spatialLevel: async () => null } },
        { provide: EnvConfig, useValue: { dataSource: 'Testdaten' } },
      ],
    }).overrideComponent(TopicView, { set: { template: '', imports: [] } });
    const fixture = TestBed.createComponent(TopicView);
    fixture.componentRef.setInput('view', {
      ...VIEWS[0],
      leadIndicator: 'lead',
      leadIndicatorId: 'lead',
      companionIndicators: ['companion'],
      companionIndicatorIds: ['companion'],
      spatialLevel: 'Stadtteile',
      year: 2025,
      georesources: ['Standorte'],
      timeSeriesSource: {
        kind: 'area',
        indicatorId: 'lead',
        spatialLevelId: 'city',
        areaId: 'a',
        label: 'Stadt',
      },
    });
    fixture.componentRef.setInput('data', {
      indicators: async () => indicators,
      spatialLevels: async () => levels,
      dataset,
      georesources: async () => [place],
      georesource: async () => place,
      fresh,
    });
    fixture.detectChanges();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    await (
      fixture.componentInstance as unknown as { chooseIndicator(id: string): Promise<void> }
    ).chooseIndicator('companion');
    fresh.mockClear();
    freshDataset.mockClear();
    freshPlace.mockClear();
    const authorize = fixture.debugElement.injector.get(VIEW_EXPORT_AUTHORIZATION);
    return { authorize, accessEpoch, freshDataset, freshPlace, fresh, readerToken };
  }

  it('prüft Hauptdaten, Zusatzdaten, getrennte Zeitreihenquelle, Zusatzgeometrie und Standorte erneut', async () => {
    const { authorize, freshDataset, freshPlace, fresh, readerToken } = await setup();
    await authorize();
    expect(readerToken).toHaveBeenCalledTimes(1);
    expect(freshDataset.mock.calls).toEqual(
      expect.arrayContaining([
        ['lead', 'district', 2025, true],
        ['companion', 'district', 2025, false],
        ['lead', 'city', 2025, false],
        ['companion', 'district', 2025, true],
      ])
    );
    expect(freshPlace).toHaveBeenCalledWith('places');
    await authorize();
    expect(fresh).toHaveBeenCalledTimes(2);
    expect(freshDataset).toHaveBeenCalledTimes(8);
  });

  it('sperrt einen serverseitigen Rechteentzug trotz gleicher Identität und unveränderter Epoch', async () => {
    const { authorize, freshDataset, accessEpoch } = await setup();
    freshDataset.mockRejectedValue(new Error('HTTP 403'));
    await expect(authorize()).rejects.toThrow('Ansicht neu laden');
    expect(accessEpoch()).toBe(7);
  });

  it('sperrt eine auf weniger Gebiete beschränkte erfolgreiche Antwort', async () => {
    const { authorize, freshDataset } = await setup();
    const original = freshDataset.getMockImplementation()!;
    freshDataset.mockImplementation(async (...args) => ({
      ...(await original(...args)),
      rows: [],
    }));
    await expect(authorize()).rejects.toThrow('Ansicht neu laden');
  });

  it('sperrt auch eine veränderte getrennte Zeitreihenquelle', async () => {
    const { authorize, freshDataset } = await setup();
    const original = freshDataset.getMockImplementation()!;
    freshDataset.mockImplementation(async (...args) => {
      const current = await original(...args);
      if (args[1] === 'city') current.rows = [];
      return current;
    });
    await expect(authorize()).rejects.toThrow('Ansicht neu laden');
  });

  it('sperrt entzogene Standortrechte bei stabiler Epoch', async () => {
    const { authorize, freshPlace } = await setup();
    freshPlace.mockRejectedValue(new Error('HTTP 403'));
    await expect(authorize()).rejects.toThrow('Ansicht neu laden');
  });

  it('sperrt einen Sitzungswechsel während der frischen Antworten', async () => {
    const { authorize, freshDataset, accessEpoch } = await setup();
    const original = freshDataset.getMockImplementation()!;
    freshDataset.mockImplementation(async (...args) => {
      const current = await original(...args);
      accessEpoch.set(8);
      return current;
    });
    await expect(authorize()).rejects.toThrow('Ansicht neu laden');
  });
});
