"""enable_postgresql_rls_policies

Revision ID: 0002_pg_rls
Revises: 8ebea0dcfe4e
Create Date: 2026-12-29 10:00:00.000000
"""
from typing import Sequence, Union
from alembic import op

from app.core.rls import apply_postgresql_rls_policies

revision: str = "0002_pg_rls"
down_revision: Union[str, None] = "8ebea0dcfe4e"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    apply_postgresql_rls_policies(op.get_bind())


def downgrade() -> None:
    pass
