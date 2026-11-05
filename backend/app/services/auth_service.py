"""
Auth service — encapsulates login, OTP, and token logic.
Keeps business rules out of the router layer.
"""
from __future__ import annotations

import logging
import random

from fastapi import Depends
from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.config import settings
from app.core.exceptions import unauthorized
from app.core.redis import get_redis
from app.database import get_db
from app.models.auth import User
from app.schemas.auth import TokenResponse, UserPublic
from app.utils.security import create_access_token, hash_password, verify_password

logger = logging.getLogger(__name__)

_TITLES = {"dr.", "mr.", "mrs.", "ms.", "prof.", "dr", "mr", "mrs", "ms", "prof"}

def _initials(name: str) -> str:
    parts = [p for p in name.split() if p.lower() not in _TITLES]
    if len(parts) >= 2:
        return f"{parts[0][0]}{parts[-1][0]}".upper()
    if parts:
        return parts[0][:2].upper() if len(parts[0]) >= 2 else parts[0].upper()
    return name[:2].upper()


class AuthService:
    def __init__(self, db: AsyncSession, redis: Redis) -> None:
        self.db = db
        self.redis = redis

    def _issue_token(self, user: User) -> TokenResponse:
        token = create_access_token({"sub": str(user.id), "role": user.role.name})
        return TokenResponse(
            access_token=token,
            user=UserPublic(
                id=user.id,
                name=user.name,
                mobile=user.mobile,
                role=user.role.name,
                initials=_initials(user.name),
                manager_user_id=user.manager_user_id,
            ),
        )

    async def _get_active_user(self, mobile: str) -> User | None:
        result = await self.db.execute(
            select(User)
            .options(selectinload(User.role))
            .where(User.mobile == mobile, User.deleted_at.is_(None))
        )
        return result.scalar_one_or_none()

    async def otp_available(self) -> bool:
        """Whether a Leadership user has set up and enabled an SMS gateway. Used to decide
        whether the login page's "Staff OTP" tab is worth showing at all — otherwise staff
        would pick it and have no real way to receive a code."""
        from app.services.sms_gateway_config_service import SmsGatewayConfigService  # local: avoid a service-to-service import cycle

        config = await SmsGatewayConfigService(self.db).get_config()
        return bool(config and config.is_active and config.request_url.strip())

    async def login(self, mobile: str, password: str) -> TokenResponse:
        user = await self._get_active_user(mobile)

        if not user or not user.password_hash or not verify_password(password, user.password_hash):
            raise unauthorized("Invalid mobile or password")

        if user.status != "active":
            raise unauthorized("Account is not active")

        return self._issue_token(user)

    async def request_otp(self, mobile: str) -> tuple[int, str | None]:
        """Generate and store an OTP. Returns (ttl_seconds, dev_otp) — dev_otp is the
        plaintext code, returned to the caller ONLY because no SMS gateway send
        integration is wired up yet (SmsGatewayConfigPage only stores provider config,
        nothing actually sends through it). Without this, staff have no way to receive
        the code at all, so OTP login would be unusable. Also logged server-side at
        WARNING level for visibility. Once a real SMS send is wired up, this should
        mirror FarmerAuthService._deliver_otp: only set dev_otp when delivery didn't
        actually happen."""
        user = await self._get_active_user(mobile)
        if not user or user.status != "active":
            raise unauthorized("No active account found for this mobile number")

        ttl = settings.otp_expiry_seconds
        otp = f"{random.randint(0, 999_999):06d}"
        await self.redis.set(f"otp:{mobile}", otp, ex=ttl)
        await self.redis.delete(f"otp_attempts:{mobile}")

        logger.warning("[DEV OTP] %s -> %s (expires in %ss)", mobile, otp, ttl)
        return ttl, otp

    async def verify_otp(self, mobile: str, otp: str) -> TokenResponse:
        attempts_key = f"otp_attempts:{mobile}"
        attempts = int(await self.redis.get(attempts_key) or 0)
        if attempts >= settings.otp_max_attempts:
            raise unauthorized("Too many incorrect attempts. Please request a new OTP.")

        stored = await self.redis.get(f"otp:{mobile}")
        if not stored or stored != otp:
            await self.redis.incr(attempts_key)
            await self.redis.expire(attempts_key, settings.otp_expiry_seconds)
            raise unauthorized("Invalid or expired OTP")

        await self.redis.delete(f"otp:{mobile}")
        await self.redis.delete(attempts_key)

        user = await self._get_active_user(mobile)
        if not user or user.status != "active":
            raise unauthorized("Account is not active")

        return self._issue_token(user)

    async def change_password(self, user: User, current_password: str, new_password: str) -> None:
        if not user.password_hash or not verify_password(current_password, user.password_hash):
            raise unauthorized("Current password is incorrect")
        user.password_hash = hash_password(new_password)
        await self.db.commit()


# ── FastAPI dependency ────────────────────────────────────────

def get_auth_service(db: AsyncSession = Depends(get_db), redis: Redis = Depends(get_redis)) -> AuthService:
    return AuthService(db, redis)
