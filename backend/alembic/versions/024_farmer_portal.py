"""Farmer self-service portal: soil_tests.farmer_id link + WhatsApp OTP template

Revision ID: 024
Revises: 023
Create Date: 2026-10-28

Adds the FK that lets a farmer's own login see their own soil test orders
(soil_tests had no link to farmers at all before this — only free-text name/
mobile), backfilled once by matching farmer_mobile to an existing farmers row.
Also adds whatsapp_configs.otp_template_name, a separate template from the
existing report-share-link template since the two need different approved
body-variable shapes (1 variable: the code, vs 2: name + link).
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.mysql import BIGINT as UBIGINT

revision      = "024"
down_revision = "023"
branch_labels = None
depends_on    = None


def upgrade() -> None:
    # The backend also adds these at startup (see app/main.py) — don't fail if already there.
    soil_tests_cols = {c["name"] for c in sa.inspect(op.get_bind()).get_columns("soil_tests")}
    if "farmer_id" not in soil_tests_cols:
        op.add_column("soil_tests", sa.Column("farmer_id", UBIGINT(unsigned=True), nullable=True))
        op.create_foreign_key(
            "fk_soil_tests_farmer", "soil_tests", "farmers", ["farmer_id"], ["id"], ondelete="SET NULL"
        )
        op.create_index("idx_soil_tests_farmer_id", "soil_tests", ["farmer_id"])

    # Idempotent either way — only touches rows where farmer_id is still unset.
    op.execute(
        "UPDATE soil_tests st JOIN farmers f ON st.farmer_mobile = f.mobile "
        "SET st.farmer_id = f.id WHERE st.farmer_id IS NULL AND st.farmer_mobile IS NOT NULL"
    )

    whatsapp_cols = {c["name"] for c in sa.inspect(op.get_bind()).get_columns("whatsapp_configs")}
    if "otp_template_name" not in whatsapp_cols:
        op.add_column("whatsapp_configs", sa.Column("otp_template_name", sa.String(120), nullable=False, server_default=""))


def downgrade() -> None:
    op.drop_column("whatsapp_configs", "otp_template_name")
    op.drop_index("idx_soil_tests_farmer_id", table_name="soil_tests")
    op.drop_constraint("fk_soil_tests_farmer", "soil_tests", type_="foreignkey")
    op.drop_column("soil_tests", "farmer_id")
