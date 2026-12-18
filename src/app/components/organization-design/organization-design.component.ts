import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  OnDestroy,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Auth } from 'app/services/auth/auth.service';
import { EnvConfig } from 'app/services/env-config/env-config.service';
import {
  applyInstallationDesign,
  type DesignTokens,
} from 'app/services/env-config/installation-design';
import {
  effectiveDesign,
  normalizeLogo,
  organizationDesign,
  type DesignSnapshot,
  type OrganizationDesign,
} from 'app/services/organization-design/organization-design';
import {
  OrganizationDesignService,
  OrganizationDesignError,
} from 'app/services/organization-design/organization-design.service';

@Component({
  selector: 'app-organization-design',
  imports: [FormsModule, RouterLink],
  templateUrl: './organization-design.component.html',
  styleUrl: './organization-design.component.scss',
})
export class OrganizationDesignSettings implements OnDestroy {
  protected readonly auth = inject(Auth);
  private readonly env = inject(EnvConfig);
  private readonly service = inject(OrganizationDesignService);
  protected readonly organizations = signal<string[]>([]);
  protected readonly globalAdmin = signal(false);
  protected readonly organization = signal('');
  protected readonly selectedOrganization = signal('');
  protected readonly busy = signal(false);
  protected readonly ready = signal(false);
  protected readonly error = signal('');
  protected readonly status = signal('');
  protected readonly draft = signal<OrganizationDesign>(this.initial());
  protected readonly validation = computed(() => {
    try {
      organizationDesign(this.draft());
      return '';
    } catch (error) {
      return error instanceof Error ? error.message : 'Prüfen Sie die Eingaben.';
    }
  });
  protected readonly primaryKeys: (keyof DesignTokens)[] = ['primary', 'accent'];
  protected readonly otherKeys: (keyof DesignTokens)[] = [
    'primaryText',
    'text',
    'mutedText',
    'surface',
    'background',
    'softSurface',
    'insightSurface',
    'border',
    'strongBorder',
  ];
  protected readonly labels: Record<keyof DesignTokens, string> = {
    primary: 'Hauptfarbe',
    accent: 'Akzentfarbe',
    primaryText: 'Markentext',
    text: 'Text',
    mutedText: 'Nebentext',
    surface: 'Fläche',
    background: 'Hintergrund',
    softSurface: 'Abgesetzte Fläche',
    insightSurface: 'Hinweisfläche',
    border: 'Rahmen',
    strongBorder: 'Starker Rahmen',
  };
  private readonly preview = viewChild<ElementRef<HTMLElement>>('brandPreview');
  private snapshot: DesignSnapshot | null = null;
  private generation = 0;
  private destroyed = false;
  private organizationsEpoch: number | undefined;

