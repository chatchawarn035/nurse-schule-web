import type { GoogleUser } from '../types/schedule';

export const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
export const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v3/userinfo';
export const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';

export const DEDICATED_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/calendar.app.created',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
] as const;

export const PRIMARY_EXTRA_SCOPE = 'https://www.googleapis.com/auth/calendar.events.owned';

const TOKEN_EXPIRY_SKEW_MS = 90_000;
const DEFAULT_EXPIRES_IN_SECONDS = 3600;

export type GoogleAuthErrorCode =
  | 'popup_closed'
  | 'popup_blocked'
  | 'missing_scopes'
  | 'script_load_failed'
  | 'oauth_error'
  | 'no_client_id';

export class GoogleAuthError extends Error {
  readonly code: GoogleAuthErrorCode;
  readonly details?: string;

  constructor(code: GoogleAuthErrorCode, message: string, details?: string) {
    super(message);
    this.name = 'GoogleAuthError';
    this.code = code;
    this.details = details;
  }
}

export interface GoogleAuthSession {
  accessToken: string;
  expiresAt: number;
  grantedScopes: string;
  user: GoogleUser;
}

export interface RequestGoogleSignInOptions {
  clientId: string;
  includePrimaryScope?: boolean;
  prompt?: '' | 'consent' | 'select_account';
  fetchFn?: typeof fetch;
}

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number | string;
  scope?: string;
  token_type?: string;
  error?: string;
  error_description?: string;
  error_uri?: string;
}

interface GisTokenClientError {
  type?: 'popup_failed_to_open' | 'popup_closed' | 'unknown' | string;
  message?: string;
}

interface GisTokenClientConfig {
  client_id: string;
  scope: string;
  include_granted_scopes?: boolean;
  callback: (response: GisTokenResponse) => void;
  error_callback?: (error: GisTokenClientError) => void;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: {
    prompt?: '' | 'none' | 'consent' | 'select_account';
    scope?: string;
    hint?: string;
  }) => void;
}

interface GisOAuth2Api {
  initTokenClient: (config: GisTokenClientConfig) => GisTokenClient;
  hasGrantedAllScopes?: (
    tokenResponse: GisTokenResponse,
    firstScope: string,
    ...restScopes: string[]
  ) => boolean;
  revoke?: (
    accessToken: string,
    done?: (response?: { successful?: boolean; error?: string }) => void,
  ) => void;
}

interface GoogleGlobal {
  accounts?: {
    oauth2?: GisOAuth2Api;
  };
}

let gisLoadPromise: Promise<void> | null = null;

function getGoogleOAuth2(): GisOAuth2Api | null {
  if (typeof window === 'undefined') return null;
  const g = (window as unknown as { google?: GoogleGlobal }).google;
  return g?.accounts?.oauth2 ?? null;
}

/**
 * Returns the Google OAuth Client ID from an explicit Settings override or VITE_GOOGLE_CLIENT_ID.
 */
export function getConfiguredClientId(override?: string): string {
  const fromOverride = override?.trim();
  if (fromOverride) return fromOverride;

  const envValue =
    typeof import.meta !== 'undefined' &&
    typeof import.meta.env?.VITE_GOOGLE_CLIENT_ID === 'string'
      ? import.meta.env.VITE_GOOGLE_CLIENT_ID.trim()
      : '';

  return envValue || '';
}

/**
 * Returns the list of OAuth scopes required for the chosen calendar mode.
 */
export function getRequiredScopes(includePrimaryScope = false): string[] {
  return includePrimaryScope
    ? [...DEDICATED_SCOPES, PRIMARY_EXTRA_SCOPE]
    : [...DEDICATED_SCOPES];
}

function getRequiredCalendarScopes(includePrimaryScope = false): string[] {
  return getRequiredScopes(includePrimaryScope).filter((scope) =>
    scope.startsWith('https://www.googleapis.com/auth/calendar'),
  );
}

function normalizeScopeToken(scope: string): string {
  if (scope === 'https://www.googleapis.com/auth/userinfo.email') return 'email';
  if (scope === 'https://www.googleapis.com/auth/userinfo.profile') return 'profile';
  return scope;
}

function parseGrantedScopes(scopeString: string | undefined): Set<string> {
  if (!scopeString) return new Set();
  return new Set(
    scopeString
      .split(/\s+/)
      .map((s) => normalizeScopeToken(s.trim()))
      .filter(Boolean),
  );
}

