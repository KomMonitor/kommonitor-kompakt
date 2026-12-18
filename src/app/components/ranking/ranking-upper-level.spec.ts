import { TestBed } from '@angular/core/testing';
import { Ranking } from './ranking.component';
import { toIndicator } from 'app/services/data-management/data-management.mapper';
import { areaLabel, type Dataset } from 'app/models/domain.models';

describe('Area comparison with upper level', () => {
  const towns = ['Marl', 'Dorsten', 'Marl', 'Dorsten', undefined];
  function dataset(withParents: boolean): Dataset {
    return {
      indicator: toIndicator({ indicatorId: 'test', indicatorName: 'Testindikator', precision: 0 }),
      spatialLevel: { id: 'level', name: 'Stadtteile' },
      ...(withParents ? { parentLevel: 'Kreisangehörige Städte' } : {}),
      rows: towns.map((town, i) => ({
        area: {
          id: String(i),
          name: i === 4 ? 'Altstadt' : `Altstadt ${i}`,
          ...(withParents && town ? { parent: town } : {}),
        },
        values: [{ year: 2025, value: 100 - i }],
      })),
    };
  }
  function setup(data: Dataset, atMost = 2) {
    const fixture = TestBed.createComponent(Ranking);
    fixture.componentRef.setInput('dataset', data);
    fixture.componentRef.setInput('year', 2025);
    fixture.componentRef.setInput('atMost', atMost);
    fixture.detectChanges();
    return fixture;
  }
  type Fixture = ReturnType<typeof setup>;
  const rows = (fixture: Fixture) =>
    [...fixture.nativeElement.querySelectorAll('tbody tr td:nth-child(2)')].map(
      (td) => (td as HTMLElement).textContent
    );
  const expand = (fixture: Fixture) => {
    fixture.nativeElement.querySelector('.show-all').click();
    fixture.detectChanges();
  };
  function choose(fixture: Fixture, value: string) {
    const select = fixture.nativeElement.querySelector(
      '.parent-filter select'
    ) as HTMLSelectElement;
    select.value = value;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  it('formats names with an upper level and leaves unassigned names simple', () => {
    expect(areaLabel({ id: '1', name: 'Altstadt', parent: 'Dorsten' })).toBe('Altstadt (Dorsten)');
    expect(areaLabel({ id: '1', name: 'Altstadt' })).toBe('Altstadt');
  });

  it('shows bars and a table with the upper level, with the filter only in the expanded list', () => {
    const fixture = setup(dataset(true));
    expect(fixture.nativeElement.querySelector('.bar .name').textContent).toBe('Altstadt 0 (Marl)');
    expect(rows(fixture)).toEqual(['Altstadt 0 (Marl)', 'Altstadt 1 (Dorsten)']);
    expect(fixture.nativeElement.querySelector('.parent-filter select')).toBeNull();
    expand(fixture);
    expect(rows(fixture)).toContain('Altstadt');
    expect(fixture.nativeElement.querySelector('.parent-filter').textContent).toContain(
      'Kreisangehörige Städte'
    );
  });

  it('filters the ranking and table together', () => {
    const fixture = setup(dataset(true));
    expand(fixture);
    choose(fixture, 'Dorsten');
    expect(rows(fixture)).toEqual(['Altstadt 1 (Dorsten)', 'Altstadt 3 (Dorsten)']);
    expect(fixture.nativeElement.querySelectorAll('.bar .row')).toHaveLength(2);
    expect(fixture.nativeElement.querySelector('.selection-count').textContent).toContain(
      '2 von 5'
    );
    choose(fixture, '');
    expect(rows(fixture)).toHaveLength(5);
  });

  it('offers neither an upper-level addition nor a filter without an upper level', () => {
    const fixture = setup(dataset(false));
    expand(fixture);
    expect(rows(fixture)).toContain('Altstadt 0');
    expect(rows(fixture).join()).not.toContain('(');
    expect(fixture.nativeElement.querySelector('.parent-filter select')).toBeNull();
  });
});
