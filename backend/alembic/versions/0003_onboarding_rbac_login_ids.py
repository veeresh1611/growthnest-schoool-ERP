"""onboarding_rbac_login_ids

Revision ID: 0003_rbac_login_ids
Revises: 0002_pg_rls
Create Date: 2026-12-29 12:00:00.000000
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

from app.core.rls import apply_postgresql_rls_policies

revision: str = "0003_rbac_login_ids"
down_revision: Union[str, None] = "0002_pg_rls"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch_op:
        batch_op.alter_column("email", existing_type=sa.String(length=180), nullable=True)
        batch_op.add_column(sa.Column("username", sa.String(length=120), nullable=True))
        batch_op.add_column(sa.Column("must_change_password", sa.Boolean(), nullable=False, server_default=sa.false()))
        batch_op.add_column(sa.Column("temp_password_issued_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.create_index("ix_users_username", ["username"], unique=True)

    with op.batch_alter_table("user_school_memberships") as batch_op:
        batch_op.add_column(sa.Column("login_id", sa.String(length=80), nullable=True))
        batch_op.create_index("ix_user_school_memberships_login_id", ["login_id"], unique=False)
        batch_op.create_unique_constraint("uq_school_login_id", ["school_id", "login_id"])

    op.create_table(
        "user_class_assignments",
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("class_id", sa.String(length=36), nullable=False),
        sa.Column("section_id", sa.String(length=36), nullable=True),
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("school_id", sa.String(length=36), nullable=False),
        sa.ForeignKeyConstraint(["class_id"], ["classes.id"]),
        sa.ForeignKeyConstraint(["section_id"], ["sections.id"]),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("school_id", "user_id", "class_id", "section_id", name="uq_user_class_sec_assign"),
    )
    op.create_index("ix_user_class_assignments_school_id", "user_class_assignments", ["school_id"], unique=False)
    op.create_index("ix_user_class_assignments_user_id", "user_class_assignments", ["user_id"], unique=False)
    op.create_index("ix_user_class_assignments_class_id", "user_class_assignments", ["class_id"], unique=False)

    op.create_table(
        "role_permission_configs",
        sa.Column("school_id", sa.String(length=36), nullable=True),
        sa.Column("role_name", sa.String(length=40), nullable=False),
        sa.Column("permissions_json", sa.Text(), nullable=False),
        sa.Column("updated_by_id", sa.String(length=36), nullable=True),
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["school_id"], ["schools.id"]),
        sa.ForeignKeyConstraint(["updated_by_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("school_id", "role_name", name="uq_role_perm_scope"),
    )
    op.create_index("ix_role_permission_configs_school_id", "role_permission_configs", ["school_id"], unique=False)
    op.create_index("ix_role_permission_configs_role_name", "role_permission_configs", ["role_name"], unique=False)

    apply_postgresql_rls_policies(op.get_bind())


def downgrade() -> None:
    op.drop_table("role_permission_configs")
    op.drop_table("user_class_assignments")
    with op.batch_alter_table("user_school_memberships") as batch_op:
        batch_op.drop_constraint("uq_school_login_id", type_="unique")
        batch_op.drop_index("ix_user_school_memberships_login_id")
        batch_op.drop_column("login_id")
    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_index("ix_users_username")
        batch_op.drop_column("temp_password_issued_at")
        batch_op.drop_column("must_change_password")
        batch_op.drop_column("username")
        batch_op.alter_column("email", existing_type=sa.String(length=180), nullable=False)
