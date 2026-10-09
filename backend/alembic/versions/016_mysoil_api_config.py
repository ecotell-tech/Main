"""Create mysoil_api_configs table — single global row for MySoil Partner API settings

Revision ID: 016
Revises: 015
Create Date: 2026-10-06

Base URL + secret bearer key for the MySoil Partner API, editable by
Leadership/Admin from Settings → API Configuration. Single row (id=1).
The key is stored as-is; the API only ever returns it masked.
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.mysql import BIGINT as UBIGINT

revision      = "016"
down_revision = "015"
branch_labels = None
depends_on    = None


def upgrade() -> None:
    # The backend also creates this table at startup (see app/main.py) — don't fail if it is already there.
    if sa.inspect(op.get_bind()).has_table("mysoil_api_configs"):
        return

    op.create_table(
        "mysoil_api_configs",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("base_url",  sa.String(500), nullable=False, server_default=""),
        sa.Column("is_active", sa.Boolean(),   nullable=False, server_default=sa.text("0")),
        sa.Column("api_key",   sa.String(255), nullable=True),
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


def downgrade() -> None:
    op.drop_table("mysoil_api_configs")
