from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, field_validator
from pydantic_core import PydanticCustomError

from app.schemas.sms_gateway_config import mask_secret

_KEY_ID_PREFIXES = ("rzp_test_", "rzp_live_")


def _mode_from_key_id(key_id: str) -> Optional[str]:
    if key_id.startswith("rzp_test_"):
        return "test"
    if key_id.startswith("rzp_live_"):
        return "live"
    return None


class RazorpayConfigOut(BaseModel):
    """Config returned to the client. key_id is public (needed by Checkout);
    key_secret is masked, never sent in full."""
    model_config = ConfigDict(from_attributes=True)

    key_id:           str = ""
    is_active:        bool = False
    key_secret_masked: str = ""
    has_key_secret:   bool = False
    mode:             Optional[Literal["test", "live"]] = None
    updated_at:       Optional[datetime] = None

    @classmethod
    def from_model(cls, config) -> "RazorpayConfigOut":
        secret = config.key_secret or ""
        key_id = config.key_id or ""
        return cls(
            key_id=key_id,
            is_active=bool(config.is_active),
            key_secret_masked=mask_secret(secret),
            has_key_secret=bool(secret),
            mode=_mode_from_key_id(key_id),
            updated_at=config.updated_at,
        )


class RazorpayConfigUpdate(BaseModel):
    """Body for PUT /settings/razorpay-config.

    key_secret: omit to leave the stored secret unchanged; '' clears it.
    """
    key_id:     str = ""
    is_active:  bool = False
    key_secret: Optional[str] = None

    @field_validator("key_id")
    @classmethod
    def _valid_prefix(cls, v: str) -> str:
        v = v.strip()
        if v and not v.startswith(_KEY_ID_PREFIXES):
            raise PydanticCustomError("key_id_prefix", "Key ID must start with rzp_test_ or rzp_live_")
        return v

    @field_validator("key_secret")
    @classmethod
    def _strip_secret(cls, v: Optional[str]) -> Optional[str]:
        return v.strip() if v is not None else v
