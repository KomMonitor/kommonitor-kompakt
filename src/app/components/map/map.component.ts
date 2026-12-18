import { attributeLabel } from 'app/util/attribute-label';
import { DesignContext } from 'app/services/organization-design/design-context.service';
import {
  Component,
  inject,
  input,
  output,
  signal,
  computed,
  effect,
  ElementRef,
  viewChild,
  OnDestroy,
} from '@angular/core';
import { ImageExport } from '../image-export/image-export.component';
import { captionedImage, mapImage } from 'app/util/image-export';
import * as L from 'leaflet';
import type { Dataset, Georesource } from 'app/models/domain.models';
import { areaLabel, valueFor } from 'app/models/domain.models';
import { resolveClassification, classOf, type Class } from 'app/util/classification';
import { EnvConfig } from 'app/services/env-config/env-config.service';
import { format } from 'app/util/thresholds';
import { placePin, placeSymbol } from './place-symbol';

/**
 * Choropleth map with areas colored by value class.
 *
 * Renders spatial units and indicator values with Leaflet.
 *
 * A description, legend, value list, and place details provide text alternatives
 * to color, as required by WCAG 2.1 AA.
 */
@Component({
  selector: 'app-map',
  imports: [ImageExport],
  templateUrl: './map.component.html',
  styleUrls: ['./map.component.scss', './map-support.component.scss'],
})
export class MapView implements OnDestroy {
  private readonly designs = inject(DesignContext);
  private readonly designElement = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly dataset = input.required<Dataset>();
  readonly year = input.required<number>();
  readonly showExport = input(true);
  /** Places overlaid on the colored areas. */
  readonly places = input<Georesource[]>([]);
  readonly selectedAreaId = input<string | null>(null);
  readonly areaSelected = output<string>();

  private readonly container = viewChild.required<ElementRef<HTMLDivElement>>('karte');
  private leaflet?: L.Map;
  private readonly viewportRevision = signal(0);
  private readonly exportSelection = computed(() => ({
    dataset: this.dataset(),
    year: this.year(),
    places: this.places(),
    shown: this.shown(),
    selectedAreaId: this.selectedAreaId(),
    viewport: this.viewportRevision(),
  }));
  protected readonly exportState = () => this.exportSelection();
  protected readonly exportImage = async (current: () => boolean) => {
    const design = this.designs.forElement(this.designElement.nativeElement);
    const logo = this.designElement.nativeElement
      .closest('app-topic-view')
      ?.querySelector<HTMLImageElement>('img[data-organization-logo]');
    const dataset = this.dataset();
    const body = await mapImage(this.container().nativeElement, current);
    return captionedImage(
      body,
      {
        title: dataset.indicator.name,
        context: `${dataset.spatialLevel.name}, ${this.year()}, Einheit: ${dataset.indicator.unit || 'nicht angegeben'}. ${this.classification().description} ${this.classification().fallbackNotice}`,
        source: `${dataset.indicator.source || dataset.indicator.metadata?.source || 'nicht angegeben'}. Kartenhintergrund © OpenStreetMap`,
        legend: [
          ...this.classes().map((k, index, all) => ({
            text: `${this.bound(k, index === all.length - 1)} (${k.count} Gebiete)`,
            colour: k.colour,
          })),
          { text: 'Keine Angabe oder keine zugeordnete Klasse', colour: '#f3f4f6' },
          ...this.places().flatMap((g, index) =>
            this.isShown(g.id)
              ? [{ text: `${g.name} (${g.places.length} Orte)`, colour: this.colourOf(index) }]
              : []
          ),
        ],
      },
      design,
      logo
    );
  };
  private layer?: L.GeoJSON;
  private fittedDataset?: Dataset;
  private placeLayers: L.LayerGroup[] = [];

  /** Point layer colors, distinct from the area colors. */
  private static readonly PLACE_COLOURS = ['#1d4ed8', '#7c2d12', '#166534'];

  /**
   * Which georesources are currently drawn.
   *
   * Place layers start hidden so that the map initially shows only the indicator.
   * Readers can enable individual layers as needed.
   */
  protected readonly shown = signal<ReadonlySet<string>>(new Set());

