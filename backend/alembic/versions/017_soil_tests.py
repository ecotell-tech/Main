"""Create soil_tests table — MySoil soil-test orders placed from My Soil Test

Revision ID: 017
Revises: 016
Create Date: 2026-10-06

One row per order: who placed it, the farmer/field details sent to MySoil,
MySoil's report id/status and, once completed, the full report JSON (used to
show the result and generate the PDF).
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import mysql
from sqlalchemy.dialects.mysql import BIGINT as UBIGINT

revision      = "017"
down_revision = "016"
branch_labels = None
depends_on    = None


def upgrade() -> None:
    # The backend also creates this table at startup (see app/main.py) — don't fail if it is already there.
    if sa.inspect(op.get_bind()).has_table("soil_tests"):
        return

    op.create_table(
        "soil_tests",

        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),

        sa.Column("partner_order_id", sa.String(64), nullable=False),
        sa.Column("report_id",        sa.String(36), nullable=True),
        sa.Column("status",           sa.String(20), nullable=False, server_default="processing"),
        sa.Column("mode",             sa.String(10), nullable=True),

        sa.Column("language",          sa.String(2),   nullable=False, server_default="en"),
        sa.Column("crop",              sa.String(48),  nullable=True),
        sa.Column("farmer_name",       sa.String(160), nullable=True),
        sa.Column("farmer_mobile",     sa.String(10),  nullable=True),
        sa.Column("district",          sa.String(120), nullable=True),
        sa.Column("taluka",            sa.String(120), nullable=True),
        sa.Column("village",           sa.String(120), nullable=True),
        sa.Column("survey_number",     sa.String(60),  nullable=True),
        sa.Column("latitude",          sa.Numeric(11, 8), nullable=False),
        sa.Column("longitude",         sa.Numeric(11, 8), nullable=False),
        sa.Column("area_value",        sa.Numeric(14, 3), nullable=True),
        sa.Column("area_unit",         sa.String(10),  nullable=True),
        sa.Column("payment_reference", sa.String(64),  nullable=True),

        sa.Column("report_json", mysql.JSON(), nullable=True),

        sa.Column(
            "created_by_user_id",
            UBIGINT(unsigned=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),

        sa.Column("completed_at", sa.DateTime(), nullable=True),
        sa.Column("created_at",   sa.DateTime(), nullable=False, server_default=sa.text("CURRENT_TIMESTAMP")),
        sa.Column("updated_at",   sa.DateTime(), nullable=False, server_default=sa.text("CURRENT_TIMESTAMP")),

        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("partner_order_id", name="uq_soil_tests_partner_order_id"),
    )
    op.create_index("ix_soil_tests_created_by", "soil_tests", ["created_by_user_id"])
    op.create_index("ix_soil_tests_created_at", "soil_tests", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_soil_tests_created_at", table_name="soil_tests")
    op.drop_index("ix_soil_tests_created_by", table_name="soil_tests")
    op.drop_table("soil_tests")
