from fastapi import APIRouter, Depends, HTTPException, status

from app.dependencies.auth import get_current_user
from app.models.auth import User
from app.models.razorpay_config import RazorpayConfig
from app.schemas.razorpay_config import RazorpayConfigOut, RazorpayConfigUpdate
from app.services.razorpay_config_service import RazorpayConfigService, get_razorpay_config_service

router = APIRouter()

# Leadership (manager) only — the one locked, all-permissions super-admin role.
# Checked by role name so no new permission row has to be seeded into existing databases.
_ALLOWED_ROLES = {"manager"}


async def require_razorpay_config_access(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role.name not in _ALLOWED_ROLES:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only Leadership can manage the payment gateway configuration")
    return current_user


@router.get("", response_model=RazorpayConfigOut)
async def get_razorpay_config(
    service: RazorpayConfigService = Depends(get_razorpay_config_service),
    current_user: User = Depends(require_razorpay_config_access),
):
    """Return the saved Razorpay config. The key secret is masked, never sent in full."""
    config = await service.get_config()
    return RazorpayConfigOut.from_model(config or RazorpayConfig())


@router.put("", response_model=RazorpayConfigOut)
async def update_razorpay_config(
    body: RazorpayConfigUpdate,
    service: RazorpayConfigService = Depends(get_razorpay_config_service),
    current_user: User = Depends(require_razorpay_config_access),
):
    """Save the Razorpay config. Omit key_secret to keep the stored secret; '' clears it."""
    config = await service.upsert_config(body, current_user)
    return RazorpayConfigOut.from_model(config)
