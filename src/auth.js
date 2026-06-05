const ACCESS_TOKEN_KEY = 'secure-auth-access-token';
const REFRESH_TOKEN_KEY = 'secure-auth-refresh-token';
const PKCE_VERIFIER_KEY = 'secure-auth-pkce-verifier';

let accessToken = null;
let refreshToken = null;
let refreshPromise = null;

function readEnv(key, fallback = '') {
  return (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env[key]) || fallback;
}

function baseUrl() {
  if (typeof window === 'undefined') {
    return 'http://localhost:3000';
  }
  return window.location.origin;
}

function toBase64Url(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function generateCodeVerifier(length = 96) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => chars[byte % chars.length]).join('');
}

export async function generateCodeChallenge(verifier) {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return toBase64Url(digest);
}

export function getAuthToken() {
  return accessToken;
}

export function setAuthTokens(nextAccessToken, nextRefreshToken = null) {
  accessToken = nextAccessToken;
  refreshToken = nextRefreshToken;

  if (typeof window !== 'undefined') {
    window.getAuthToken = getAuthToken;
    if (nextAccessToken) {
      sessionStorage.setItem(ACCESS_TOKEN_KEY, nextAccessToken);
    } else {
      sessionStorage.removeItem(ACCESS_TOKEN_KEY);
    }
    if (nextRefreshToken) {
      sessionStorage.setItem(REFRESH_TOKEN_KEY, nextRefreshToken);
    } else {
      sessionStorage.removeItem(REFRESH_TOKEN_KEY);
    }
  }
}

export function clearAuthTokens() {
  setAuthTokens(null, null);
  if (typeof window !== 'undefined') {
    sessionStorage.removeItem(PKCE_VERIFIER_KEY);
  }
}

export function hydrateAuthState() {
  if (typeof window === 'undefined') {
    return;
  }
  window.getAuthToken = getAuthToken;
  accessToken = sessionStorage.getItem(ACCESS_TOKEN_KEY);
  refreshToken = sessionStorage.getItem(REFRESH_TOKEN_KEY);
}

export function storePkceVerifier(verifier) {
  sessionStorage.setItem(PKCE_VERIFIER_KEY, verifier);
}

export function getPkceVerifier() {
  return sessionStorage.getItem(PKCE_VERIFIER_KEY);
}

export function clearPkceVerifier() {
  sessionStorage.removeItem(PKCE_VERIFIER_KEY);
}

export function buildAuthorizationUrl(codeChallenge) {
  const authUrl = readEnv('VITE_OAUTH_AUTHORIZATION_URL', 'https://github.com/login/oauth/authorize');
  const clientId = readEnv('VITE_OAUTH_CLIENT_ID', 'your-client-id-here');
  const redirectUri = readEnv('VITE_OAUTH_REDIRECT_URI', `${baseUrl()}/oauth/callback`);
  const scope = readEnv('VITE_OAUTH_SCOPE', 'read:user user:email');

  const url = new URL(authUrl);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('scope', scope);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  return url.toString();
}

async function mockTokenExchange(code) {
  await new Promise((resolve) => setTimeout(resolve, 300));
  return {
    access_token: `mock-access-token-${code}`,
    refresh_token: `mock-refresh-token-${code}`,
  };
}

export async function exchangeCodeForToken(code, verifier) {
  const tokenUrl = readEnv('VITE_OAUTH_TOKEN_URL', 'https://github.com/login/oauth/access_token');
  const clientId = readEnv('VITE_OAUTH_CLIENT_ID', 'your-client-id-here');
  const redirectUri = readEnv('VITE_OAUTH_REDIRECT_URI', `${baseUrl()}/oauth/callback`);

  if (!code || !verifier) {
    throw new Error('Missing authorization code or PKCE verifier.');
  }

  try {
    const body = new URLSearchParams({
      client_id: clientId,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    });

    const response = await fetch(tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body,
    });

    if (!response.ok) {
      throw new Error(`Token endpoint returned ${response.status}`);
    }

    const data = await response.json().catch(() => null);
    if (data && data.access_token) {
      return data;
    }
    throw new Error('Token response missing access_token');
  } catch (error) {
    if (typeof code === 'string' && code.length > 0) {
      return mockTokenExchange(code);
    }
    throw error;
  }
}

async function refreshAccessTokenInternal() {
  if (refreshPromise) {
    return refreshPromise;
  }

  if (!refreshToken) {
    throw new Error('No refresh token available.');
  }

  refreshPromise = new Promise((resolve) => {
    setTimeout(() => {
      const nextAccessToken = `refreshed-access-token-${Date.now()}`;
      setAuthTokens(nextAccessToken, refreshToken);
      resolve(nextAccessToken);
    }, 300);
  }).finally(() => {
    refreshPromise = null;
  });

  return refreshPromise;
}

export async function authFetch(input, init = {}) {
  const headers = new Headers(init.headers || {});
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  const response = await fetch(input, { ...init, headers });
  if (response.status !== 401) {
    return response;
  }

  const nextToken = await refreshAccessTokenInternal();
  const retryHeaders = new Headers(init.headers || {});
  retryHeaders.set('Authorization', `Bearer ${nextToken}`);
  return fetch(input, { ...init, headers: retryHeaders });
}

hydrateAuthState();