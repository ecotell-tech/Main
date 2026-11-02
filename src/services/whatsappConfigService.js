import { apiFetch } from '@services/api';

/**
 * Fetch the saved WhatsApp Business API config (Leadership only).
 * The access token is masked — the real value is never returned.
 */
export async function getWhatsappConfig() {
  const data = await apiFetch('/settings/whatsapp-config');
  return {
    phoneNumberId:      data.phone_number_id,
    templateName:       data.template_name,
    otpTemplateName:    data.otp_template_name,
    templateLanguage:   data.template_language,
    portalBaseUrl:      data.portal_base_url,
    isActive:           data.is_active,
    accessTokenMasked:  data.access_token_masked,
    hasAccessToken:     data.has_access_token,
    updatedAt:          data.updated_at,
  };
}

/**
 * @param {{ phoneNumberId: string, templateName: string, templateLanguage: string,
 *           portalBaseUrl: string, isActive: boolean, accessToken?: string }} config
 *   accessToken: omit to keep the stored token; '' clears it.
 */
export async function saveWhatsappConfig(config) {
  const body = {
    phone_number_id:   config.phoneNumberId,
    template_name:     config.templateName,
    otp_template_name: config.otpTemplateName,
    template_language: config.templateLanguage,
    portal_base_url:   config.portalBaseUrl,
    is_active:         config.isActive,
  };
  if (config.accessToken !== undefined) body.access_token = config.accessToken;
  return apiFetch('/settings/whatsapp-config', { method: 'PUT', body: JSON.stringify(body) });
}
