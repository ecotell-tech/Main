/**
 * FarmerAuthContext.jsx — auth state for the farmer self-service portal.
 *
 * Deliberately separate from AuthContext (staff): different sessionStorage key,
 * different token store (farmerApi.js, not api.js), no roles/permissions — a farmer
 * is simply logged in or not. See services/farmerApi.js for why the two can't share
 * one token slot.
 */

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as farmerPortalService from '@services/farmerPortalService';
import { getFarmerToken } from '@services/farmerApi';

const FARMER_KEY = 'pscms_farmer_session_farmer';

const FarmerAuthContext = createContext(null);

function readPersistedFarmer() {
  try {
    const raw = sessionStorage.getItem(FARMER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function FarmerAuthProvider({ children }) {
  const [currentFarmer, setCurrentFarmer] = useState(() => (getFarmerToken() ? readPersistedFarmer() : null));
  const navigate = useNavigate();

  useEffect(() => {
    function handleLogout() {
      setCurrentFarmer(null);
      sessionStorage.removeItem(FARMER_KEY);
      navigate('/', { replace: true, state: { intent: 'farmer' } });
    }
    window.addEventListener('farmer-auth:logout', handleLogout);
    return () => window.removeEventListener('farmer-auth:logout', handleLogout);
  }, [navigate]);

  const requestOtp = useCallback(async (mobile) => {
    try {
      const res = await farmerPortalService.requestOtp(mobile);
      // devOtp is only ever set when WhatsApp delivery isn't actually happening
      // (not configured, or the send failed) — see FarmerOtpSentResponse on the backend.
      return { success: true, expiresIn: res.expires_in, devOtp: res.dev_otp || null };
    } catch (err) {
      return { success: false, error: err.message || 'Could not send the OTP. Please try again.' };
    }
  }, []);

  const verifyOtp = useCallback(async (mobile, otp) => {
    try {
      const farmer = await farmerPortalService.verifyOtp(mobile, otp);
      sessionStorage.setItem(FARMER_KEY, JSON.stringify(farmer));
      setCurrentFarmer(farmer);
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message || 'Invalid or expired OTP.' };
    }
  }, []);

  const logout = useCallback(() => {
    farmerPortalService.logout();
    sessionStorage.removeItem(FARMER_KEY);
    setCurrentFarmer(null);
    navigate('/', { replace: true, state: { intent: 'farmer' } });
  }, [navigate]);

  const value = { currentFarmer, isAuthenticated: !!currentFarmer, requestOtp, verifyOtp, logout };
  return <FarmerAuthContext.Provider value={value}>{children}</FarmerAuthContext.Provider>;
}

export function useFarmerAuth() {
  const ctx = useContext(FarmerAuthContext);
  if (!ctx) throw new Error('useFarmerAuth must be used within a FarmerAuthProvider');
  return ctx;
}
