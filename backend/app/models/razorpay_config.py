"""
razorpay_config.py — Single global row holding the Razorpay payment gateway
connection settings (key id + secret key).

key_id is Razorpay's publishable id — safe to send to the browser (Checkout
needs it client-side). key_secret is used server-side only, to create orders
and verify payment signatures (see routers/soil_test.py), and is never
returned as-is by the API. Single row by convention (id=1), same as
mysoil_api_configs.
"""

from sqlalchemy import BigInteger, Boolean, Column, DateTime, ForeignKey, String, func

from app.database import Base


class RazorpayConfig(Base):
    __tablename__ = "razorpay_configs"

    id = Column(BigInteger, primary_key=True, autoincrement=True)

    key_id    = Column(String(255), nullable=False, server_default="")
    is_active = Column(Boolean, nullable=False, server_default="0")

    # Sensitive — never returned as-is by the API
    key_secret = Column(String(255), nullable=True)

    updated_by_user_id = Column(BigInteger, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    created_at = Column(DateTime, nullable=False, server_default=func.now())
    updated_at = Column(DateTime, nullable=False, server_default=func.now(), onupdate=func.now())
