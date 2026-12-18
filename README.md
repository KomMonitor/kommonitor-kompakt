# KomMonitor Kompakt

KomMonitor Kompakt is an accessible Angular frontend for KomMonitor. It shows curated topic views with key figures, charts, a map, media and PDF or image export, and offers an editorial area to create and publish these views. The editorial area requires a personal Keycloak sign-in.

## Requirements

Node.js ^20.19.0, ^22.12.0 or 24 and later, as required by the Angular CLI 21. The manifest declares npm 11 as package manager. Builds and tests were run on Node 24.

## Install and start

Install the dependencies:

```sh
npm ci --no-audit --no-fund
```

Start the development server:

```sh
npm start
```

`npm start` runs the Angular development server with `dev-assets/app-config.json`, which points to a local KomMonitor stack. As in the KomMonitor Docker setup, Keycloak is expected at `http://keycloak:8080`, so add a hosts entry for `keycloak`. Sign-in opens the configured Keycloak, and editors reach the editorial area through "Ansichten verwalten".

Build the production bundle:

```sh
npm run build
```

`npm run build` also writes `public/build-info.json` with the revision, the working tree state and a fingerprint of the Angular inputs. Direct `ng` calls do not renew this marker.

## Configuration

`public/config/app-config.json` holds the delivery defaults. The container image writes this file on start from environment variables. Without a readable file the app uses the built-in defaults.

- `dataManagementUrl` is the base address of the KomMonitor Data Management API.
- `keycloakUrl`, `keycloakRealm` and `keycloakClientId` configure the Keycloak adapter with PKCE and check-sso. Never put passwords or client secrets into this public file.
- `clientConfigUrl` loads optional installation defaults. An empty value disables the request.
- `topicViewsApiUrl` is the central store for topic views and media. Missing or invalid values lead to a readable configuration error, never to silent browser storage.
- `dataSource` is the data source label shown to users.
- `intendedProductUrl` is the optional public address shown in the build information. Set `KOMPAKT_PRODUCT_URL` for the container or set the field in a full configuration mount. The container leaves the address empty by default.

## Container

```sh
docker build -t kommonitor-kompakt .
docker run --rm -p 127.0.0.1:8080:80 kommonitor-kompakt
```

`.gitattributes` keeps shell scripts such as `docker/40-app-config.sh` on LF line endings. Set `KOMPAKT_DATA_MANAGEMENT_URL`, `KOMPAKT_KEYCLOAK_URL`, `KOMPAKT_KEYCLOAK_REALM`, `KOMPAKT_KEYCLOAK_CLIENT_ID`, `KOMPAKT_CLIENT_CONFIG_URL`, `KOMPAKT_TOPIC_VIEWS_API_URL` and `KOMPAKT_DATA_SOURCE` to fit the installation. `KOMPAKT_DESIGN_PROFILE=essen` selects the optional Essen map design. A complete configuration file mounted at the path specified by `KOMPAKT_APP_CONFIG_FILE` takes precedence over generated configuration and profile settings.

## Storage

Topic views and media are read from and written to the central topic view store. The public catalog returns published views. The editorial endpoint requires a valid personal session and a matching organization role. Existing browser drafts stay in browser storage. The application uses the central store. `LocalViewStore` under `services/view-store/testing` is only used by tests.

Configuration, installation defaults and data reads are aborted after 15 seconds, including the response body. Session refresh is limited to ten seconds and blocks the existing access on failure. The optional build marker loads in the background with a three second limit and never delays the start. These limits trigger no automatic retries and no local fallback storage.

## Checks

```sh
npm run typecheck
npm test
npm run lint
npm run format:check
npm run test:scripts
npm run build
```

Five integration tests need a running backend and are skipped. `test:scripts` checks the container start script; its JSON filter tests need `jq` and are skipped without it. Known build warnings concern bundle budgets and CommonJS dependencies.

## License

Apache License 2.0, see [LICENSE](LICENSE). Font and asset origins are documented in the notices under `public/fonts/` and `public/third-party/`.