/**
 * Checks whether a session or space-delimited scope string includes all required scopes
 * for Dedicated (default) or Primary calendar access.
 */
export function hasRequiredScopes(
  sessionOrScopes: GoogleAuthSession | string | null,
  includePrimaryScope = false,
): boolean {
  if (!sessionOrScopes) return false;
  const raw = typeof sessionOrScopes === 'string' ? sessionOrScopes : sessionOrScopes.grantedScopes;
  const granted = parseGrantedScopes(raw);
  return getRequiredCalendarScopes(includePrimaryScope).every((scope) => granted.has(scope));
}

/**
 * Dynamically loads Google Identity Services (GIS) on demand.
 * Concurrent calls share a single in-flight promise; failures reset the cache so later retries work.
 */
export function loadGisScript(): Promise<void> {
  if (getGoogleOAuth2()) {
    return Promise.resolve();
  }

  if (typeof document === 'undefined') {
    return Promise.reject(
      new GoogleAuthError(
        'script_load_failed',
        'Google Identity Services requires a browser environment.',
      ),
    );
  }

  if (gisLoadPromise) {
    return gisLoadPromise;
  }

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_SCRIPT_URL}"]`,
    );
    if (existing) {
      existing.remove();
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;

    const cleanup = () => {
      script.onload = null;
      script.onerror = null;
    };

    script.onload = () => {
      cleanup();
      if (getGoogleOAuth2()) {
        resolve();
      } else {
        gisLoadPromise = null;
        reject(
          new GoogleAuthError(
            'script_load_failed',
            'Google Identity Services loaded but OAuth2 API was unavailable.',
          ),
        );
      }
    };

    script.onerror = () => {
      cleanup();
      script.remove();
      gisLoadPromise = null;
      reject(
        new GoogleAuthError(
          'script_load_failed',
          'Failed to load Google Sign-In script. Please check your internet connection.',
        ),
      );
    };

    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

function verifyTokenScopes(
  oauth2: GisOAuth2Api,
  tokenResponse: GisTokenResponse,
  includePrimaryScope: boolean,
): boolean {
  const requiredCalendarScopes = getRequiredCalendarScopes(includePrimaryScope);
  const [firstScope, ...restScopes] = requiredCalendarScopes;
  if (!firstScope) return true;

  if (typeof oauth2.hasGrantedAllScopes === 'function') {
    const gisCheck = oauth2.hasGrantedAllScopes(tokenResponse, firstScope, ...restScopes);
    if (!gisCheck) return false;
  }

  if (typeof tokenResponse.scope === 'string' && tokenResponse.scope.trim().length > 0) {
    const granted = parseGrantedScopes(tokenResponse.scope);
    return requiredCalendarScopes.every((scope) => granted.has(scope));
  }

  return typeof oauth2.hasGrantedAllScopes === 'function';
}

async function fetchGoogleUserInfo(
  accessToken: string,
  fetchFn: typeof fetch = globalThis.fetch,
): Promise<GoogleUser> {
  let response: Response;
  try {
    response = await fetchFn(GOOGLE_USERINFO_URL, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    });
  } catch (err) {
    throw new GoogleAuthError(
      'oauth_error',
      'Unable to fetch Google account profile.',
      err instanceof Error ? err.message : String(err),
    );
  }

  if (!response.ok) {
    throw new GoogleAuthError(
      'oauth_error',
      `Failed to fetch Google account profile (HTTP ${response.status}).`,
    );
  }

  const data = (await response.json()) as {
    sub?: string;
    email?: string;
    name?: string;
    picture?: string;
  };

  if (!data.email) {
    throw new GoogleAuthError(
      'oauth_error',
      'Google account profile did not include an email address.',
    );
  }

  return {
    sub: data.sub,
    email: data.email,
    name: data.name,
    picture: data.picture,
  };
}

/**
 * Launches the GIS OAuth 2.0 token popup/flow, verifies granted calendar scopes,
 * loads the user's Google profile, and returns an in-memory session (never written to storage).
 */
