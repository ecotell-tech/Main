from typing import Optional
from pydantic import BaseModel, ConfigDict


class LoginRequest(BaseModel):
    mobile:   str
    password: str


class OtpRequest(BaseModel):
    mobile: str


class OtpVerifyRequest(BaseModel):
    mobile: str
    otp:    str


class OtpSentResponse(BaseModel):
    expires_in: int   # seconds — the real server-side OTP TTL
    # Set whenever there's no real SMS gateway send wired up (see AuthService.request_otp) —
    # the login screen shows it directly instead of leaving staff with no way to sign in.
    # Never set alongside an actual SMS send.
    dev_otp: str | None = None


class OtpAvailabilityResponse(BaseModel):
    # Whether a Leadership user has set up and enabled an SMS gateway — the login page
    # hides the "Staff OTP" tab entirely while this is false, since there would be no
    # way to actually receive the code.
    available: bool


class UserPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id:               int
    name:             str
    mobile:           str
    role:             str
    initials:         Optional[str] = None
    manager_user_id:  Optional[int] = None


class TokenResponse(BaseModel):
    access_token: str
    token_type:   str = "bearer"
    user:         UserPublic


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password:     str
