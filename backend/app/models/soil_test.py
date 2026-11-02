"""
soil_test.py — One row per MySoil soil-test order placed from My Soil Test.

Stores who ordered it, the farmer/field details that were sent, and (once
MySoil finishes) the full report JSON so the result can be shown again — and
turned into a PDF — without calling MySoil every time.
"""

from sqlalchemy import BigInteger, Column, DateTime, ForeignKey, JSON, Numeric, SmallInteger, String, func

from app.database import Base


class SoilTest(Base):
    __tablename__ = "soil_tests"

    id = Column(BigInteger, primary_key=True, autoincrement=True)

    # MySoil identifiers
    partner_order_id = Column(String(64), nullable=False, unique=True)
    report_id        = Column(String(36), nullable=True)   # MySoil's reportId (uuid)
    status           = Column(String(20), nullable=False, server_default="processing")  # pending | processing | completed | failed | error
    mode             = Column(String(10), nullable=True)   # test | live (from the key prefix)

    # What was ordered
    language       = Column(String(2), nullable=False, server_default="en")
    crop           = Column(String(48), nullable=True)
    farmer_name    = Column(String(160), nullable=True)
    farmer_mobile  = Column(String(10), nullable=True)
    district       = Column(String(120), nullable=True)
    taluka         = Column(String(120), nullable=True)
    village        = Column(String(120), nullable=True)
    survey_number  = Column(String(60), nullable=True)
    latitude       = Column(Numeric(11, 8), nullable=False)
    longitude      = Column(Numeric(11, 8), nullable=False)
    area_value     = Column(Numeric(14, 3), nullable=True)
    area_unit      = Column(String(10), nullable=True)
    payment_reference = Column(String(64), nullable=True)   # Razorpay payment id (verified) — see razorpay_payment_id below
    amount            = Column(Numeric(10, 2), nullable=True)  # price (INR) charged for this test, snapshotted when the order was placed

    # Razorpay payment — signature-verified server-side before the row is saved (see routers/soil_test.py)
    razorpay_order_id   = Column(String(64), nullable=True)
    razorpay_payment_id = Column(String(64), nullable=True)
    razorpay_signature  = Column(String(128), nullable=True)

    # WhatsApp report-link sharing — token regenerated fresh on every Share click (old links stop working)
    report_share_token            = Column(String(64), nullable=True, unique=True)
    report_share_token_expires_at = Column(DateTime, nullable=True)
    report_shared_at              = Column(DateTime, nullable=True)
    report_share_status           = Column(JSON, nullable=True)  # last WhatsApp API response, or {"error": ...}

    # MySoil's full Report JSON — set once the report completes
    report_json = Column(JSON, nullable=True)

    # Audit trail of the order call itself, so an order is never lost even when MySoil rejects it or is unreachable:
    request_json    = Column(JSON, nullable=True)         # exact body sent to POST /reports
    api_http_status = Column(SmallInteger, nullable=True)  # HTTP status of MySoil's last answer (NULL = no answer)
    api_response    = Column(JSON, nullable=True)         # MySoil's last answer as received (or {"error": ...})

    created_by_user_id = Column(BigInteger, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    # The farmer this order is for, when resolvable — NULL on legacy rows that predate this
    # column and couldn't be matched by mobile at migration time. Always set on farmer-portal
    # self-service orders; best-effort resolved by mobile on staff-placed orders.
    farmer_id = Column(BigInteger, ForeignKey("farmers.id", ondelete="SET NULL"), nullable=True)

    completed_at = Column(DateTime, nullable=True)
    created_at   = Column(DateTime, nullable=False, server_default=func.now())
    updated_at   = Column(DateTime, nullable=False, server_default=func.now(), onupdate=func.now())