  constructor() {
    let previousEpoch = this.auth.accessEpoch();
    effect(() => {
      const epoch = this.auth.accessEpoch();
      if (epoch === previousEpoch) return;
      previousEpoch = epoch;
      untracked(() => this.clear());
    });
    effect(() => {
      const epoch = this.auth.accessEpoch();
      const signedIn = this.auth.signedIn();
      if (!signedIn || this.organizationsEpoch === epoch) return;
      untracked(() => {
        this.organizationsEpoch = epoch;
        void this.loadOrganizations();
      });
    });
    effect(() => {
      const root = this.preview()?.nativeElement;
      const draft = this.draft();
      if (root) {
        let design = this.env.design;
        try {
          design = effectiveDesign(design, organizationDesign(draft));
        } catch {
          /* Keep readable base while editing invalid values. */
        }
        applyInstallationDesign(design, root);
      }
    });
  }
  private initial(): OrganizationDesign {
    const { name, subtitle, font, tokens } = this.env.design;
    return { name, subtitle, font, tokens: { ...tokens }, logo: '' };
  }
  private clear(): void {
    this.generation++;
    this.snapshot = null;
    this.ready.set(false);
    this.busy.set(false);
    this.organization.set('');
    this.selectedOrganization.set('');
    this.organizations.set([]);
    this.globalAdmin.set(false);
    this.error.set('');
    this.status.set('');
    this.draft.set(this.initial());
  }
  protected async loadOrganizations(): Promise<void> {
    const generation = ++this.generation;
    this.busy.set(true);
    this.error.set('');
    try {
      const result = await this.service.organizations();
      if (!this.current(generation)) return;
      this.organizations.set(result.organizations);
      this.globalAdmin.set(result.globalAdmin);
      if (!result.globalAdmin && !result.organizations.length)
        this.error.set('Für Organisationsdesign benötigen Sie Organisationsadministrationsrechte.');
    } catch (error) {
      if (this.current(generation)) this.error.set(this.message(error));
    } finally {
      if (this.current(generation)) this.busy.set(false);
    }
  }
  protected choose(value: string): void {
    this.generation++;
    this.organization.set(value);
    this.selectedOrganization.set('');
    this.snapshot = null;
    this.ready.set(false);
    this.status.set('');
    this.error.set('');
    this.draft.set(this.initial());
  }
  protected async load(): Promise<void> {
    const organization = this.organization().trim();
    if (
      !organization ||
      this.busy() ||
      (!this.globalAdmin() && !this.organizations().includes(organization))
    )
      return;
    const generation = ++this.generation;
    this.snapshot = null;
    this.ready.set(false);
    this.draft.set(this.initial());
    this.busy.set(true);
    this.error.set('');
    this.status.set('');
    try {
      const result = await this.service.get(organization);
      if (!this.current(generation)) return;
      this.accept(organization, result);
    } catch (error) {
      if (this.current(generation)) this.error.set(this.message(error));
    } finally {
      if (this.current(generation)) this.busy.set(false);
    }
  }
  private accept(organization: string, snapshot: DesignSnapshot): void {
    this.snapshot = snapshot;
    this.selectedOrganization.set(organization);
    this.draft.set(
      snapshot.design
        ? { ...snapshot.design, tokens: { ...snapshot.design.tokens } }
        : this.initial()
    );
    this.ready.set(true);
    this.status.set(
      snapshot.design
        ? 'Organisationsdesign geladen.'
        : 'Für diese Organisation gilt der Installationsstandard.'
    );
  }
  protected update(key: 'name' | 'subtitle' | 'font' | 'logo', value: string): void {
    this.draft.update((draft) => ({ ...draft, [key]: value }));
    this.status.set('');
  }
  protected colour(key: keyof DesignTokens, value: string): void {
    this.draft.update((draft) => ({ ...draft, tokens: { ...draft.tokens, [key]: value } }));
    this.status.set('');
  }
  protected async logo(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || this.busy()) return;
    const generation = this.generation;
    this.busy.set(true);
    this.error.set('');
    try {
      const value = await normalizeLogo(file);
      if (this.current(generation)) this.update('logo', value);
    } catch (error) {
      if (this.current(generation)) this.error.set(this.message(error));
    } finally {
      input.value = '';
      if (this.current(generation)) this.busy.set(false);
    }
  }
  protected async save(reset = false): Promise<void> {
    const snapshot = this.snapshot,
      organization = this.selectedOrganization();
    if (!snapshot || !this.ready() || this.busy() || !organization || (!reset && this.validation()))
      return;
    const generation = this.generation;
    this.busy.set(true);
    this.error.set('');
    this.status.set('');
    try {
      const result = reset
        ? await this.service.reset(organization, snapshot.revision)
        : await this.service.save(
            organization,
            snapshot.revision,
            organizationDesign(this.draft())
          );
      if (!this.current(generation)) return;
      this.accept(organization, result);
      this.status.set(
        reset
          ? 'Zurückgesetzt. Der Installationsstandard gilt.'
          : 'Organisationsdesign gespeichert.'
      );
    } catch (error) {
      if (!this.current(generation)) return;
      this.error.set(this.message(error));
      if (error instanceof OrganizationDesignError && error.status === 409) {
        this.ready.set(false);
        this.snapshot = null;
        this.draft.set(this.initial());
        try {
          const result = await this.service.get(organization);
          if (this.current(generation)) {
            this.accept(organization, result);
            this.error.set(
              'Das Design wurde inzwischen geändert. Die aktuelle Serverversion ist geladen. Prüfen Sie diese vor einer neuen Änderung.'
            );
          }
        } catch (reloadError) {
          if (this.current(generation)) this.error.set(this.message(reloadError));
        }
      } else if (error instanceof OrganizationDesignError && error.uncertain) {
        this.ready.set(false);
        this.snapshot = null;
      }
    } finally {
      if (this.current(generation)) this.busy.set(false);
    }
  }
  private current(generation: number): boolean {
    return !this.destroyed && generation === this.generation;
  }
  private message(error: unknown): string {
    return error instanceof Error ? error.message : 'Das Design konnte nicht verarbeitet werden.';
  }
  ngOnDestroy(): void {
    this.destroyed = true;
    this.generation++;
  }
}