export async function requestGoogleSignIn(
  options: RequestGoogleSignInOptions,
): Promise<GoogleAuthSession> {
  const clientId = options.clientId.trim();
  if (!clientId) {
    throw new GoogleAuthError(
      'no_client_id',
      'Google OAuth Client ID is not configured.',
    );
  }

  const includePrimaryScope = Boolean(options.includePrimaryScope);
  const requiredScopes = getRequiredScopes(includePrimaryScope);

  await loadGisScript();

  const oauth2 = getGoogleOAuth2();
  if (!oauth2) {
    throw new GoogleAuthError(
      'script_load_failed',
      'Google Identity Services OAuth2 client is not available.',
    );
  }

  const tokenResponse = await new Promise<GisTokenResponse>((resolve, reject) => {
    let settled = false;

    const finishResolve = (res: GisTokenResponse) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };

    const finishReject = (err: GoogleAuthError) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    let tokenClient: GisTokenClient;
    try {
      tokenClient = oauth2.initTokenClient({
        client_id: clientId,
        scope: requiredScopes.join(' '),
        include_granted_scopes: true,
        callback: (response) => {
          if (response.error) {
            finishReject(
              new GoogleAuthError(
                'oauth_error',
                response.error_description || `Google sign-in failed (${response.error}).`,
                response.error,
              ),
            );
            return;
          }

          if (!response.access_token) {
            finishReject(
              new GoogleAuthError(
                'oauth_error',
                'Google sign-in did not return an access token.',
              ),
            );
            return;
          }

          if (!verifyTokenScopes(oauth2, response, includePrimaryScope)) {
            finishReject(
              new GoogleAuthError(
                'missing_scopes',
                'Google Calendar permissions were not granted. Please allow Calendar access to sync.',
              ),
            );
            return;
          }

          finishResolve(response);
        },
        error_callback: (error) => {
          if (error?.type === 'popup_closed') {
            finishReject(
              new GoogleAuthError(
                'popup_closed',
                'Google sign-in window was closed before completing.',
                error.message,
              ),
            );
            return;
          }
          if (error?.type === 'popup_failed_to_open') {
            finishReject(
              new GoogleAuthError(
                'popup_blocked',
                'Google sign-in popup was blocked by your browser. Please allow popups and try again.',
                error.message,
              ),
            );
            return;
          }
          finishReject(
            new GoogleAuthError(
              'oauth_error',
              error?.message || 'Google sign-in failed unexpectedly.',
              error?.type,
            ),
          );
        },
      });
    } catch (err) {
      finishReject(
        new GoogleAuthError(
          'oauth_error',
          'Failed to initialize Google sign-in client.',
          err instanceof Error ? err.message : String(err),
        ),
      );
      return;
    }

    try {
      if (options.prompt !== undefined) {
        tokenClient.requestAccessToken({ prompt: options.prompt });
      } else {
        tokenClient.requestAccessToken();
      }
    } catch (err) {
      finishReject(
        new GoogleAuthError(
          'oauth_error',
          'Failed to launch Google sign-in flow.',
          err instanceof Error ? err.message : String(err),
        ),
      );
    }
  });

  const accessToken = tokenResponse.access_token!;
  const parsedExpiresIn = Number(tokenResponse.expires_in);
  const expiresInSeconds =
    Number.isFinite(parsedExpiresIn) && parsedExpiresIn > 0
      ? parsedExpiresIn
      : DEFAULT_EXPIRES_IN_SECONDS;
  const expiresAt = Date.now() + expiresInSeconds * 1000 - TOKEN_EXPIRY_SKEW_MS;

  const user = await fetchGoogleUserInfo(accessToken, options.fetchFn ?? globalThis.fetch);

  return {
    accessToken,
    expiresAt,
    grantedScopes: tokenResponse.scope ?? requiredScopes.join(' '),
    user,
  };
}

/**
 * Checks whether the in-memory Google session still has a non-expired access token.
 */
export function isSessionValid(session: GoogleAuthSession | null): boolean {
  if (!session || !session.accessToken) return false;
  return Date.now() < session.expiresAt;
}

/**
 * Revokes an active OAuth access token via GIS (or OAuth revoke endpoint fallback).
 * Resolves cleanly even if offline so local sign-out always completes.
 */
export async function revokeGoogleSession(accessToken: string): Promise<void> {
  const token = accessToken.trim();
  if (!token) return;

  const oauth2 = getGoogleOAuth2();
  if (oauth2 && typeof oauth2.revoke === 'function') {
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      const timer = setTimeout(finish, 3000);
      try {
        oauth2.revoke!(token, () => {
          clearTimeout(timer);
          finish();
        });
      } catch {
        clearTimeout(timer);
        finish();
      }
    });
    return;
  }

  if (typeof globalThis.fetch === 'function') {
    try {
      await globalThis.fetch(GOOGLE_REVOKE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token }),
      });
    } catch {
      // Ignore network errors during sign-out cleanup.
    }
  }
}
