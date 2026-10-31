"""Add farmers indexes for the list query (is_draft+created_at, review_status)

Revision ID: 023
Revises: 022
Create Date: 2026-10-27

The Farmers list page filters on is_draft, orders by created_at, and (on the
"Rejected" tab) filters on review_status — none of which had a supporting
index, forcing a filesort/full scan on every page once the table has real
volume. idx_farmers_plan_status and idx_farmers_adoption_score already exist;
this fills the two remaining gaps.
"""

from alembic import op
import sqlalchemy as sa

revision      = "023"
down_revision = "022"
branch_labels = None
depends_on    = None


def upgrade() -> None:
    # The backend also creates these at startup (see app/main.py) — don't fail if already there.
    existing = {i["name"] for i in sa.inspect(op.get_bind()).get_indexes("farmers")}
    if "idx_farmers_is_draft_created" not in existing:
        op.create_index("idx_farmers_is_draft_created", "farmers", ["is_draft", "created_at"])
    if "idx_farmers_review_status" not in existing:
        op.create_index("idx_farmers_review_status", "farmers", ["review_status"])


def downgrade() -> None:
    op.drop_index("idx_farmers_review_status", table_name="farmers")
    op.drop_index("idx_farmers_is_draft_created", table_name="farmers")
