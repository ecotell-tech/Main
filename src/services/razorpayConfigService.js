import { apiFetch } from '@services/api';

/**
 * Fetch the saved Razorpay config (Leadership only).
 * key_id is public (needed by Checkout); the secret is masked — the real value is never returned.
 */
export async function getRazorpayConfig() {
  const data = await apiFetch('/settings/razorpay-config');
  return {
    keyId:           data.key_id,
    isActive:        data.is_active,
    keySecretMasked: data.key_secret_masked,
    hasKeySecret:    data.has_key_secret,
    mode:            data.mode, // 'test' | 'live' | null — read from the key id prefix
    updatedAt:       data.updated_at,
  };
}

/**
 * @param {{ keyId: string, isActive: boolean, keySecret?: string }} config
 *   keySecret: omit to keep the stored secret; '' clears it.
 */
export async function saveRazorpayConfig(config) {
  const body = { key_id: config.keyId, is_active: config.isActive };
  if (config.keySecret !== undefined) body.key_secret = config.keySecret;
  return apiFetch('/settings/razorpay-config', { method: 'PUT', body: JSON.stringify(body) });
}
