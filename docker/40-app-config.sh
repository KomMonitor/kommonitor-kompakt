#!/bin/sh
# Generate config/app-config.json from environment variables at container startup.
# Defaults match public/config/app-config.json in the repository.
set -eu

ziel=/usr/share/nginx/html/config/app-config.json

# Explicit full-config mount. Validate before touching the served file.
if [ -n "${KOMPAKT_APP_CONFIG_FILE:-}" ]; then
  [ -f "$KOMPAKT_APP_CONFIG_FILE" ] && [ -r "$KOMPAKT_APP_CONFIG_FILE" ] || {
    echo "Configured app config file is missing or unreadable" >&2; exit 1;
  }
  jq -s -e 'length == 1 and (.[0] | type == "object" and ([.dataManagementUrl, .keycloakUrl, .keycloakRealm, .keycloakClientId, .clientConfigUrl, .dataSource] | all(type == "string" and length > 0)))' "$KOMPAKT_APP_CONFIG_FILE" >/dev/null || {
    echo "Configured app config file is invalid" >&2; exit 1;
  }
  mkdir -p "$(dirname "$ziel")"
  install -m 0644 "$KOMPAKT_APP_CONFIG_FILE" "$ziel.tmp"
  mv "$ziel.tmp" "$ziel"
  echo "$0: mounted installation configuration applied"
  exit 0
fi

# Profiles apply only to generated configuration. A full installation mount above
# remains authoritative. Profile names are bounded, never interpreted as paths.
profil_dir=/usr/share/nginx/html/config/examples
profil=
case "${KOMPAKT_DESIGN_PROFILE:-}" in
  '') ;;
  essen) profil="$profil_dir/design-essen.json" ;;
  *) echo "Unknown installation design profile" >&2; exit 1 ;;
esac
if [ -n "$profil" ]; then
  [ -f "$profil" ] && [ -r "$profil" ] || {
    echo "Installation design profile is missing or unreadable" >&2; exit 1;
  }
  jq -s -e 'length == 1 and (.[0] | type == "object" and (.design | type == "object"))' "$profil" >/dev/null || {
    echo "Installation design profile is invalid" >&2; exit 1;
  }
fi

# Escape backslashes and quotes when writing a JSON string.
json() {
  printf '"%s"' "$(printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g')"
}

mkdir -p "$(dirname "$ziel")"
cat > "$ziel.tmp" <<JSON
{
  "intendedProductUrl": $(json "${KOMPAKT_PRODUCT_URL:-https://kommonitor-kompakt.review.hw.ag/}"),
  "dataManagementUrl": $(json "${KOMPAKT_DATA_MANAGEMENT_URL:-http://localhost:8085}"),
  "keycloakUrl": $(json "${KOMPAKT_KEYCLOAK_URL:-http://keycloak:8080}"),
  "keycloakRealm": $(json "${KOMPAKT_KEYCLOAK_REALM:-kommonitor}"),
  "keycloakClientId": $(json "${KOMPAKT_KEYCLOAK_CLIENT_ID:-kommonitor-web-client}"),
  "clientConfigUrl": $(json "${KOMPAKT_CLIENT_CONFIG_URL:-http://localhost:8088}"),
  "topicViewsApiUrl": $(json "${KOMPAKT_TOPIC_VIEWS_API_URL:-${KOMPAKT_CLIENT_CONFIG_URL:-http://localhost:8088}/api/topic-views}"),
  "dataSource": $(json "${KOMPAKT_DATA_SOURCE:-Stadt Essen, offene Daten aus kommonitor.essen.de}")
}
JSON
if [ -n "$profil" ]; then
  jq --slurpfile profile "$profil" '.design = $profile[0].design' "$ziel.tmp" > "$ziel.design.tmp"
  mv "$ziel.design.tmp" "$ziel.tmp"
fi
chmod 0644 "$ziel.tmp"
mv "$ziel.tmp" "$ziel"
echo "$0: $ziel geschrieben (Datenverwaltung ${KOMPAKT_DATA_MANAGEMENT_URL:-http://localhost:8085})"
