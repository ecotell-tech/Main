from __future__ import annotations

from fastapi import Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crud import BaseRepository
from app.database import get_db
from app.models.auth import User
from app.models.razorpay_config import RazorpayConfig
from app.schemas.razorpay_config import RazorpayConfigUpdate

# Single-row table by convention — see razorpay_config.py module docstring.
CONFIG_ROW_ID = 1


class RazorpayConfigRepository(BaseRepository[RazorpayConfig]):
    def __init__(self, db: AsyncSession) -> None:
        super().__init__(RazorpayConfig, db)

    async def get_singleton(self) -> RazorpayConfig | None:
        result = await self.db.execute(
            select(RazorpayConfig).where(RazorpayConfig.id == CONFIG_ROW_ID)
        )
        return result.scalar_one_or_none()


class RazorpayConfigService:
    def __init__(self, db: AsyncSession) -> None:
        self.repo = RazorpayConfigRepository(db)

    async def get_config(self) -> RazorpayConfig | None:
        return await self.repo.get_singleton()

    async def upsert_config(self, data: RazorpayConfigUpdate, user: User) -> RazorpayConfig:
        fields = {"key_id": data.key_id, "is_active": data.is_active}
        # Only touch the secret if the client actually sent the field.
        if "key_secret" in data.model_fields_set:
            fields["key_secret"] = data.key_secret

        existing = await self.repo.get_singleton()
        if existing:
            return await self.repo.update(existing, updated_by_user_id=user.id, **fields)

        obj = await self.repo.create(id=CONFIG_ROW_ID, updated_by_user_id=user.id, **fields)
        return await self.repo.save(obj)


def get_razorpay_config_service(db: AsyncSession = Depends(get_db)) -> RazorpayConfigService:
    return RazorpayConfigService(db)
