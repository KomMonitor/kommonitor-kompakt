# KomMonitor Kompakt

Angular-Frontend mit Viewer, Suche, Redaktion, zentraler Themen-/Medienablage und lokaler Bild-/PDF-Ausgabe. Die Redaktion verlangt persönliche Keycloak-Anmeldung. Reales Deployment, Kundenkonten und Bestandsrechte bleiben gesondert zu prüfen.

## Isoliert installieren und starten

Im Verzeichnis kommonitor-kompakt einer eigenen Arbeitskopie mit unveränderter package-lock.json und ohne vorhandene node_modules ausführen. Abhängigkeiten weder kopieren noch verknüpfen. Geprüft auf Windows x64 mit Node 24.16.0 und npm 11.13.0. Das Manifest nennt npm 11.19.0 als packageManager, diese genaue Fassung wurde hier nicht getestet. Die installierte CLI 21.2.24 erlaubt Node ^20.19.0, ^22.12.0 oder ab 24.0.0. Andere Kombinationen sind hier unbelegt.

PowerShell, ohne gemeinsame Git-Hooks zu ändern.

```powershell
$env:HUSKY = '0'
npm.cmd ci --prefer-offline --no-audit --no-fund
npm.cmd run build
node --test --test-isolation=none scripts/local-preview.test.cjs
npm.cmd run start:local
```

Unter anderen Shells HUSKY=0 entsprechend für die Installation setzen und npm statt npm.cmd verwenden. Ein vollständig vorhandener Cache erlaubt zunächst npm ci --offline --no-audit --no-fund. Fehlende Pakete erfordern einen Registrydownload. Es wurde kein Audit ausgeführt.

Die Anwendung läuft unter http://127.0.0.1:8018. Alternativer Port mit npm run start:local -- 8020. Beenden mit Strg+C. Nach Quelländerungen erneut npm run build ausführen und neu laden. start:local baut nicht selbst. npm run build erneuert public/build-info.json mit Revision, Arbeitszustand und Fingerabdruck der Angular-Eingaben einschließlich dev-assets/app-config.json. Direkte ng-Aufrufe erneuern den Marker nicht.

Der lokale Server liefert ausschließlich dist/kompakt/browser und eine eigene Laufzeitkonfiguration. Backend, Client Config und SSO zeigen auf denselben lokalen Ursprung und antworten mit HTTP 503. Kein Proxy, kein Erfolgsmock, keine Zugangsdaten. Die lokale CSP beschränkt externe Netzwerk-, Bild- und Framequellen auch bei alten Browserentwürfen. Externe Karten und Medien stehen nicht zur Verfügung. Übersicht und verständliche Lade-/Anmeldefehler sind erwartbar. Dieser Modus enthält keinen mit Testdaten gefüllten Backenddemonstrator.

## Konfiguration und Referenzbetrieb

public/config/app-config.json enthält die Auslieferungsvorgaben. npm start startet den Angular-Entwicklungsserver mit dev-assets/app-config.json für die gemeinsame lokale Referenzumgebung. Der Einstieg lautet http://localhost:4200; Anmelden öffnet den regulären Keycloak unter http://localhost:28080. Die Redaktion ist anschließend über Ansichten verwalten erreichbar. Dieser Einstieg kontaktiert Referenzdienste und gehört nicht zum isolierten Start. Ohne ladbare Datei verwendet EnvConfig die Auslieferungsvorgaben. Für eine separat beauftragte Integration müssen alle Werte bewusst gesetzt werden. Es gibt keinen simulierten Login und kein Startprofil, das eine Anmeldung umgeht.

- dataManagementUrl bezeichnet die API-Basisadresse.
- keycloakUrl, keycloakRealm und keycloakClientId konfigurieren den vorhandenen Adapter mit PKCE und check-sso. Keine Kennwörter oder Client-Secrets in die öffentliche Datei schreiben.
- clientConfigUrl lädt optionale Installationsvorgaben. Ein leerer Wert deaktiviert den Abruf.
- topicViewsApiUrl bezeichnet die zentrale Themen- und Medienablage. Die lokale Entwicklung verwendet http://localhost:28088/api/topic-views. Fehlende oder ungültige Werte führen zu einem verständlichen Konfigurationsfehler und niemals zu stiller Browserablage.
- dataSource ist eine angezeigte Quellenbezeichnung, kein Herkunfts-/Rechtenachweis.
- intendedProductUrl bezeichnet die vorgesehene Adresse, kein Deploymentnachweis.

