import { apiFetch } from '@services/api';

/**
 * Fetch the saved MySoil API config (Leadership / Admin only).
 * The key is masked — the real value is never returned.
 */
export async function getMysoilApiConfig() {
  const data = await apiFetch('/settings/mysoil-api');
  return {
    baseUrl:      data.base_url,
    isActive:     data.is_active,
    baseAmount:   data.base_amount, // INR per soil test
    apiKeyMasked: data.api_key_masked,
    hasApiKey:    data.has_api_key,
    mode:         data.mode, // 'test' | 'live' | null — read from the key prefix
    updatedAt:    data.updated_at,
  };
}

/**
 * @param {{ baseUrl: string, isActive: boolean, baseAmount?: number, apiKey?: string }} config
 *   apiKey: omit to keep the stored key; '' clears it.
 */
export async function saveMysoilApiConfig(config) {
  const body = { base_url: config.baseUrl, is_active: config.isActive };
  if (config.apiKey !== undefined) body.api_key = config.apiKey;
  if (config.baseAmount !== undefined) body.base_amount = config.baseAmount;
  return apiFetch('/settings/mysoil-api', { method: 'PUT', body: JSON.stringify(body) });
}

/**
 * Make one read-only call through the backend and get the raw response back.
 * @param {'me'|'crops'} endpoint
 * @returns {Promise<{request:{method:string,url:string}, ok:boolean, status_code:number|null,
 *                    elapsed_ms:number, headers:object, body:string}>}
 */
export async function testMysoilApiCall(endpoint) {
  return apiFetch('/settings/mysoil-api/test-call', {
    method: 'POST',
    body: JSON.stringify({ endpoint }),
  });
}
