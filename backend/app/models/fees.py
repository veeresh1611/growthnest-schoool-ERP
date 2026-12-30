from datetime import date, datetime
from decimal import Decimal
from typing import Optional

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, TenantScopedMixin, TimestampMixin


class FeeCategory(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "fee_categories"
    __table_args__ = (UniqueConstraint("school_id", "code", name="uq_fee_category_code"),)

    name: Mapped[str] = mapped_column(String(120), nullable=False)
    code: Mapped[str] = mapped_column(String(30), nullable=False)
    category_type: Mapped[str] = mapped_column(
        String(30), default="tuition"
    )  # admission | tuition | examination | transport | library | other
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_recurring: Mapped[bool] = mapped_column(Boolean, default=True)


class FeeStructure(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "fee_structures"

    academic_year_id: Mapped[str] = mapped_column(String(36), ForeignKey("academic_years.id"), nullable=False, index=True)
    class_id: Mapped[str] = mapped_column(String(36), ForeignKey("classes.id"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    frequency: Mapped[str] = mapped_column(String(30), default="quarterly")  # monthly | quarterly | term | annual
    total_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    due_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class FeeStructureItem(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "fee_structure_items"

    fee_structure_id: Mapped[str] = mapped_column(String(36), ForeignKey("fee_structures.id"), nullable=False, index=True)
    fee_category_id: Mapped[str] = mapped_column(String(36), ForeignKey("fee_categories.id"), nullable=False)
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    installment_label: Mapped[str] = mapped_column(String(60), default="Annual / Term")
    due_day: Mapped[int] = mapped_column(Integer, default=10)


class StudentFeeAccount(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "student_fee_accounts"
    __table_args__ = (
        UniqueConstraint("school_id", "student_id", "academic_year_id", name="uq_student_fee_year"),
    )

    academic_year_id: Mapped[str] = mapped_column(String(36), ForeignKey("academic_years.id"), nullable=False, index=True)
    student_id: Mapped[str] = mapped_column(String(36), ForeignKey("students.id"), nullable=False, index=True)
    fee_structure_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("fee_structures.id"), nullable=True)
    total_fee: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    concession_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    late_fee_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    paid_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    refunded_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    balance_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    due_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True, index=True)
    status: Mapped[str] = mapped_column(String(20), default="unpaid", index=True)  # unpaid | partial | paid | overdue


class FeeConcession(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "fee_concessions"

    student_fee_account_id: Mapped[str] = mapped_column(String(36), ForeignKey("student_fee_accounts.id"), nullable=False, index=True)
    student_id: Mapped[str] = mapped_column(String(36), ForeignKey("students.id"), nullable=False)
    concession_type: Mapped[str] = mapped_column(String(50), nullable=False)  # Scholarship | Sibling | Merit | Staff Ward | Financial Aid
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    approved_by_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="approved")


class FeePayment(TimestampMixin, TenantScopedMixin, Base):
    """Immutable financial payment record. Completed transactions are never silently deleted."""
    __tablename__ = "fee_payments"
    __table_args__ = (
        UniqueConstraint("school_id", "receipt_number", name="uq_fee_receipt_number"),
        UniqueConstraint("school_id", "idempotency_key", name="uq_fee_payment_idempotency"),
    )

    student_fee_account_id: Mapped[str] = mapped_column(String(36), ForeignKey("student_fee_accounts.id"), nullable=False, index=True)
    student_id: Mapped[str] = mapped_column(String(36), ForeignKey("students.id"), nullable=False, index=True)
    academic_year_id: Mapped[str] = mapped_column(String(36), ForeignKey("academic_years.id"), nullable=False, index=True)
    receipt_number: Mapped[str] = mapped_column(String(60), nullable=False, index=True)
    idempotency_key: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    payment_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    late_fee_component: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    payment_mode: Mapped[str] = mapped_column(String(30), nullable=False, index=True)  # cash | upi | bank_transfer | online | cheque
    transaction_ref: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    fee_breakdown_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    remarks: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    collected_by_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="completed")  # completed | partially_refunded | refunded


class FeeRefund(TimestampMixin, TenantScopedMixin, Base):
    """Immutable refund / reversal ledger record linked to a completed payment."""
    __tablename__ = "fee_refunds"
    __table_args__ = (
        UniqueConstraint("school_id", "refund_number", name="uq_fee_refund_number"),
    )

    fee_payment_id: Mapped[str] = mapped_column(String(36), ForeignKey("fee_payments.id"), nullable=False, index=True)
    student_fee_account_id: Mapped[str] = mapped_column(String(36), ForeignKey("student_fee_accounts.id"), nullable=False)
    student_id: Mapped[str] = mapped_column(String(36), ForeignKey("students.id"), nullable=False)
    refund_number: Mapped[str] = mapped_column(String(60), nullable=False)
    refund_date: Mapped[date] = mapped_column(Date, nullable=False)
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    refund_mode: Mapped[str] = mapped_column(String(30), default="bank_transfer")
    transaction_ref: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    processed_by_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)


class FeeReminder(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "fee_reminders"

    student_id: Mapped[str] = mapped_column(String(36), ForeignKey("students.id"), nullable=False, index=True)
    student_fee_account_id: Mapped[str] = mapped_column(String(36), ForeignKey("student_fee_accounts.id"), nullable=False)
    channel: Mapped[str] = mapped_column(String(30), default="in_app")  # in_app | email | sms | whatsapp
    message: Mapped[str] = mapped_column(Text, nullable=False)
    delivery_status: Mapped[str] = mapped_column(String(30), default="queued_in_app")
    sent_by_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)
    sent_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class SchoolExpense(TimestampMixin, TenantScopedMixin, Base):
    """Operational expense ledger managed by Accountant / School Admin."""
    __tablename__ = "school_expenses"

    academic_year_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("academic_years.id"), nullable=True, index=True)
    expense_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    category: Mapped[str] = mapped_column(String(60), nullable=False, index=True)  # Utilities | Maintenance | Stationery | Salaries | Events | Infrastructure | Other
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    vendor_name: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    payment_mode: Mapped[str] = mapped_column(String(30), default="bank_transfer")  # cash | upi | bank_transfer | cheque
    reference_no: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    remarks: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="recorded")  # recorded | cancelled
    recorded_by_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)