  /** Turns one georesource on or off. */
  protected togglePlaces(id: string) {
    const next = new Set(this.shown());
    if (!next.delete(id)) next.add(id);
    this.shown.set(next);
  }

  protected isShown(id: string): boolean {
    return this.shown().has(id);
  }

  /** The color assigned to a georesource on the map and in the legend. */
  protected colourOf(nummer: number): string {
    return MapView.PLACE_COLOURS[nummer % MapView.PLACE_COLOURS.length]!;
  }

  /** A one-sentence map description for screen readers. */
  protected readonly mapDescription = computed(() => {
    const d = this.dataset();
    const places = this.places()
      .filter((g) => this.isShown(g.id))
      .map((g) => `${g.places.length} ${g.name}`)
      .join(', ');
    return (
      `Karte: ${d.indicator.name}, ${d.spatialLevel.name}, ${this.year()}, ` +
      `${d.rows.length} Gebiete nach Wert eingefärbt` +
      (places ? `, dazu die Standorte: ${places}` : '') +
      `. Die Zahlen stehen unter der Karte in Legende und Kartendatentabelle.`
    );
  });

  private readonly env = inject(EnvConfig);
  protected readonly classification = computed(() => {
    const data = this.dataset();
    return resolveClassification(
      data.rows.map((r) => valueFor(r, this.year())),
      data.indicator,
      this.env.design.maps
    );
  });
  protected readonly classes = computed(() => this.classification().classes);

  /** Whether the map shows categories. */
  protected readonly sortierend = computed(
    () => (this.dataset().indicator.categories?.length ?? 0) > 0
  );

  /** Format an area value as a category name or a number with a unit. */
  protected label(value: number | null): string {
    const i = this.dataset().indicator;
    if (!i.categories?.length) return `${format(value, i.decimals)} ${i.unit}`;
    if (value === null) return 'keine Angabe';
    return i.categories.find((k) => k.value === value)?.label ?? 'keine Angabe';
  }

  protected readonly attributeLabel = attributeLabel;
  protected readonly placeDetails = (details: Record<string, string>) => Object.entries(details);
  protected readonly placeSymbol = placeSymbol;

