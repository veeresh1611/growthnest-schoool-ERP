from datetime import date, datetime
from decimal import Decimal
from typing import Optional

from sqlalchemy import (
    BigInteger,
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
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, SoftDeleteMixin, TenantScopedMixin, TimestampMixin


class SubscriptionPlan(TimestampMixin, Base):
    __tablename__ = "subscription_plans"

    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    code: Mapped[str] = mapped_column(String(40), unique=True, nullable=False)
    price_monthly_inr: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    price_annual_inr: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    max_students: Mapped[int] = mapped_column(Integer, default=500)
    max_staff: Mapped[int] = mapped_column(Integer, default=100)
    max_storage_gb: Mapped[int] = mapped_column(Integer, default=10)
    features_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class School(TimestampMixin, SoftDeleteMixin, Base):
    __tablename__ = "schools"

    code: Mapped[str] = mapped_column(String(30), unique=True, nullable=False, index=True)
    slug: Mapped[str] = mapped_column(String(80), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    tagline: Mapped[Optional[str]] = mapped_column(String(250), nullable=True)
    board_type: Mapped[str] = mapped_column(String(60), default="CBSE")
    affiliation_no: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    udise_code: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    registration_no: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    logo_key: Mapped[Optional[str]] = mapped_column(String(300), nullable=True)
    signature_key: Mapped[Optional[str]] = mapped_column(String(300), nullable=True)
    address: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    city: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    state: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    pincode: Mapped[Optional[str]] = mapped_column(String(12), nullable=True)
    phone: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    email: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    website: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    principal_name: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="active", index=True)  # active | suspended | trial
    storage_used_bytes: Mapped[int] = mapped_column(BigInteger, default=0)

    settings: Mapped[Optional["SchoolSetting"]] = relationship(back_populates="school", uselist=False)


class SchoolSubscription(TimestampMixin, Base):
    __tablename__ = "school_subscriptions"

    school_id: Mapped[str] = mapped_column(String(36), ForeignKey("schools.id"), nullable=False, index=True)
    plan_id: Mapped[str] = mapped_column(String(36), ForeignKey("subscription_plans.id"), nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="active")  # active | trial | expired | cancelled
    billing_cycle: Mapped[str] = mapped_column(String(20), default="annual")
    amount_inr: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    auto_renew: Mapped[bool] = mapped_column(Boolean, default=True)


class PlatformAnnouncement(TimestampMixin, Base):
    __tablename__ = "platform_announcements"

    title: Mapped[str] = mapped_column(String(200), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    severity: Mapped[str] = mapped_column(String(20), default="info")  # info | warning | critical
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_by_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)


class User(TimestampMixin, Base):
    __tablename__ = "users"

    email: Mapped[Optional[str]] = mapped_column(String(180), unique=True, nullable=True, index=True)
    username: Mapped[Optional[str]] = mapped_column(String(120), unique=True, nullable=True, index=True)
    phone: Mapped[Optional[str]] = mapped_column(String(25), nullable=True, index=True)
    full_name: Mapped[str] = mapped_column(String(180), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    is_platform_super_admin: Mapped[bool] = mapped_column(Boolean, default=False)
    must_change_password: Mapped[bool] = mapped_column(Boolean, default=False)
    temp_password_issued_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    mfa_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    mfa_secret: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    last_login_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    memberships: Mapped[list["UserSchoolMembership"]] = relationship(back_populates="user")


class UserSchoolMembership(TimestampMixin, Base):
    __tablename__ = "user_school_memberships"
    __table_args__ = (
        UniqueConstraint("user_id", "school_id", name="uq_user_school_membership"),
        UniqueConstraint("school_id", "login_id", name="uq_school_login_id"),
    )

    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    school_id: Mapped[str] = mapped_column(String(36), ForeignKey("schools.id"), nullable=False, index=True)
    login_id: Mapped[Optional[str]] = mapped_column(String(80), nullable=True, index=True)
    role: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False)

    user: Mapped["User"] = relationship(back_populates="memberships")
    school: Mapped["School"] = relationship()


class UserClassAssignment(TimestampMixin, TenantScopedMixin, Base):
    """Relational assignment of a school user (e.g. Teacher / Coordinator) to Classes and Sections."""
    __tablename__ = "user_class_assignments"
    __table_args__ = (
        UniqueConstraint("school_id", "user_id", "class_id", "section_id", name="uq_user_class_sec_assign"),
    )

    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    class_id: Mapped[str] = mapped_column(String(36), ForeignKey("classes.id"), nullable=False, index=True)
    section_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("sections.id"), nullable=True)


class RolePermissionConfig(TimestampMixin, Base):
    """
    Dynamic RBAC permissions storage.
    - school_id IS NULL -> Platform-level default permissions configured by Platform Super Admin.
    - school_id IS NOT NULL -> School-level custom permissions configured by School Admin.
    """
    __tablename__ = "role_permission_configs"
    __table_args__ = (
        UniqueConstraint("school_id", "role_name", name="uq_role_perm_scope"),
    )

    school_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("schools.id"), nullable=True, index=True)
    role_name: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    permissions_json: Mapped[str] = mapped_column(Text, nullable=False)
    updated_by_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)


class RefreshToken(TimestampMixin, Base):
    __tablename__ = "refresh_tokens"

    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    school_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    role: Mapped[str] = mapped_column(String(40), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(128), unique=True, nullable=False, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    ip_address: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    user_agent: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)


class PasswordResetToken(TimestampMixin, Base):
    __tablename__ = "password_reset_tokens"

    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    token_hash: Mapped[str] = mapped_column(String(128), unique=True, nullable=False, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class SchoolSetting(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "school_settings"
    __table_args__ = (UniqueConstraint("school_id", name="uq_school_settings_school"),)

    school_id: Mapped[str] = mapped_column(String(36), ForeignKey("schools.id"), nullable=False, index=True)
    receipt_prefix: Mapped[str] = mapped_column(String(30), default="RCPT")
    receipt_next_seq: Mapped[int] = mapped_column(Integer, default=1001)
    receipt_footer: Mapped[str] = mapped_column(
        Text,
        default="This is a computer-generated fee receipt. Fees once paid are non-transferable and subject to school refund policy.",
    )
    receipt_show_powered_by: Mapped[bool] = mapped_column(Boolean, default=True)
    report_card_header: Mapped[Optional[str]] = mapped_column(String(250), nullable=True)
    report_card_footer: Mapped[Optional[str]] = mapped_column(
        Text, default="Promoted / Detained status is governed strictly by school examination policy."
    )
    academic_start_month: Mapped[int] = mapped_column(Integer, default=4)  # April
    student_portal_show_fees: Mapped[bool] = mapped_column(Boolean, default=True)
    late_fee_per_day: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("0.00"))
    min_attendance_percent: Mapped[Decimal] = mapped_column(Numeric(5, 2), default=Decimal("75.00"))
    late_cutoff_time: Mapped[str] = mapped_column(String(10), default="08:30")
    currency_symbol: Mapped[str] = mapped_column(String(10), default="₹")
    date_format: Mapped[str] = mapped_column(String(20), default="DD-MM-YYYY")
    require_admin_mfa: Mapped[bool] = mapped_column(Boolean, default=False)
    notify_parent_on_absence: Mapped[bool] = mapped_column(Boolean, default=True)
    permissions_override_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    school: Mapped["School"] = relationship(back_populates="settings")


class AuditLog(TimestampMixin, Base):
    __tablename__ = "audit_logs"

    school_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    user_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    action: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    entity_type: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    entity_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    details: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    ip_address: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    user_agent: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
