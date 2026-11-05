import { apiFetch } from '@services/api';

/**
 * Order a MySoil soil test report through the backend (which holds the API key).
 *
 * @param {object} order  MySoil ReportRequest body (camelCase) — omit empty optional fields.
 * @returns {Promise<{ ok: boolean, statusCode: number, data: object|null, raw: string|null }>}
 *   ok is true for 202 (accepted / still processing) and 200 (already completed).
 *   Rejections by MySoil (400, 409, 403…) come back with ok=false and MySoil's error in `data`.
 */
export async function orderSoilTest(order) {
  const res = await apiFetch('/soil-test/orders', {
    method: 'POST',
    body: JSON.stringify(order),
  });
  return { ok: res.ok, statusCode: res.status_code, data: res.data, raw: res.raw };
}

/**
 * Soil tests the current user ordered (Leadership / Admin: everyone's), newest first.
 * @returns {Promise<{ items: object[], total: number, page: number, limit: number }>}
 */
export async function listSoilTests({ page = 1, limit = 10, search = '', sort = 'created_at', dir = 'desc' } = {}) {
  const qs = new URLSearchParams({ page, limit, sort, dir });
  if (search.trim()) qs.set('search', search.trim());
  return apiFetch(`/soil-test/orders?${qs}`);
}

/**
 * The stored MySoil report for a soil test (refreshed from MySoil if not completed yet).
 * @returns {Promise<{ id: number, status: string, report: object|null, failure: object|null }>}
 */
export async function getSoilTestReport(id) {
  return apiFetch(`/soil-test/orders/${id}/report`);
}

/**
 * Re-send an order MySoil never accepted (status error / pending). Same stored request, so MySoil
 * treats it as the same order and never creates a second report.
 * @returns {Promise<{ ok: boolean, statusCode: number, data: object|null, raw: string|null }>}
 */
export async function retrySoilTest(id) {
  const res = await apiFetch(`/soil-test/orders/${id}/retry`, { method: 'POST' });
  return { ok: res.ok, statusCode: res.status_code, data: res.data, raw: res.raw };
}

/**
 * What the New Soil Test form needs: the price of one soil test, set in Settings > API Configuration.
 * @returns {Promise<{ amount: number, currency: string }>}
 */
export async function getSoilTestConfig() {
  return apiFetch('/soil-test/config');
}

/**
 * Everything the payment receipt needs for one order (Razorpay payment id, amount, who captured
 * it, farmer, field...). 409 until MySoil has accepted the order.
 */
export async function getSoilTestReceipt(id) {
  return apiFetch(`/soil-test/orders/${id}/receipt`);
}

/**
 * Create a Razorpay order for one soil test, priced at the current base amount.
 * Open to any role that can place a soil test.
 * @returns {Promise<{ razorpayOrderId: string, amount: number, currency: string, keyId: string }>}
 */
export async function createRazorpayOrder() {
  return apiFetch('/soil-test/payment/razorpay-order', { method: 'POST' });
}

/**
 * Send the farmer a WhatsApp message with a link to their completed report.
 * Mints a fresh share link each time — any earlier link stops working.
 * `link` is always returned even when WhatsApp isn't configured, so the
 * caller can offer it to copy/send manually instead of just failing.
 * @returns {Promise<{ ok: boolean, shared_at: string|null, link: string|null, error: string|null }>}
 */
export async function shareSoilTestReport(id) {
  return apiFetch(`/soil-test/orders/${id}/share`, { method: 'POST' });
}
