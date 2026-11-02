from __future__ import annotations

import secrets
from datetime import datetime, timedelta
from typing import Any, Optional

from fastapi import Depends
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crud import BaseRepository
from app.core.pagination import PageParams
from app.database import get_db
from app.models.auth import User
from app.models.soil_test import SoilTest

# Roles that can see every user's soil tests; everyone else sees only their own.
VIEW_ALL_ROLES = {"manager", "admin"}

# A share link stays valid for this long after each (re)share.
SHARE_TOKEN_VALIDITY = timedelta(days=30)


def _parse_dt(value: Optional[str]) -> Optional[datetime]:
    """MySoil sends ISO-8601 with an offset (+05:30). Store naive UTC like the other tables."""
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value)
    except ValueError:
        return None
    if dt.tzinfo is not None:
        dt = dt.astimezone(tz=None).replace(tzinfo=None)
    return dt


class SoilTestRepository(BaseRepository[SoilTest]):
    def __init__(self, db: AsyncSession) -> None:
        super().__init__(SoilTest, db)

    async def get_by_order_id(self, partner_order_id: str) -> SoilTest | None:
        result = await self.db.execute(select(SoilTest).where(SoilTest.partner_order_id == partner_order_id))
        return result.scalar_one_or_none()

    async def get_by_share_token(self, token: str) -> SoilTest | None:
        result = await self.db.execute(
            select(SoilTest).where(
                SoilTest.report_share_token == token,
                SoilTest.report_share_token_expires_at > func.now(),
            )
        )
        return result.scalar_one_or_none()


