import axios from 'axios';
import * as SecureStore from 'expo-secure-store';
import Constants from 'expo-constants';

// Env-driven with a hardcoded fallback — set EXPO_PUBLIC_API_URL to override
// (e.g. a local backend during development) without editing this file.
// Falls back to the live Render backend, same one the web frontend uses.
// `||` (not `??`) and trim: an EMPTY EXPO_PUBLIC_API_URL baked into an OTA bundle is not
// nullish, so `??` would keep it and every request would fail with "Network Error".
const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL?.trim() ||
  Constants.expoConfig?.extra?.apiUrl ||
  'https://unilink-frontend.bryannamanu.workers.dev/api'
).replace(/\/+$/, '');

// The auth store registers this so a dead session can send the person back to login.
// (client.ts cannot import the store: the store imports this file.)
let onSessionInvalid: (() => void) | null = null;
export const setSessionInvalidHandler = (fn: (() => void) | null) => {
  onSessionInvalid = fn;
};

// Called when the server says the account is suspended or closed (403 ACCOUNT_SUSPENDED /
// ACCOUNT_TERMINATED). The root layout points this at the Account standing screen.
let onAccountBlocked: (() => void) | null = null;
export const setAccountBlockedHandler = (fn: (() => void) | null) => {
  onAccountBlocked = fn;
};

// Render free tier spins the backend down after ~15 min idle. The FIRST
// request after a cold start can take 30-60s to wake it up. A normal
// 15s timeout will fail that first call almost every time the app is
// opened after being closed a while — this is not an edge case, it WILL
// happen in any demo. So: short timeout for warm requests, but on
// timeout/network-error we retry once with a much longer window instead
// of just failing the request outright.
const WARM_TIMEOUT_MS = 15000;
const COLD_START_TIMEOUT_MS = 60000;

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: WARM_TIMEOUT_MS,
});

// Attach the stored JWT to every outgoing request, same contract
// as UNILINK-FRONTEND's services/api.js (Bearer token in Authorization header).
api.interceptors.request.use(async (config) => {
  const token = await SecureStore.getItemAsync('unilink_token');
  if (token) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// On 401, clear the stored token. Screens are responsible for
// redirecting to /auth/login when they detect no valid session —
// kept simple here rather than guessing a global redirect strategy.
//
// On timeout/network error (classic Render cold-start symptom), retry
// the SAME request exactly once with a 60s timeout before giving up.
// This is a one-shot retry per request, not a loop — if the retry also
// fails, that's a real error and the caller should see it.
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (error.response?.status === 401) {
      const message = String(error.response?.data?.message || '');
      const url = error.config?.url || 'unknown endpoint';

      console.warn('[auth] 401 from', url, '-', message || 'no server message');

      // Only destroy the local session when the backend explicitly says
      // the JWT itself is no longer valid. A 401 such as "No token
      // provided" means the request was missing credentials; deleting
      // the stored token in that situation turns one bad request into
      // a complete local logout.
      const invalidSession =
        message === 'Invalid token' ||
        message === 'Session expired. Please login again.';

      // "No token provided" while the app still believes it is signed in means the token is
      // gone but the saved user is not: a half-logged-in state that never heals by itself
      // (every request then fails). Treat it as a dead session too.
      const missingToken = message === 'No token provided';

      if (invalidSession || missingToken) {
        await SecureStore.deleteItemAsync('unilink_token');
        await SecureStore.deleteItemAsync('unilink_user');
        onSessionInvalid?.();
      }

      return Promise.reject(error);
    }

    if (error.response?.status === 403) {
      const blockCode = error.response?.data?.code;
      if (blockCode === 'ACCOUNT_SUSPENDED' || blockCode === 'ACCOUNT_TERMINATED') {
        onAccountBlocked?.();
        return Promise.reject(error);
      }
    }

    // 503 = the server is busy for a moment (it has just restarted for an update, or its database
    // is reconnecting). That is NOT a bad login: the session is left alone, and the request is
    // tried once more after a short pause.
    if (error.response?.status === 503 && error.config && !error.config._retry503) {
      error.config._retry503 = true;
      await new Promise((resolve) => setTimeout(resolve, 2000));
      return api(error.config);
    }

    const isTimeoutOrNetworkError =
      error.code === 'ECONNABORTED' || error.message === 'Network Error' || !error.response;

    const config = error.config;
    if (isTimeoutOrNetworkError && config && !config._coldStartRetry) {
      config._coldStartRetry = true;
      config.timeout = COLD_START_TIMEOUT_MS;
      return api(config);
    }

    return Promise.reject(error);
  }
);
