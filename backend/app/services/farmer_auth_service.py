"""
Farmer auth service — mobile + OTP login for the farmer self-service portal.
Mirrors app/services/auth_service.py's OTP flow (same Redis TTL/attempts pattern,
same settings), but looks up `farmers` instead of `users` and delivers the OTP via
WhatsApp (app/services/whatsapp_service.py) instead of just logging it, falling
back to the dev-log behavior when WhatsApp isn't configured.
"""
from __future__ import annotations

import logging
import random

from fastapi import Depends
from redis.asyncio import Redis
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.core.exceptions import not_found, unauthorized
from app.core.redis import get_redis
from app.database import get_db
from app.models.farmer import Farmer
from app.models.geography import District, Village
from app.models.soil_test import SoilTest
from app.schemas.farmer_auth import FarmerPublic, FarmerTokenResponse
from app.services.whatsapp_config_service import WhatsappConfigService
from app.services.whatsapp_service import send_otp
from app.utils.security import create_access_token

logger = logging.getLogger(__name__)

# Distinct Redis key namespace from staff OTP (otp:{mobile} / otp_attempts:{mobile})
# so a staff and a farmer OTP request for coincidentally-related mobiles never collide.
_OTP_KEY = "farmer_otp:{}"
_ATTEMPTS_KEY = "farmer_otp_attempts:{}"


class FarmerAuthService:
    def __init__(self, db: AsyncSession, redis: Redis) -> None:
        self.db = db
        self.redis = redis

    async def _get_active_farmer(self, mobile: str) -> Farmer | None:
        """A farmer this mobile number may log in as — must be a real (non-draft,
        non-deleted) registration AND must have had at least one soil test ordered
        for them in the past. Being registered in the welfare program alone is not
        enough: the portal is soil-test history only, gated by actual soil-test use.
        """
        result = await self.db.execute(
            select(Farmer).where(
                Farmer.mobile == mobile, Farmer.deleted_at.is_(None), Farmer.is_draft.is_(False)
            )
        )
        farmer = result.scalar_one_or_none()
        if farmer is None:
            return None

        has_soil_test = (
            await self.db.execute(
                select(SoilTest.id)
                .where(or_(SoilTest.farmer_id == farmer.id, SoilTest.farmer_mobile == mobile))
                .limit(1)
            )
        ).first()
        return farmer if has_soil_test else None

    def _issue_token(self, farmer: Farmer, village_name: str | None, district_name: str | None) -> FarmerTokenResponse:
        token = create_access_token({"sub": str(farmer.id), "type": "farmer"})
        return FarmerTokenResponse(
            access_token=token,
            farmer=FarmerPublic(
                id=farmer.id, name=farmer.name, mobile=farmer.mobile, farmer_code=farmer.farmer_code,
                village_name=village_name, district_name=district_name,
            ),
        )

    async def otp_available(self) -> bool:
        """Whether a Leadership user has set up and enabled WhatsApp sharing (the same
        config farmer OTP delivery uses — see _deliver_otp). Used to decide whether the
        login page's "Farmer Login" tab is worth showing at all — otherwise a farmer
        would pick it and have no real way to receive a code."""
        config = await WhatsappConfigService(self.db).get_config()
        return bool(
            config and config.is_active and config.phone_number_id
            and config.access_token and config.otp_template_name
        )

    async def request_otp(self, mobile: str) -> tuple[int, str | None]:
        """Generate, store and send an OTP. Returns (ttl_seconds, dev_otp) — dev_otp is
        the plaintext code, returned to the caller ONLY when WhatsApp isn't configured
        yet (same condition as the server-log fallback), so the login screen can show
        it directly instead of someone having to dig through server logs. It is never
        returned once a real WhatsApp send is actually attempted."""
        farmer = await self._get_active_farmer(mobile)
        if not farmer:
            raise not_found("No soil test registration found for this mobile number")

        ttl = settings.otp_expiry_seconds
        otp = f"{random.randint(0, 999_999):06d}"
        await self.redis.set(_OTP_KEY.format(mobile), otp, ex=ttl)
        await self.redis.delete(_ATTEMPTS_KEY.format(mobile))

        delivered = await self._deliver_otp(mobile, otp, ttl)
        return ttl, (None if delivered else otp)

    async def _deliver_otp(self, mobile: str, otp: str, ttl: int) -> bool:
        """Returns True only if the OTP was actually, successfully delivered via
        WhatsApp. False covers both "not configured yet" and "configured but the send
        failed" (bad credentials, unapproved template, Meta outage, ...) — either way
        the farmer has no way to receive the code, so the caller falls back to showing
        it on screen rather than silently locking them out."""
        from app.services.whatsapp_service import is_success  # local: avoid a service-to-service import cycle

        config_service = WhatsappConfigService(self.db)
        config = await config_service.get_config()
        if config and config.is_active and config.phone_number_id and config.access_token and config.otp_template_name:
            response = await send_otp(config, mobile, otp)
            if is_success(response):
                return True
            logger.warning("Farmer OTP WhatsApp send failed for %s: %s — falling back to on-screen display", mobile, response.get("error"))
            return False
        # Same dev-mode fallback as staff OTP — WhatsApp not configured yet.
        logger.warning("[DEV FARMER OTP] %s -> %s (expires in %ss)", mobile, otp, ttl)
        return False

    async def verify_otp(self, mobile: str, otp: str) -> FarmerTokenResponse:
        attempts_key = _ATTEMPTS_KEY.format(mobile)
        attempts = int(await self.redis.get(attempts_key) or 0)
        if attempts >= settings.otp_max_attempts:
            raise unauthorized("Too many incorrect attempts. Please request a new OTP.")

        stored = await self.redis.get(_OTP_KEY.format(mobile))
        if not stored or stored != otp:
            await self.redis.incr(attempts_key)
            await self.redis.expire(attempts_key, settings.otp_expiry_seconds)
            raise unauthorized("Invalid or expired OTP")

        await self.redis.delete(_OTP_KEY.format(mobile))
        await self.redis.delete(attempts_key)

        farmer = await self._get_active_farmer(mobile)
        if not farmer:
            raise unauthorized("No soil test registration found for this mobile number")

        village_name, district_name = await self._geography_names(farmer.village_id)
        return self._issue_token(farmer, village_name, district_name)

    async def _geography_names(self, village_id: int | None) -> tuple[str | None, str | None]:
        if not village_id:
            return None, None
        from app.models.geography import Taluka  # local: only needed for this lookup

        row = (
            await self.db.execute(
                select(Village.name, District.name)
                .join(Taluka, Village.taluka_id == Taluka.id)
                .join(District, Taluka.district_id == District.id)
                .where(Village.id == village_id)
            )
        ).first()
        return (row[0], row[1]) if row else (None, None)


def get_farmer_auth_service(db: AsyncSession = Depends(get_db), redis: Redis = Depends(get_redis)) -> FarmerAuthService:
    return FarmerAuthService(db, redis)
