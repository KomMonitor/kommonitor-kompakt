// Keycloak's silent check-sso callback only communicates with its own origin.
parent.postMessage(location.href, location.origin);
