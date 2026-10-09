"""mysoil_api_configs: base amount (price of one soil test)

Revision ID: 019
Revises: 018
Create Date: 2026-10-07

Editable in Settings → API Configuration; the New Soil Test payment step reads it.
"""

from alembic import op
import sqlalchemy as sa

revision      = "019"
down_revision = "018"
branch_labels = None
depends_on    = None


def upgrade() -> None:
    # The backend may already have added the column at startup (see app/main.py).
    existing = {c["name"] for c in sa.inspect(op.get_bind()).get_columns("mysoil_api_configs")}
    if "base_amount" not in existing:
        op.add_column(
            "mysoil_api_configs",
            sa.Column("base_amount", sa.Numeric(10, 2), nullable=False, server_default="100.00"),
        )


def downgrade() -> None:
    op.drop_column("mysoil_api_configs", "base_amount")
