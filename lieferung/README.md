# Frontend-Lieferinventare

frontend.cdx.json ist die deterministische CycloneDX-1.5-Stückliste aus package.json und package-lock.json. Sie umfasst auch Build-, Test- und optionale Abhängigkeiten, keine alleinige Browserbundle-, Container- oder Backendstückliste.

Aus kommonitor-kompakt mit node scripts/dependency-inventory.cjs --sbom-only --output lieferung/frontend.cdx.json erzeugen und mit npm run sbom:check vergleichen. Beide Schritte benötigen weder installierte Pakete noch Netzwerkzugriff.

dependency-inventory.json wurde am 30.10.2026 mit dem lokal installierten Windows-x64-Paketbestand und Node v24.16.0 neu erzeugt und durch inventory:check vollständig verglichen. Es erfasst 1598 Lockpakete, davon 1419 lokal installiert, einschließlich Quell-, Asset- und Noticehashes. Die neuen TTF-Fassungen der vorhandenen Fira-Sans-OFL-Schriften und ihre Herkunftsdatei sind enthalten. Der Zeichensatz und sämtliche Glyphenkoordinaten sind gegenüber den vorhandenen WOFF2-Dateien identisch. public/fonts/PDF-FONT-SOURCES.txt beschreibt Konvertierung, Hashes und PDF-Zuordnung. Die npm-basierte CycloneDX-Stückliste bleibt bei unverändertem Manifest und Lock unverändert und wurde separat erfolgreich verglichen. Ein Assetinventar ersetzt keine rechtliche Gesamtfreigabe.

Lizenzdeklarationen und rightsReview sind ungeprüfte Metadaten. Die Produktlizenz ist als Apache-2.0 gekennzeichnet; Logo-/Assetrechte, vollständige Noticepflichten und Container-/OS-Inventar bleiben offen. Herkunft und Lizenzgrenzen stehen in ../../okf/b1-start-lizenzen.md, die eingebetteten PDF-Schriften in ../../okf/b1-pdf-export.md. Lizenzdateien liegen unter ../public/fonts und ../public/third-party.


Die erzeugte public/build-info.json ist aus dem Quell-/Assetinventar ausgenommen. Ihre Revision und ihr Quelldigest werden am tatsächlichen gebauten Artefakt durch das Deploymentgate geprüft. Dadurch bleibt das Quelleninventar bei einem neuen sauberen Commit prüfbar, ohne eine zyklische Revision-Hash-Bindung zu erzeugen.
