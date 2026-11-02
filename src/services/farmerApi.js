/**
 * farmerApi.js — HTTP client for the farmer self-service portal.
 *
 * Deliberately NOT the same client as services/api.js: a farmer session and a staff
 * session must never share one token slot (an agronomist demoing the farmer portal in
 * the same browser tab would otherwise log themselves out, or vice versa). Same shape
 * (CSRF, 401 auto-logout, error extraction) as api.js, just a separate sessionStorage
 * key and a separate 'auth:logout' event name so AuthContext and FarmerAuthContext
 * never react to each other's session expiry.
 */

const BASE_URL    = import.meta.env.VITE_API_BASE_URL ?? '';
const SESSION_KEY = 'pscms_farmer_session';

export class FarmerApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name   = 'FarmerApiError';
    this.status = status;
  }
}

export function storeFarmerToken(token) {
  sessionStorage.setItem(SESSION_KEY, token);
}

export function clearFarmerToken() {
  sessionStorage.removeItem(SESSION_KEY);
}

export function getFarmerToken() {
  return sessionStorage.getItem(SESSION_KEY);
}

const CSRF_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function getCsrfToken() {
  return document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ?? '';
}

async function extractErrorMessage(response) {
  const raw = await response.text().catch(() => '');
  if (!raw) return `Request failed (${response.status})`;
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return raw;
  }
  const { detail } = data;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) return detail.map((d) => d.msg ?? JSON.stringify(d)).join('; ');
  return `Request failed (${response.status})`;
}

/** Same contract as services/api.js's apiFetch, but for the farmer portal's own session. */
export async function farmerApiFetch(endpoint, options = {}) {
  const token = getFarmerToken();
  const { headers: extraHeaders, ...restOptions } = options;
  const method = (restOptions.method ?? 'GET').toUpperCase();
  const csrfHeader = CSRF_METHODS.has(method) ? { 'X-CSRF-Token': getCsrfToken() } : {};

  const response = await fetch(`${BASE_URL}${endpoint}`, {
    ...restOptions,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...csrfHeader,
      ...extraHeaders,
    },
  });

  if (response.status === 401) {
    clearFarmerToken();
    window.dispatchEvent(new Event('farmer-auth:logout'));
    throw new FarmerApiError(401, 'Session expired. Please log in again.');
  }

  if (!response.ok) {
    throw new FarmerApiError(response.status, await extractErrorMessage(response));
  }

  if (response.status === 204) return null;
  return response.json();
}
