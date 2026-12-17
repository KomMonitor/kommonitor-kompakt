import { InjectionToken, inject } from '@angular/core';
import { DataManagement } from 'app/services/data-management/data-management.service';
import { type ViewStore } from 'app/services/view-store/view-store.service';
import { LocalTagCatalog, type TagCatalog } from 'app/services/tag-catalog/tag-catalog.service';
import { Auth } from 'app/services/auth/auth.service';
import { EnvConfig } from 'app/services/env-config/env-config.service';
import { PublishedViewStore } from 'app/services/view-store/published-view-store';
import { EditorialViewStore } from 'app/services/view-store/editorial-view-store';

/**
 * Provides the two services every page needs.
 *
 * Deliberately through tokens rather than Angular classes: the data layer
 * and the view store should work without a framework, so that they stay
 * testable and can be reused elsewhere later. Angular learns how to build
 * them here and nowhere else.
 */
export const DATA_MANAGEMENT = new InjectionToken<DataManagement>('Datenhaltung');
export const VIEW_STORE = new InjectionToken<ViewStore>('Ansichtenablage');
/** Protected drafts are never provided through the public viewer's VIEW_STORE. */
export const EDITORIAL_VIEW_STORE = new InjectionToken<EditorialViewStore | null>(
  'Zentrale Entwürfe',
  {
    providedIn: 'root',
    factory: () => {
      const url = inject(EnvConfig).topicViewsApiUrl;
      return new EditorialViewStore(url, inject(Auth));
    },
  }
);
export const TAG_CATALOG = new InjectionToken<TagCatalog>('Kategorienkatalog');

export const PROVIDERS = [
  {
    provide: DATA_MANAGEMENT,
    useFactory: () => {
      // When signed out, token() returns null and the data layer takes
      // the public endpoints by itself.
      const auth = inject(Auth);
      return new DataManagement({
        baseUrl: inject(EnvConfig).dataManagementUrl,
        token: () => auth.readerToken(),
        accessEpoch: () => auth.accessEpoch(),
      });
    },
  },
  {
    provide: VIEW_STORE,
    useFactory: (): ViewStore => {
      const auth = inject(Auth);
      const url = inject(EnvConfig).topicViewsApiUrl;
      return new PublishedViewStore(url, {
        token: () => auth.readerToken(),
        accessEpoch: () => auth.accessEpoch(),
      });
    },
  },
  // The catalog gets its vocabulary from the same data source as the topic views.
  {
    provide: TAG_CATALOG,
    useFactory: (): TagCatalog => {
      const views = inject(VIEW_STORE);
      return new LocalTagCatalog(inject(DATA_MANAGEMENT), () => views.all());
    },
  },
];
