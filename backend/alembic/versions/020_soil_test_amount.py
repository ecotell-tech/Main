"""soil_tests: amount charged per order (snapshot of the base amount)

Revision ID: 020
Revises: 019
Create Date: 2026-10-07

The price is editable in Settings, so each order keeps the amount that applied when it was placed;
the payment receipt reads it. Orders placed before this migration have no recorded amount (NULL).
"""

from alembic import op
import sqlalchemy as sa

revision      = "020"
down_revision = "019"
branch_labels = None
depends_on    = None


def upgrade() -> None:
    # The backend may already have added the column at startup (see app/main.py).
    existing = {c["name"] for c in sa.inspect(op.get_bind()).get_columns("soil_tests")}
    if "amount" not in existing:
        op.add_column("soil_tests", sa.Column("amount", sa.Numeric(10, 2), nullable=True))


def downgrade() -> None:
    op.drop_column("soil_tests", "amount")
