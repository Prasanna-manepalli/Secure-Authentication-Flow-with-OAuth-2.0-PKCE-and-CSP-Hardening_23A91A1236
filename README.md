# Secure Authentication Flow

This repository contains a single-page React application demonstrating a secure OAuth 2.0 Authorization Code Flow with PKCE, strict Content Security Policy (CSP) headers, secure token handling trade-offs, protected routes, and an XSS demonstration page.
## Quick start — development (no Docker)

1. Install dependencies:
```bash
 # Secure Authentication Flow

A concise React SPA demonstrating OAuth2 Authorization Code Flow with PKCE, CSP hardening, protected routes, token handling choices, and an XSS demo.

## Quick start (dev)

Install and run:

```bash
npm install
npm run dev
```

Open http://localhost:3000

Build + preview:

```bash
npm run build
npm run preview
```

Run with Docker (Nginx applies CSP):

```bash
docker compose up --build -d
```

## Environment

Copy `.env.example` → `.env` and set `VITE_OAUTH_CLIENT_ID` and `VITE_OAUTH_REDIRECT_URI` for a real provider. For testing use `/oauth/callback?code=mock_test_code` to get a mocked token response.

## PKCE flow (summary)

1. Generate `code_verifier` and `code_challenge` (SHA-256).
2. Redirect user to provider with `code_challenge` and `code_challenge_method=S256`.
3. Provider returns `code` to `/oauth/callback`.
4. Exchange `code` + `code_verifier` for tokens.

### Secure Token Storage Justification

Tokens are kept in memory and mirrored to `sessionStorage` only to survive redirects. Rationale:

- In-memory: lowest XSS exposure; lost on refresh.
- sessionStorage: survives redirects but is readable by scripts.
- localStorage: persistent and higher XSS risk.
- httpOnly cookies: safest vs XSS but require a backend and CSRF protections.

The chosen approach balances demo usability with reduced persistence compared to localStorage.

### Content Security Policy (CSP) Directives

The production server sets a strict CSP. Minimum directives:

- `default-src 'self'`
- `script-src 'self'`
- `object-src 'none'`
- `frame-ancestors 'none'`

See `nginx.conf` for `style-src`, `img-src`, and `connect-src` entries.

## XSS demo

Route: `/xss-demo`

Key elements (test IDs): `xss-input`, `xss-render-vulnerable-button`, `vulnerable-output`, `xss-render-safe-button`, `safe-output`.

Vulnerable render executes injected HTML; safe render displays input as text.

## Quick verification

- Click the login button (`data-testid="login-button"`) and confirm the redirect URL includes `client_id`, `redirect_uri`, `scope`, `response_type=code`, `code_challenge`, and `code_challenge_method=S256`.
- Visit `/oauth/callback?code=mock_test_code` and run `window.getAuthToken()` in DevTools; a non-empty string should be returned.
- `/profile` should redirect unauthenticated users to `/login` and show `data-testid="profile-page"` for authenticated users.
- Logout (`data-testid="logout-button"`) should clear tokens.
- When running under Nginx (Docker), check CSP with `curl -I http://localhost:3000`.

If you'd like this shorter README adjusted further, tell me which sections to trim.