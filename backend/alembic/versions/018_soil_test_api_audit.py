"""soil_tests: keep the exact order request and MySoil's last answer

Revision ID: 018
Revises: 017
Create Date: 2026-10-07

An order is now saved *before* MySoil is called and MySoil's answer is stored whatever it is
(accepted, rejected, or no answer at all), so no order is ever lost.
New status values: 'pending' (sent, no answer yet) and 'error' (rejected / unreachable).
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import mysql

revision      = "018"
down_revision = "017"
branch_labels = None
depends_on    = None

_COLUMNS = [
    ("request_json",    lambda: sa.Column("request_json", mysql.JSON(), nullable=True)),
    ("api_http_status", lambda: sa.Column("api_http_status", sa.SmallInteger(), nullable=True)),
    ("api_response",    lambda: sa.Column("api_response", mysql.JSON(), nullable=True)),
]


def upgrade() -> None:
    # The backend may already have added these at startup (see app/main.py) — skip what exists.
    existing = {c["name"] for c in sa.inspect(op.get_bind()).get_columns("soil_tests")}
    for name, make in _COLUMNS:
        if name not in existing:
            op.add_column("soil_tests", make())


def downgrade() -> None:
    for name, _ in reversed(_COLUMNS):
        op.drop_column("soil_tests", name)
