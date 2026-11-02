from __future__ import annotations

from fastapi import Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crud import BaseRepository
from app.database import get_db
from app.models.auth import User
from app.models.whatsapp_config import WhatsappConfig
from app.schemas.whatsapp_config import WhatsappConfigUpdate

# Single-row table by convention — see whatsapp_config.py module docstring.
CONFIG_ROW_ID = 1


class WhatsappConfigRepository(BaseRepository[WhatsappConfig]):
    def __init__(self, db: AsyncSession) -> None:
        super().__init__(WhatsappConfig, db)

    async def get_singleton(self) -> WhatsappConfig | None:
        result = await self.db.execute(
            select(WhatsappConfig).where(WhatsappConfig.id == CONFIG_ROW_ID)
        )
        return result.scalar_one_or_none()


class WhatsappConfigService:
    def __init__(self, db: AsyncSession) -> None:
        self.repo = WhatsappConfigRepository(db)

    async def get_config(self) -> WhatsappConfig | None:
        return await self.repo.get_singleton()

    async def upsert_config(self, data: WhatsappConfigUpdate, user: User) -> WhatsappConfig:
        fields = {
            "phone_number_id": data.phone_number_id,
            "template_name": data.template_name,
            "otp_template_name": data.otp_template_name,
            "template_language": data.template_language or "en",
            "portal_base_url": data.portal_base_url,
            "is_active": data.is_active,
        }
        # Only touch the token if the client actually sent the field.
        if "access_token" in data.model_fields_set:
            fields["access_token"] = data.access_token

        existing = await self.repo.get_singleton()
        if existing:
            return await self.repo.update(existing, updated_by_user_id=user.id, **fields)

        obj = await self.repo.create(id=CONFIG_ROW_ID, updated_by_user_id=user.id, **fields)
        return await self.repo.save(obj)


def get_whatsapp_config_service(db: AsyncSession = Depends(get_db)) -> WhatsappConfigService:
    return WhatsappConfigService(db)
