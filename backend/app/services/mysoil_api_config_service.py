from __future__ import annotations

from fastapi import Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crud import BaseRepository
from app.database import get_db
from app.models.auth import User
from app.models.mysoil_api_config import MysoilApiConfig
from app.schemas.mysoil_api_config import MysoilApiConfigUpdate

# Single-row table by convention — see mysoil_api_config.py module docstring.
CONFIG_ROW_ID = 1


class MysoilApiConfigRepository(BaseRepository[MysoilApiConfig]):
    def __init__(self, db: AsyncSession) -> None:
        super().__init__(MysoilApiConfig, db)

    async def get_singleton(self) -> MysoilApiConfig | None:
        result = await self.db.execute(
            select(MysoilApiConfig).where(MysoilApiConfig.id == CONFIG_ROW_ID)
        )
        return result.scalar_one_or_none()


class MysoilApiConfigService:
    def __init__(self, db: AsyncSession) -> None:
        self.repo = MysoilApiConfigRepository(db)

    async def get_config(self) -> MysoilApiConfig | None:
        return await self.repo.get_singleton()

    async def upsert_config(self, data: MysoilApiConfigUpdate, user: User) -> MysoilApiConfig:
        fields = {"base_url": data.base_url, "is_active": data.is_active}
        # Only touch the key if the client actually sent the field.
        if "api_key" in data.model_fields_set:
            fields["api_key"] = data.api_key
        if data.base_amount is not None:
            fields["base_amount"] = data.base_amount

        existing = await self.repo.get_singleton()
        if existing:
            return await self.repo.update(existing, updated_by_user_id=user.id, **fields)

        obj = await self.repo.create(id=CONFIG_ROW_ID, updated_by_user_id=user.id, **fields)
        return await self.repo.save(obj)


def get_mysoil_api_config_service(db: AsyncSession = Depends(get_db)) -> MysoilApiConfigService:
    return MysoilApiConfigService(db)
