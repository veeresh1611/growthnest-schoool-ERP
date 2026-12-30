"""school_admin_erp_expenses_lesson_plans_timetable_approvals

Revision ID: 0004_school_admin_erp
Revises: 0003_rbac_login_ids
Create Date: 2026-12-30 12:00:00.000000
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

from app.core.rls import apply_postgresql_rls_policies

revision: str = "0004_school_admin_erp"
down_revision: Union[str, None] = "0003_rbac_login_ids"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "school_expenses",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("school_id", sa.String(length=36), sa.ForeignKey("schools.id"), nullable=False, index=True),
        sa.Column("academic_year_id", sa.String(length=36), sa.ForeignKey("academic_years.id"), nullable=True, index=True),
        sa.Column("expense_date", sa.Date(), nullable=False, index=True),
        sa.Column("category", sa.String(length=60), nullable=False, index=True),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("vendor_name", sa.String(length=160), nullable=True),
        sa.Column("amount", sa.Numeric(12, 2), nullable=False),
        sa.Column("payment_mode", sa.String(length=30), nullable=False, server_default="bank_transfer"),
        sa.Column("reference_no", sa.String(length=120), nullable=True),
        sa.Column("remarks", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="recorded"),
        sa.Column("recorded_by_id", sa.String(length=36), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "lesson_plans",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("school_id", sa.String(length=36), sa.ForeignKey("schools.id"), nullable=False, index=True),
        sa.Column("academic_year_id", sa.String(length=36), sa.ForeignKey("academic_years.id"), nullable=False, index=True),
        sa.Column("class_id", sa.String(length=36), sa.ForeignKey("classes.id"), nullable=False, index=True),
        sa.Column("section_id", sa.String(length=36), sa.ForeignKey("sections.id"), nullable=True),
        sa.Column("subject_id", sa.String(length=36), sa.ForeignKey("subjects.id"), nullable=False, index=True),
        sa.Column("teacher_id", sa.String(length=36), sa.ForeignKey("staff_profiles.id"), nullable=True, index=True),
        sa.Column("syllabus_topic_id", sa.String(length=36), sa.ForeignKey("syllabi.id"), nullable=True),
        sa.Column("lesson_date", sa.Date(), nullable=False, index=True),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("objectives", sa.Text(), nullable=True),
        sa.Column("teaching_method", sa.String(length=120), nullable=True),
        sa.Column("status", sa.String(length=30), nullable=False, server_default="planned"),
        sa.Column("remarks", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "timetable_approvals",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("school_id", sa.String(length=36), sa.ForeignKey("schools.id"), nullable=False, index=True),
        sa.Column("academic_year_id", sa.String(length=36), sa.ForeignKey("academic_years.id"), nullable=False, index=True),
        sa.Column("class_id", sa.String(length=36), sa.ForeignKey("classes.id"), nullable=False),
        sa.Column("section_id", sa.String(length=36), sa.ForeignKey("sections.id"), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="draft"),
        sa.Column("approved_by_id", sa.String(length=36), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("remarks", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("school_id", "academic_year_id", "class_id", "section_id", name="uq_tt_approval_cls_sec"),
    )

    apply_postgresql_rls_policies(op.get_bind())


def downgrade() -> None:
    op.drop_table("timetable_approvals")
    op.drop_table("lesson_plans")
    op.drop_table("school_expenses")