Die Entwicklungsvorgaben nennen localhost auf Port 28085 für Data Management, localhost auf Port 28080 für Keycloak und localhost auf Port 28088 für Client Config und Themenablage. Der JWT-Aussteller muss genau der zentralen Referenzkonfiguration entsprechen. Dienste, Originfreigaben, Realm-/Clientfreigaben und reale Benutzerrechte werden durch einen erfolgreichen lokalen Build nicht belegt. Für den isolierten Start sind keine Änderungen an Hosts-Datei oder Bestandskonfiguration nötig.

## Ablage und Prüfungen

Themenansichten und Medien werden über die zentrale Themenablage gelesen und geschrieben. Der öffentliche Katalog liefert veröffentlichte Ansichten, der getrennte Redaktionszugang verlangt eine gültige persönliche Sitzung und passende Organisationsrolle. Vorhandene Browserentwürfe bleiben erhalten, werden aber weder als zentrale Veröffentlichungen ausgegeben noch automatisch übernommen. Eigene Kategorien können weiterhin browserlokal geführt werden und benötigen zum Ändern eine berechtigte Sitzung. LocalViewStore und sein Parser liegen unter services/view-store/testing und bleiben über den bisherigen Export für isolierte Tests verfügbar. Produktprovider verwenden ausschließlich die zentralen Ablagen. BrowserViewBackup und der bestehende Speicherschlüssel bleiben zur Sicherung alter Browserbestände erhalten.

Konfiguration, optionale Installationsvorgaben und Datenleseabrufe werden einschließlich Antwortinhalt nach 15 Sekunden abgebrochen. Zentrale Themen-, Entwurfs- und Bildleseabrufe melden dabei einen Zeitlimitfehler. Die Sitzungserneuerung ist auf zehn Sekunden begrenzt und sperrt bei Fehlern den bestehenden Zugang. Der optionale Buildmarker läuft im Hintergrund mit drei Sekunden Frist und blockiert den Anwendungsstart nicht. Ein fehlender Marker bleibt als unbestätigter Buildstand erkennbar. Diese Grenzen lösen keine automatischen Wiederholungen oder lokalen Ablageersatz aus. Schreibvorgänge behalten ihre bisherige Behandlung ungewisser Ergebnisse.

```powershell
npm.cmd run check:local
npm.cmd run inventory:check
```

check:local führt Marker-/Umgebungsprüfungen, Angular-Tests, Markerzeugung, Produktionsbuild, den echten HTTP-Test des lokalen Servers und Lint aus. Referenzkennwortschlüssel werden aus der Kindumgebung entfernt. Fünf Referenztests benötigen einen separat beauftragten Backendstand und bleiben übersprungen. Keine Zugangsdatei wird automatisch gelesen. npm test allein ersetzt diese Isolation nicht.

Bekannte Grenzen sind Bundle-/Stylebudgets und CommonJS-Warnungen. Grüne Jest-Tests bestätigen keine reale Daten-/SSO-/Rechteintegration oder ein erfolgreiches Deployment.

## Vorläufiges Lizenzinventar

npm run inventory:generate erzeugt das maschinenlesbare Inventar aus Manifest, Lockdatei, installierten Versionen und vorhandenen Hinweisen. npm run inventory:check vergleicht es erneut. Der Check ist an die dokumentierte Node-/Plattforminstallation gebunden. Abweichende Plattformen benötigen ein separat bewertetes Inventar. Alle Lockpakete einschließlich nicht installierter optionaler Plattformpakete werden geführt. Dies ist keine genaue Browserbundle-Stückliste und keine Lizenzfreigabe.

Herkunft, Schrift- und Assethinweise, offene Lizenzfragen und Nachweise stehen im [Lizenzinventar](lieferung/README.md). Die abschließende Lizenzprüfung, die Auslieferungsstückliste und die vollständige unabhängige Installation stehen noch aus.