class SoilTestService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = SoilTestRepository(db)

    @staticmethod
    def can_view(row: SoilTest, user: User) -> bool:
        return user.role.name in VIEW_ALL_ROLES or row.created_by_user_id == user.id

    async def begin_order(
        self, order: dict[str, Any], mode: Optional[str], created_by_user_id: Optional[int] = None,
        amount: Optional[Any] = None, razorpay_order_id: Optional[str] = None,
        razorpay_payment_id: Optional[str] = None, razorpay_signature: Optional[str] = None,
        farmer_id: Optional[int] = None,
    ) -> SoilTest:
        """Save the order *before* MySoil is called, so it exists (and shows in the list) whatever happens next.

        created_by_user_id: the staff member who placed it (None for a farmer-portal self-service order).
        farmer_id: the farmer it's for, when resolvable — always set on farmer-portal orders, best-effort
        resolved by mobile on staff-placed ones (see routers/soil_test.py and routers/farmer_portal.py).
        """
        loc, farmer, area = order["location"], order.get("farmer") or {}, order.get("area") or {}
        existing = await self.repo.get_by_order_id(order["partnerOrderId"])
        if existing and existing.report_id:
            # MySoil already accepted this reference — keep the original request and status untouched.
            return existing

        fields = dict(
            status="pending",
            mode=mode,
            language=order["language"],
            crop=order.get("crop"),
            farmer_name=farmer.get("name"),
            farmer_mobile=farmer.get("mobile"),
            district=loc.get("district"),
            taluka=loc.get("taluka"),
            village=loc.get("village"),
            survey_number=loc.get("surveyNumber"),
            latitude=loc["latitude"],
            longitude=loc["longitude"],
            area_value=area.get("value"),
            area_unit=area.get("unit"),
            payment_reference=order.get("paymentReference"),
            request_json=order,
        )
        if amount is not None and (existing is None or existing.amount is None):
            fields["amount"] = amount  # the price that applied when this order was placed
        if razorpay_order_id is not None:
            fields["razorpay_order_id"] = razorpay_order_id
            fields["razorpay_payment_id"] = razorpay_payment_id
            fields["razorpay_signature"] = razorpay_signature
            fields["payment_reference"] = razorpay_payment_id
        if farmer_id is not None and (existing is None or existing.farmer_id is None):
            fields["farmer_id"] = farmer_id
        if existing:  # an earlier attempt that never got an accepted answer — same owner, refreshed details
            return await self.repo.update(existing, **fields)
        obj = await self.repo.create(
            partner_order_id=order["partnerOrderId"], created_by_user_id=created_by_user_id, **fields
        )
        return await self.repo.save(obj)

    async def get_user_with_role(self, user_id: Optional[int]) -> Optional[User]:
        if user_id is None:
            return None
        from sqlalchemy.orm import selectinload  # local: only the receipt needs the role
        res = await self.db.execute(select(User).options(selectinload(User.role)).where(User.id == user_id))
        return res.scalar_one_or_none()

    async def apply_response(self, row: SoilTest, http_status: int, data: Any, raw: Optional[str]) -> SoilTest:
        """Store MySoil's answer to POST /reports — accepted (200/202) or rejected (400/403/409/…)."""
        fields: dict[str, Any] = {
            "api_http_status": http_status,
            "api_response": data if isinstance(data, (dict, list)) else {"raw": raw},
        }
        if http_status in (200, 202) and isinstance(data, dict):
            fields["report_id"] = data.get("reportId")
            fields["status"] = data.get("status", "processing")
            if data.get("status") == "completed":
                fields["report_json"] = data
                fields["completed_at"] = _parse_dt(data.get("completedAt"))
        elif not row.report_id:
            fields["status"] = "error"  # rejected, and nothing was accepted earlier for this reference
        return await self.repo.update(row, **fields)

    async def apply_no_answer(self, row: SoilTest, message: str) -> SoilTest:
        """MySoil could not be reached (network error / timeout). The order stays in the list as an error."""
        fields: dict[str, Any] = {"api_http_status": None, "api_response": {"error": message}}
        if not row.report_id:
            fields["status"] = "error"
        return await self.repo.update(row, **fields)

    async def start_share(self, row: SoilTest) -> tuple[SoilTest, str]:
        """Mint a fresh share token (replacing any earlier one, so old links stop working)."""
        token = secrets.token_urlsafe(32)
        row = await self.repo.update(
            row,
            report_share_token=token,
            report_share_token_expires_at=datetime.utcnow() + SHARE_TOKEN_VALIDITY,
        )
        return row, token

    async def apply_share_result(self, row: SoilTest, response: dict) -> SoilTest:
        """Store what WhatsApp answered (or the connection error) — stamps report_shared_at on success only."""
        from app.services.whatsapp_service import is_success  # local: avoid a service-to-service import cycle

        fields: dict[str, Any] = {"report_share_status": response}
        if is_success(response):
            fields["report_shared_at"] = datetime.utcnow()
        return await self.repo.update(row, **fields)

    async def apply_report(self, row: SoilTest, report: dict) -> SoilTest:
        """Store a fresh MySoil Report (from GET /reports/{id}) on the row."""
        fields: dict[str, Any] = {"status": report.get("status", row.status)}
        if report.get("status") in ("completed", "failed"):
            fields["report_json"] = report  # a failed report carries `failure` (code / message / retryable)
        if report.get("status") == "completed":
            fields["completed_at"] = _parse_dt(report.get("completedAt"))
        return await self.repo.update(row, **fields)

    # Sort keys the list accepts -> the column(s) they sort by (first column is the main key).
    SORT_COLUMNS = {
        "created_at":       lambda: [SoilTest.created_at],
        "partner_order_id": lambda: [SoilTest.partner_order_id],
        "farmer_name":      lambda: [SoilTest.farmer_name],
        "location":         lambda: [SoilTest.village, SoilTest.district],
        "crop":             lambda: [SoilTest.crop],
        "language":         lambda: [SoilTest.language],
        "ordered_by":       lambda: [User.name],
        "status":           lambda: [SoilTest.status],
    }

    async def list_for_user(
        self, user: User, params: PageParams, search: Optional[str] = None,
        sort: str = "created_at", direction: str = "desc",
    ) -> tuple[list[tuple[SoilTest, Optional[str]]], int]:
        """Rows with the ordering user's name. Non-leadership users only see their own."""
        q = select(SoilTest, User.name).outerjoin(User, User.id == SoilTest.created_by_user_id)
        if user.role.name not in VIEW_ALL_ROLES:
            q = q.where(SoilTest.created_by_user_id == user.id)
        if search:
            like = f"%{search.strip()}%"
            q = q.where(or_(
                SoilTest.farmer_name.like(like),
                SoilTest.farmer_mobile.like(like),
                SoilTest.partner_order_id.like(like),
                SoilTest.village.like(like),
                SoilTest.district.like(like),
                SoilTest.crop.like(like),
            ))
        cols = self.SORT_COLUMNS.get(sort, self.SORT_COLUMNS["created_at"])()
        ordering = [c.desc() if direction == "desc" else c.asc() for c in cols]
        # id as the final tie-breaker keeps pages stable while rows share the same value
        q = q.order_by(*ordering, SoilTest.id.desc() if direction == "desc" else SoilTest.id.asc())

        total = (await self.db.execute(select(func.count()).select_from(q.order_by(None).subquery()))).scalar_one()
        rows = (await self.db.execute(q.offset(params.offset).limit(params.limit))).all()
        return [(r[0], r[1]) for r in rows], total

    async def list_for_farmer(self, farmer_id: int, params: PageParams) -> tuple[list[SoilTest], int]:
        """A farmer's own orders only — the farmer-portal counterpart to list_for_user."""
        q = select(SoilTest).where(SoilTest.farmer_id == farmer_id).order_by(SoilTest.created_at.desc(), SoilTest.id.desc())
        return await self.repo.paginate(q, params)


def get_soil_test_service(db: AsyncSession = Depends(get_db)) -> SoilTestService:
    return SoilTestService(db)
