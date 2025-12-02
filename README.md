# Salesforce OAuth 2.0 PKCE (Angular Standalone)

This Angular 17+ standalone app demonstrates a manual OAuth 2.0 Authorization Code Flow with PKCE for Salesforce, without external auth libraries. It generates a `code_verifier` and `code_challenge` client-side, redirects to Salesforce, exchanges the returned code for an access token, and then queries Accounts.

---
## Why PKCE?
PKCE (Proof Key for Code Exchange) augments the standard Authorization Code flow to protect public clients (SPAs / native apps) that cannot safely store a client secret. It mitigates authorization code interception attacks by binding the authorization request and the token exchange through a one-time secret (`code_verifier`).

---
## PKCE vs Salesforce Web Server Flow
| Aspect | PKCE Authorization Code (This) | Web Server Flow (Classic) |
|--------|--------------------------------|---------------------------|
| Client Type | Public (no secret, browser) | Confidential (server) |
| Client Secret | Not used | Required and sent in token request |
| Extra Parameters | `code_challenge`, `code_challenge_method` | None |
| Security Benefit | Prevents code interception & replay | Relies on secret confidentiality |
| Token Exchange Location | Browser (JS) with `code_verifier` | Backend server with client secret |
| Appropriate For | SPAs / Mobile clients | Server-side apps (Node, Java, .NET) |
| Risk If Misused | Access token in browser storage | Secret leaks if placed in SPA |

Web Server Flow alone is unsafe in a pure SPA because you would have to embed the client secret—exposing it publicly. PKCE drops the need for the secret and introduces a one-time binding between the auth request and token exchange.

---
## Flow Overview
1. Generate random `code_verifier` (high entropy, stored in `localStorage`).
2. Compute `code_challenge = BASE64URL(SHA256(code_verifier))`.
3. Redirect user to: `https://login.salesforce.com/services/oauth2/authorize` with:
	- `response_type=code`
	- `client_id`
	- `redirect_uri`
	- `code_challenge`
	- `code_challenge_method=S256`
4. User authenticates & authorizes; Salesforce redirects back with `?code=...`.
5. App reads `code` from URL, retrieves stored `code_verifier`, POSTs to `/services/oauth2/token` with:
	- `grant_type=authorization_code`
	- `code`
	- `client_id`
	- `redirect_uri`
	- `code_verifier`
6. Receives `access_token` + `instance_url` → stores in memory / `localStorage`.
7. Performs API calls (SOQL query) using `Authorization: Bearer <access_token>`.

If the code is intercepted during step 4, it is useless without the original `code_verifier` (never sent during authorization, only in the token exchange).

---
## Security Notes
- Treat `access_token` as sensitive. Prefer in-memory storage; `localStorage` used here for simplicity.
- Avoid refresh tokens in a pure SPA unless you implement secure rotation patterns or a backend token handler.
- Consider adding logout + token revocation (`/services/oauth2/revoke`) for completeness.
- Use HTTPS always in production; redirect URIs must exactly match the Connected App settings.

---
## Project Files
- `src/app/auth.service.ts` – PKCE generation, authorization redirect, token exchange, account query.
- `src/app/app.ts` / `app.html` – UI: login, fetch accounts, logout.
- `src/proxy.conf.js` – Dynamic proxy: `/services` → login, `/data` → instance URL (set via `SF_INSTANCE_URL`).
- `angular.json` – Dev-server configured with proxy + port 8080.

---
## Configure
1. Salesforce Connected App settings:
	- Callback URL: `http://localhost:8080/callback` (or your chosen path).
	- OAuth Scopes: Include `Access and manage your data (api)`.
	- (Optional) Enable refresh token if you plan to extend.
2. In `src/app/auth.service.ts` set:
	- `clientId` to Connected App Consumer Key.
	- `redirectUri` to your registered callback.
3. For dynamic orgs, start dev server with environment var:
	```cmd
	set SF_INSTANCE_URL=https://<your-instance>.my.salesforce.com
	npm start
	```
4. If you prefer no proxy in production:
	- Add your origin (e.g. `https://app.example.com`) under Salesforce Setup > CORS.
	- Switch data calls to direct `https://<instance>/services/data/...` requests.

---
## Running Locally
```cmd
npm install
npm start
```
Then:
1. Click "Login to Salesforce".
2. Authenticate; redirected back with `?code=...`.
3. App auto-exchanges code; UI shows Logged in.
4. Click "Get 100 Accounts" to list Account records.

---
## PKCE Implementation Details
Snippet outlines in `AuthService`:
```ts
// 1. Verifier
const verifier = this.generateCodeVerifier();
// 2. Challenge
const challenge = await this.createCodeChallenge(verifier); // SHA-256 + base64url
// 3. Authorize redirect
window.location.href = `/services/oauth2/authorize?...&code_challenge=${challenge}&code_challenge_method=S256`;
// 4. Token exchange
POST /services/oauth2/token (x-www-form-urlencoded) with code_verifier
```
Base64 URL encoding removes padding and swaps `+` → `-`, `/` → `_` per RFC 7636.

---
## Differences Summarized
- **Web Server Flow**: Requires client secret; meant for server-side apps; not safe to embed secret in SPA; vulnerable to code interception if secret compromised.
- **PKCE Flow**: No secret; adds dynamic proof via `code_challenge`; safe for SPAs; prevents replay of intercepted codes.

---
## Extending
- Add refresh token handling (store securely, refresh when near expiry).
- Introduce token revocation endpoint usage.
- Wrap API calls in a lightweight data service with error classification.
- Replace `localStorage` with an in-memory signal + optional encrypted storage.

---
## Troubleshooting
| Issue | Cause | Fix |
|-------|-------|-----|
| CORS error on data API | Direct call to instance domain | Use proxy or add origin under Salesforce CORS setup |
| Invalid_grant on token | Mismatched `redirect_uri` or missing `code_verifier` | Ensure callback matches; verify stored verifier before auth redirect |
| Empty account list | Missing `api` scope or no data | Add scope or seed Accounts |
| "Invalid token response" | Connected App not authorized / wrong domain | Check login domain and clientId correctness |

---
## Production Guidance
While this demo performs token exchange in the browser, for production consider:
- Backend token mediator (exchange code → issue short-lived session or ephemeral access proxy).
- Using Refresh Token Flow server-side to rotate access tokens.
- Implement CSRF protections if embedding inside larger app.

---
## References
- RFC 7636 (PKCE)
- Salesforce OAuth 2.0 docs
- OWASP recommendations for SPA authentication

---
## Disclaimer
This example prioritizes clarity over hardened security. Review and adapt storage, revocation, and refresh strategies before deploying to production.