  constructor() {
    effect((onCleanup) => {
      const element = this.container().nativeElement;
      if (typeof ResizeObserver === 'undefined') return;
      let frame = 0;
      const observer = new ResizeObserver(() => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => this.synchronizeViewport());
      });
      observer.observe(element);
      onCleanup(() => {
        observer.disconnect();
        cancelAnimationFrame(frame);
      });
    });
    effect((onCleanup) => {
      const dataset = this.dataset();
      const classes = this.classes();
      const georesources = this.places();
      const el = this.container().nativeElement;
      if (!dataset) return;

      // Create the map and background tiles once, even when the effect runs again.
      if (!this.leaflet) {
        this.leaflet = L.map(el, { scrollWheelZoom: false });
        this.leaflet.on('movestart zoomstart resize', () =>
          this.viewportRevision.update((n) => n + 1)
        );
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '© OpenStreetMap',
          maxZoom: 18,
          crossOrigin: 'anonymous',
        }).addTo(this.leaflet);
      }

      this.layer?.remove();

      const features: GeoJSON.Feature[] = dataset.rows
        .filter((r) => r.area.geometry)
        .map((r) => ({
          type: 'Feature',
          geometry: r.area.geometry as GeoJSON.Geometry,
          properties: { id: r.area.id, name: areaLabel(r.area), value: valueFor(r, this.year()) },
        }));

      this.layer = L.geoJSON(
        { type: 'FeatureCollection', features: features } as GeoJSON.FeatureCollection,
        {
          style: (m) => {
            const value = (m?.properties as { value: number | null })?.value ?? null;
            const k = classOf(value, classes);
            return {
              fillColor: k?.colour ?? '#f3f4f6',
              fillOpacity: 0.78,
              color: '#4b5563',
              weight: 1,
            };
          },
          onEachFeature: (m, schicht) => {
            const p = m.properties as { id: string; name: string; value: number | null };
            const text = document.createElement('span');
            text.textContent = `${p.name}: ${this.label(p.value)}`;
            schicht.bindTooltip(text);
            schicht.on('click', () => this.areaSelected.emit(p.id));
            schicht.on('add', () => {
              const path = (schicht as L.Path).getElement();
              if (!path) return;
              path.setAttribute('tabindex', '0');
              path.setAttribute('role', 'button');
              path.setAttribute('aria-label', text.textContent!);
              path.addEventListener('keydown', (event) => {
                const key = (event as KeyboardEvent).key;
                if (key !== 'Enter' && key !== ' ') return;
                event.preventDefault();
                this.areaSelected.emit(p.id);
              });
            });
          },
        }
      ).addTo(this.leaflet);

      this.synchronizeViewport();

      // The pin shape follows the KomMonitor web client; coordinates come from the API.
      for (const layer of this.placeLayers) layer.remove();
      const shown = this.shown();
      this.placeLayers = georesources
        .map((g, nummer) => ({ g, nummer }))
        .filter(({ g }) => shown.has(g.id))
        .map(({ g, nummer }) => {
          const colour = this.colourOf(nummer);
          const group = L.layerGroup(
            g.places.map((o) => {
              const icon = document.createElement('div');
              icon.append(placePin(g, colour));
              const punkt = L.marker([o.latitude, o.longitude], {
                icon: L.divIcon({
                  html: icon,
                  className: 'place-pin',
                  iconSize: [32, 36],
                  iconAnchor: [16, 32],
                }),
                title: `${o.name}, ${g.name}`,
                alt: `${o.name}, ${g.name}`,
                keyboard: true,
              });
              const content = (fields: [string, string][]) => {
                const container = document.createElement('div');
                const title = document.createElement('strong');
                title.textContent = o.name;
                container.append(title);
                const groupName = document.createElement('div');
                groupName.textContent = g.name;
                container.append(groupName);
                for (const [name, value] of fields) {
                  const detail = document.createElement('div');
                  detail.textContent = `${attributeLabel(name)}: ${value}`;
                  container.append(detail);
                }
                return container;
              };
              const fields = Object.entries(o.details);
              punkt.bindTooltip(() => content(fields.slice(0, 4)));
              punkt.bindPopup(() => content(fields));
              return punkt;
            })
          );
          group.addTo(this.leaflet!);
          return group;
        });

      // Measure the container after layout so Leaflet fits the correct bounds.
      const map = this.leaflet;
      const resize = () => {
        if (!this.leaflet || this.leaflet !== map) return;
        this.synchronizeViewport();
      };
      const frame = requestAnimationFrame(resize);
      // Retry if fonts or images change the height after layout.
      const timer = setTimeout(resize, 350);
      onCleanup(() => {
        cancelAnimationFrame(frame);
        clearTimeout(timer);
      });
    });

    effect(() => {
      const selected = this.selectedAreaId();
      // Restore the highlight after data changes. Selection alone reuses areas and tiles.
      this.dataset();
      this.year();
      this.shown();
      this.places();
      this.layer?.eachLayer((layer) => {
        const polygon = layer as L.Path & { feature: GeoJSON.Feature };
        const active = polygon.feature.properties?.['id'] === selected;
        polygon.setStyle({ color: active ? '#111827' : '#4b5563', weight: active ? 3 : 1 });
        polygon.getElement()?.setAttribute('aria-pressed', String(active));
      });
    });
  }

  /** Hidden editor steps have no usable viewport. Fit once the real area can be measured. */
  private synchronizeViewport() {
    const map = this.leaflet;
    const element = this.container().nativeElement;
    if (!map || !this.layer || !element.clientWidth || !element.clientHeight) return;
    // Leaflet's size compensation keeps the geographical center and the user's zoom.
    map.invalidateSize({ pan: true, animate: false });
    const dataset = this.dataset();
    if (this.fittedDataset === dataset) return;
    const bounds = this.layer.getBounds();
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [12, 12], animate: false });
    } else if (!this.fittedDataset) {
      map.setView([51.45, 7.0], 11);
    }
    this.fittedDataset = dataset;
  }

  ngOnDestroy() {
    for (const layer of this.placeLayers) layer.remove();
    this.leaflet?.remove();
    this.leaflet = undefined;
  }

  protected bound(k: Class, letzte: boolean): string {
    if (k.label !== undefined) return k.label;
    const n = this.dataset().indicator.decimals;
    return `${format(k.from, n)} bis ${letzte ? '' : 'unter '}${format(k.to, n)}`;
  }
}
