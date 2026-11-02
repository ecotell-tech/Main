from fastapi import APIRouter, Depends

from app.schemas.farmer_auth import (
    FarmerOtpRequest, FarmerOtpSentResponse, FarmerOtpVerify, FarmerTokenResponse,
)
from app.services.farmer_auth_service import FarmerAuthService, get_farmer_auth_service

router = APIRouter()


@router.post("/request-otp", response_model=FarmerOtpSentResponse)
async def request_otp(
    payload: FarmerOtpRequest,
    service: FarmerAuthService = Depends(get_farmer_auth_service),
):
    """Send a login OTP via WhatsApp to a mobile number that already belongs to a
    non-draft farmer with past soil-test history. Falls back to returning the code
    directly (dev_otp) if WhatsApp delivery isn't actually happening right now
    (see FarmerAuthService._deliver_otp)."""
    expires_in, dev_otp = await service.request_otp(payload.mobile)
    return FarmerOtpSentResponse(expires_in=expires_in, dev_otp=dev_otp)


@router.post("/verify-otp", response_model=FarmerTokenResponse)
async def verify_otp(
    payload: FarmerOtpVerify,
    service: FarmerAuthService = Depends(get_farmer_auth_service),
):
    return await service.verify_otp(payload.mobile, payload.otp)
