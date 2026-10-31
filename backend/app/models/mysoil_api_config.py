"""
mysoil_api_config.py — Single global row holding the MySoil Partner API
connection settings (base URL + secret bearer key).

The key is only ever used server-side (see routers/mysoil_api_config.py) —
the MySoil spec forbids calling the API from a browser. The API returns the
key masked, never in full. Single row by convention (id=1).
"""

from sqlalchemy import BigInteger, Boolean, Column, DateTime, ForeignKey, Numeric, String, func

from app.database import Base


class MysoilApiConfig(Base):
    __tablename__ = "mysoil_api_configs"

    id = Column(BigInteger, primary_key=True, autoincrement=True)

    base_url  = Column(String(500), nullable=False, server_default="")
    is_active = Column(Boolean, nullable=False, server_default="0")

    # Price (INR) a user pays for one soil test — set in Settings → API Configuration, shown on the payment step.
    base_amount = Column(Numeric(10, 2), nullable=False, server_default="100.00")

    # Sensitive — never returned as-is by the API
    api_key = Column(String(255), nullable=True)

    updated_by_user_id = Column(BigInteger, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    created_at = Column(DateTime, nullable=False, server_default=func.now())
    updated_at = Column(DateTime, nullable=False, server_default=func.now(), onupdate=func.now())
