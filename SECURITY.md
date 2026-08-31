# Security Policy

## Supported deployment model

This repository is a static research/demo application. The public build intentionally contains no Gemini or Twelve Data credentials. Never add service secrets to HTML, browser JavaScript, a client-readable environment file, or Git history.

Production integrations must place privileged API calls behind a server-side endpoint that:

- Reads credentials from a managed secret store
- Authenticates and authorizes each caller
- Validates request payloads
- Applies quotas and rate limits
- Returns only the minimum data required by the browser
- Avoids logging credentials, authorization headers, or sensitive portfolio contents

Firebase web configuration is a public project identifier, not an authorization mechanism. Cloud data must be protected by Firebase Authentication, the committed UID-scoped Firestore rules, restricted Firebase API keys, and Firebase App Check.

## Before deployment

1. Enable Google as a Firebase Authentication provider.
2. Deploy `firestore.rules` and verify them with the Firebase Emulator Suite.
3. Configure authorized domains for Firebase Authentication.
4. Restrict the Firebase browser key to required Firebase APIs and approved web origins.
5. Enable Firebase App Check for the production site.
6. Keep Gemini and market-data features disabled until server-side proxy endpoints exist.
7. Enable GitHub secret scanning, push protection, and Dependabot alerts.
8. Review third-party data-sharing and publish an appropriate privacy notice before accepting real portfolio information.

## Reporting a vulnerability

Do not open a public issue containing a credential, personal portfolio data, or exploit payload. Contact the repository owner privately through their GitHub profile and include the affected component, reproduction steps, and potential impact.
