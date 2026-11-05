import { farmerApiFetch, storeFarmerToken, clearFarmerToken } from '@services/farmerApi';

/**
 * Whether a Leadership user has set up and enabled WhatsApp sharing — the login
 * page uses this to decide whether the "Farmer Login" tab is worth showing at all.
 */
export async function isOtpAvailable() {
  try {
    const { available } = await farmerApiFetch('/farmer-auth/otp-available');
    return !!available;
  } catch {
    return false;
  }
}

/** Request a login OTP via WhatsApp for a farmer's own mobile number. */
export async function requestOtp(mobile) {
  return farmerApiFetch('/farmer-auth/request-otp', {
    method: 'POST',
    body: JSON.stringify({ mobile }),
  });
}

/** Verify the OTP and store the farmer session on success. */
export async function verifyOtp(mobile, otp) {
  const data = await farmerApiFetch('/farmer-auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ mobile, otp }),
  });
  storeFarmerToken(data.access_token);
  return {
    id:           data.farmer.id,
    name:         data.farmer.name,
    mobile:       data.farmer.mobile,
    farmerCode:   data.farmer.farmer_code,
    village:      data.farmer.village_name,
    district:     data.farmer.district_name,
  };
}

export function logout() {
  clearFarmerToken();
}

/** Current soil test price — same data as soilTestService's getSoilTestConfig, but
 * reachable with a farmer token (that endpoint requires staff auth). */
export async function getFarmerSoilTestConfig() {
  return farmerApiFetch('/farmer-portal/soil-tests/config');
}

/** This farmer's own soil test orders, newest first. */
export async function listMySoilTests({ page = 1, limit = 10 } = {}) {
  const params = new URLSearchParams({ page, limit });
  return farmerApiFetch(`/farmer-portal/soil-tests?${params}`);
}

export async function getMySoilTestReport(id) {
  return farmerApiFetch(`/farmer-portal/soil-tests/${id}/report`);
}

export async function createFarmerRazorpayOrder() {
  return farmerApiFetch('/farmer-portal/soil-tests/payment/razorpay-order', { method: 'POST' });
}

/** @param {object} order  Same MySoil ReportRequest shape SoilTestForm builds — farmer/name/mobile are ignored server-side. */
export async function orderSoilTestAsFarmer(order) {
  const res = await farmerApiFetch('/farmer-portal/soil-tests', {
    method: 'POST',
    body: JSON.stringify(order),
  });
  return { ok: res.ok, statusCode: res.status_code, data: res.data, raw: res.raw };
}
