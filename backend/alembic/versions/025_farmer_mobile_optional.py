"""Make farmers.mobile nullable — bulk import rows may have no mobile on file

Revision ID: 025
Revises: 024
Create Date: 2026-11-04

MySQL's unique index already treats every NULL as distinct, so multiple
farmers with no mobile number don't collide with each other; only two real,
equal numbers still conflict.
"""

from alembic import op
import sqlalchemy as sa

revision      = "025"
down_revision = "024"
branch_labels = None
depends_on    = None


def upgrade() -> None:
    op.alter_column(
        "farmers", "mobile",
        existing_type=sa.String(15),
        nullable=True,
    )


def downgrade() -> None:
    op.alter_column(
        "farmers", "mobile",
        existing_type=sa.String(15),
        nullable=False,
    )
