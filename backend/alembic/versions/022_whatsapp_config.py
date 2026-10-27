"""Create whatsapp_configs table + soil_tests report-share columns

Revision ID: 022
Revises: 021
Create Date: 2026-10-27

WhatsApp Business (Cloud API) phone number id / access token / template name,
editable by Leadership only from Settings -> WhatsApp Sharing. Single row (id=1).
soil_tests gains an opaque, expiring share token used by the public,
unauthenticated report-viewing page a farmer opens from the WhatsApp link.
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.mysql import BIGINT as UBIGINT

revision      = "022"
down_revision = "021"
branch_labels = None
depends_on    = None


def upgrade() -> None:
    # The backend also creates/adds these at startup (see app/main.py) — don't fail if already there.
    if not sa.inspect(op.get_bind()).has_table("whatsapp_configs"):
        op.create_table(
            "whatsapp_configs",
            sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
            sa.Column("phone_number_id",   sa.String(64),  nullable=False, server_default=""),
            sa.Column("template_name",     sa.String(120), nullable=False, server_default=""),
            sa.Column("template_language", sa.String(10),  nullable=False, server_default="en"),
            sa.Column("portal_base_url",   sa.String(500), nullable=False, server_default=""),
            sa.Column("is_active",         sa.Boolean(),   nullable=False, server_default=sa.text("0")),
            sa.Column("access_token",      sa.String(500), nullable=True),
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
    if "report_share_token" not in existing:
        op.add_column("soil_tests", sa.Column("report_share_token", sa.String(64), nullable=True))
        op.create_unique_constraint("uq_soil_tests_report_share_token", "soil_tests", ["report_share_token"])
    if "report_share_token_expires_at" not in existing:
        op.add_column("soil_tests", sa.Column("report_share_token_expires_at", sa.DateTime(), nullable=True))
    if "report_shared_at" not in existing:
        op.add_column("soil_tests", sa.Column("report_shared_at", sa.DateTime(), nullable=True))
    if "report_share_status" not in existing:
        op.add_column("soil_tests", sa.Column("report_share_status", sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column("soil_tests", "report_share_status")
    op.drop_column("soil_tests", "report_shared_at")
    op.drop_column("soil_tests", "report_share_token_expires_at")
    op.drop_constraint("uq_soil_tests_report_share_token", "soil_tests", type_="unique")
    op.drop_column("soil_tests", "report_share_token")
    op.drop_table("whatsapp_configs")
