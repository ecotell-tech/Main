from datetime import datetime
from decimal import Decimal
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator
from pydantic_core import PydanticCustomError

from app.schemas.sms_gateway_config import mask_secret


class MysoilApiConfigOut(BaseModel):
    """Config returned to the client — the key is masked, never sent in full."""
    model_config = ConfigDict(from_attributes=True)

    base_url:        str = ""
    is_active:       bool = False
    base_amount:     float = 100.0
    api_key_masked:  str = ""
    has_api_key:     bool = False
    mode:            Optional[Literal["test", "live"]] = None
    updated_at:      Optional[datetime] = None

    @classmethod
    def from_model(cls, config) -> "MysoilApiConfigOut":
        key = config.api_key or ""
        mode = "test" if key.startswith("msk_test_") else "live" if key.startswith("msk_live_") else None
        return cls(
            base_url=config.base_url or "",
            is_active=bool(config.is_active),
            base_amount=float(config.base_amount if config.base_amount is not None else 100),
            api_key_masked=mask_secret(key),
            has_api_key=bool(key),
            mode=mode,
            updated_at=config.updated_at,
        )


class MysoilApiConfigUpdate(BaseModel):
    """Body for PUT /settings/mysoil-api.

    api_key: omit to leave the stored key unchanged; '' clears it.
    """
    base_url:  str = ""
    is_active: bool = False
    api_key:   Optional[str] = None
    # INR per soil test. Omit to leave the saved amount unchanged.
    base_amount: Optional[Decimal] = Field(None, gt=0, le=100000)

    @field_validator("base_url")
    @classmethod
    def _https_only(cls, v: str) -> str:
        v = v.strip().rstrip("/")
        if v and not v.startswith("https://"):
            raise PydanticCustomError("base_url_https", "Base URL must start with https://")
        return v

    @field_validator("base_amount")
    @classmethod
    def _two_decimals(cls, v: Optional[Decimal]) -> Optional[Decimal]:
        if v is not None and v != v.quantize(Decimal("0.01")):
            raise PydanticCustomError("amount_decimals", "Amount can have at most 2 decimal places")
        return v

    @field_validator("api_key")
    @classmethod
    def _strip_key(cls, v: Optional[str]) -> Optional[str]:
        return v.strip() if v is not None else v


class MysoilApiTestCall(BaseModel):
    """Body for POST /settings/mysoil-api/test-call — read-only endpoints only."""
    endpoint: Literal["me", "crops"] = "me"
