"""Create razorpay_configs table + soil_tests Razorpay payment proof columns

Revision ID: 021
Revises: 020
Create Date: 2026-10-21

Razorpay key id/secret, editable by Leadership only from Settings → Payment Gateway.
Single row (id=1). The secret is stored as-is; the API only ever returns it masked.
soil_tests gains the verified payment proof (order id / payment id / signature) recorded
when an order is placed through Razorpay Checkout.
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.mysql import BIGINT as UBIGINT

revision      = "021"
down_revision = "020"
branch_labels = None
depends_on    = None


def upgrade() -> None:
    # The backend also creates/adds these at startup (see app/main.py) — don't fail if already there.
    if not sa.inspect(op.get_bind()).has_table("razorpay_configs"):
        op.create_table(
            "razorpay_configs",
            sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
            sa.Column("key_id",     sa.String(255), nullable=False, server_default=""),
            sa.Column("is_active",  sa.Boolean(),   nullable=False, server_default=sa.text("0")),
            sa.Column("key_secret", sa.String(255), nullable=True),
            sa.Column(
                "updated_by_user_id",
                UBIGINT(unsigned=True),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.text("CURRENT_TIMESTAMP")),
            sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.text("CURRENT_TIMESTAMP")),
            sa.PrimaryKeyConstraint("id"),
        )

    existing = {c["name"] for c in sa.inspect(op.get_bind()).get_columns("soil_tests")}
    if "razorpay_order_id" not in existing:
        op.add_column("soil_tests", sa.Column("razorpay_order_id", sa.String(64), nullable=True))
    if "razorpay_payment_id" not in existing:
        op.add_column("soil_tests", sa.Column("razorpay_payment_id", sa.String(64), nullable=True))
    if "razorpay_signature" not in existing:
        op.add_column("soil_tests", sa.Column("razorpay_signature", sa.String(128), nullable=True))


def downgrade() -> None:
    op.drop_column("soil_tests", "razorpay_signature")
    op.drop_column("soil_tests", "razorpay_payment_id")
    op.drop_column("soil_tests", "razorpay_order_id")
    op.drop_table("razorpay_configs")
