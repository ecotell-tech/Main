from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict, field_validator
from pydantic_core import PydanticCustomError

from app.schemas.sms_gateway_config import mask_secret


class WhatsappConfigOut(BaseModel):
    """Config returned to the client — the access token is masked, never sent in full."""
    model_config = ConfigDict(from_attributes=True)

    phone_number_id:       str = ""
    template_name:         str = ""
    otp_template_name:     str = ""
    template_language:     str = "en"
    portal_base_url:       str = ""
    is_active:              bool = False
    access_token_masked:   str = ""
    has_access_token:      bool = False
    updated_at:             Optional[datetime] = None

    @classmethod
    def from_model(cls, config) -> "WhatsappConfigOut":
        token = config.access_token or ""
        return cls(
            phone_number_id=config.phone_number_id or "",
            template_name=config.template_name or "",
            otp_template_name=config.otp_template_name or "",
            template_language=config.template_language or "en",
            portal_base_url=config.portal_base_url or "",
            is_active=bool(config.is_active),
            access_token_masked=mask_secret(token),
            has_access_token=bool(token),
            updated_at=config.updated_at,
        )


class WhatsappConfigUpdate(BaseModel):
    """Body for PUT /settings/whatsapp-config.

    access_token: omit to leave the stored token unchanged; '' clears it.
    """
    phone_number_id:   str = ""
    template_name:     str = ""
    otp_template_name: str = ""
    template_language: str = "en"
    portal_base_url:   str = ""
    is_active:          bool = False
    access_token:       Optional[str] = None

    @field_validator("portal_base_url")
    @classmethod
    def _https_only(cls, v: str) -> str:
        v = v.strip().rstrip("/")
        if v and not v.startswith("https://"):
            raise PydanticCustomError("portal_base_url_https", "Portal URL must start with https://")
        return v

    @field_validator("phone_number_id", "template_name", "otp_template_name", "template_language")
    @classmethod
    def _strip(cls, v: str) -> str:
        return v.strip() if v else v

    @field_validator("access_token")
    @classmethod
    def _strip_token(cls, v: Optional[str]) -> Optional[str]:
        return v.strip() if v is not None else v
