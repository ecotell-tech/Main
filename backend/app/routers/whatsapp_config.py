from fastapi import APIRouter, Depends, HTTPException, status

from app.dependencies.auth import get_current_user
from app.models.auth import User
from app.models.whatsapp_config import WhatsappConfig
from app.schemas.whatsapp_config import WhatsappConfigOut, WhatsappConfigUpdate
from app.services.whatsapp_config_service import WhatsappConfigService, get_whatsapp_config_service

router = APIRouter()

# Leadership (manager) only — the one locked, all-permissions super-admin role.
# Checked by role name so no new permission row has to be seeded into existing databases.
_ALLOWED_ROLES = {"manager"}


async def require_whatsapp_config_access(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role.name not in _ALLOWED_ROLES:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only Leadership can manage the WhatsApp configuration")
    return current_user


@router.get("", response_model=WhatsappConfigOut)
async def get_whatsapp_config(
    service: WhatsappConfigService = Depends(get_whatsapp_config_service),
    current_user: User = Depends(require_whatsapp_config_access),
):
    """Return the saved WhatsApp config. The access token is masked, never sent in full."""
    config = await service.get_config()
    return WhatsappConfigOut.from_model(config or WhatsappConfig())


@router.put("", response_model=WhatsappConfigOut)
async def update_whatsapp_config(
    body: WhatsappConfigUpdate,
    service: WhatsappConfigService = Depends(get_whatsapp_config_service),
    current_user: User = Depends(require_whatsapp_config_access),
):
    """Save the WhatsApp config. Omit access_token to keep the stored token; '' clears it."""
    config = await service.upsert_config(body, current_user)
    return WhatsappConfigOut.from_model(config)
