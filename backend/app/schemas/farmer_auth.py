from pydantic import BaseModel, Field


class FarmerOtpRequest(BaseModel):
    mobile: str = Field(..., pattern=r"^\d{10}$")


class FarmerOtpVerify(BaseModel):
    mobile: str = Field(..., pattern=r"^\d{10}$")
    otp:    str = Field(..., pattern=r"^\d{6}$")


class FarmerOtpSentResponse(BaseModel):
    expires_in: int
    # Only set when WhatsApp delivery isn't actually happening (not configured, or the
    # send failed) — the login screen shows it directly instead of locking the farmer
    # out. Never set alongside a real, successful WhatsApp send.
    dev_otp: str | None = None


class FarmerOtpAvailabilityResponse(BaseModel):
    # Whether a Leadership user has set up and enabled WhatsApp sharing — the login page
    # hides the "Farmer Login" tab entirely while this is false, since there would be no
    # way to actually receive the code.
    available: bool


class FarmerPublic(BaseModel):
    id:            int
    name:          str
    mobile:        str
    farmer_code:   str
    village_name:  str | None = None
    district_name: str | None = None


class FarmerTokenResponse(BaseModel):
    access_token: str
    token_type:   str = "bearer"
    farmer:       FarmerPublic
