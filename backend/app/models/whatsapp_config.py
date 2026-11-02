"""
whatsapp_config.py — Single global row holding the WhatsApp Business (Cloud API)
connection settings used to share soil test report links and farmer-portal login
OTPs with farmers.

access_token is a long-lived System User token, used server-side only, and is
never returned as-is by the API. Single row by convention (id=1), same as
mysoil_api_configs / razorpay_configs.
"""

from sqlalchemy import BigInteger, Boolean, Column, DateTime, ForeignKey, String, func

from app.database import Base


class WhatsappConfig(Base):
    __tablename__ = "whatsapp_configs"

    id = Column(BigInteger, primary_key=True, autoincrement=True)

    phone_number_id   = Column(String(64), nullable=False, server_default="")
    template_name     = Column(String(120), nullable=False, server_default="")  # soil-test report-link template
    otp_template_name = Column(String(120), nullable=False, server_default="")  # farmer-portal login OTP template
    template_language = Column(String(10), nullable=False, server_default="en")
    # Base URL the share link is built from, e.g. https://portal.example.org -> /report/{token}
    portal_base_url = Column(String(500), nullable=False, server_default="")
    is_active        = Column(Boolean, nullable=False, server_default="0")

    # Sensitive — never returned as-is by the API
    access_token = Column(String(500), nullable=True)

    updated_by_user_id = Column(BigInteger, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    created_at = Column(DateTime, nullable=False, server_default=func.now())
    updated_at = Column(DateTime, nullable=False, server_default=func.now(), onupdate=func.now())
