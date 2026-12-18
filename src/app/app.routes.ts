import { OrganizationDesignSettings } from 'app/components/organization-design/organization-design.component';
import type { Routes } from '@angular/router';
import { Overview } from 'app/components/overview/overview.component';
import { ViewPage } from 'app/components/view-page/view-page.component';
import { Editorial } from 'app/components/editorial/editorial.component';
import { NoAccess } from 'app/components/no-access/no-access.component';
import { canEdit, nothingUnsaved } from 'app/guards/auth.guard';
import { NotFound } from 'app/components/not-found/not-found.component';

/**
 * Which address shows which content.
 *
 * The address is the source of truth, not some remembered state. The back
 * button, reloading, bookmarks and the shareable link all follow from that
 * without further effort.
 *
 * Links use stable view IDs so that renaming a topic view leaves existing links valid.
 */
export const routes: Routes = [
  {
    path: 'einstellungen/design',
    component: OrganizationDesignSettings,
    title: 'Organisationsdesign',
  },
  { path: '', component: Overview, title: 'KomMonitor Kompakt' },
  {
    path: 'ansicht/:id',
    component: ViewPage,
    title: 'Themenansicht · KomMonitor Kompakt',
  },
  {
    path: 'redaktion',
    component: Editorial,
    canActivate: [canEdit],
    canDeactivate: [nothingUnsaved],
    title: 'Themenansichten verwalten · KomMonitor Kompakt',
  },
  {
    path: 'kein-zugriff',
    component: NoAccess,
    title: 'Kein Zugriff · KomMonitor Kompakt',
  },
  { path: '**', component: NotFound, title: 'Seite nicht verfügbar · KomMonitor Kompakt' },
];
