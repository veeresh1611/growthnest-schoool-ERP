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

from app.core.database import Base, SoftDeleteMixin, TenantScopedMixin, TimestampMixin


# ==================== STAFF & HR ====================

class Department(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "departments"
    __table_args__ = (UniqueConstraint("school_id", "name", name="uq_department_name"),)

    name: Mapped[str] = mapped_column(String(100), nullable=False)
    code: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)


class Designation(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "designations"
    __table_args__ = (UniqueConstraint("school_id", "name", name="uq_designation_name"),)

    name: Mapped[str] = mapped_column(String(100), nullable=False)
    category: Mapped[str] = mapped_column(String(30), default="Teaching")  # Teaching | Non-Teaching | Admin


class StaffProfile(TimestampMixin, TenantScopedMixin, SoftDeleteMixin, Base):
    __tablename__ = "staff_profiles"
    __table_args__ = (UniqueConstraint("school_id", "employee_code", name="uq_staff_emp_code"),)

    employee_code: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    user_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id"), nullable=True, index=True)
    full_name: Mapped[str] = mapped_column(String(180), nullable=False, index=True)
    email: Mapped[str] = mapped_column(String(180), nullable=False)
    phone: Mapped[str] = mapped_column(String(25), nullable=False)
    gender: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    date_of_birth: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    joining_date: Mapped[date] = mapped_column(Date, nullable=False)
    department_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("departments.id"), nullable=True)
    designation_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("designations.id"), nullable=True)
    is_teaching: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    qualification: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    experience_years: Mapped[int] = mapped_column(Integer, default=0)
    specialization: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    address: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    photo_key: Mapped[Optional[str]] = mapped_column(String(300), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="active")


class SalaryStructure(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "salary_structures"
    __table_args__ = (UniqueConstraint("school_id", "staff_id", name="uq_salary_staff"),)

    staff_id: Mapped[str] = mapped_column(String(36), ForeignKey("staff_profiles.id"), nullable=False, index=True)
    basic_salary: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    hra: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    da: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    allowances: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    pf_deduction: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    tds_deduction: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    other_deductions: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))


class PayrollRun(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "payroll_runs"
    __table_args__ = (UniqueConstraint("school_id", "month", "year", name="uq_payroll_month_year"),)

    month: Mapped[int] = mapped_column(Integer, nullable=False)
    year: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="processed")
    total_net_payout: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    processed_by_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)


class Payslip(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "payslips"
    __table_args__ = (UniqueConstraint("school_id", "payroll_run_id", "staff_id", name="uq_payslip_run_staff"),)

    payroll_run_id: Mapped[str] = mapped_column(String(36), ForeignKey("payroll_runs.id"), nullable=False, index=True)
    staff_id: Mapped[str] = mapped_column(String(36), ForeignKey("staff_profiles.id"), nullable=False, index=True)
    month: Mapped[int] = mapped_column(Integer, nullable=False)
    year: Mapped[int] = mapped_column(Integer, nullable=False)
    gross_salary: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    total_deductions: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    net_salary: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    days_worked: Mapped[int] = mapped_column(Integer, default=26)
    payment_status: Mapped[str] = mapped_column(String(20), default="paid")


class StaffDocument(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "staff_documents"

    staff_id: Mapped[str] = mapped_column(String(36), ForeignKey("staff_profiles.id"), nullable=False, index=True)
    document_type: Mapped[str] = mapped_column(String(60), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    file_key: Mapped[str] = mapped_column(String(300), nullable=False)


# ==================== TIMETABLE ====================

class PeriodConfig(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "period_configs"
    __table_args__ = (UniqueConstraint("school_id", "period_number", name="uq_period_number"),)

    period_number: Mapped[int] = mapped_column(Integer, nullable=False)
    name: Mapped[str] = mapped_column(String(60), nullable=False)  # Period 1, Recess Break
    start_time: Mapped[str] = mapped_column(String(10), nullable=False)
    end_time: Mapped[str] = mapped_column(String(10), nullable=False)
    is_break: Mapped[bool] = mapped_column(Boolean, default=False)


class TimetableEntry(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "timetable_entries"
    __table_args__ = (
        UniqueConstraint("school_id", "academic_year_id", "class_id", "section_id", "day_of_week", "period_id", name="uq_tt_class_slot"),
        UniqueConstraint("school_id", "academic_year_id", "day_of_week", "period_id", "teacher_id", name="uq_tt_teacher_conflict"),
    )

    academic_year_id: Mapped[str] = mapped_column(String(36), ForeignKey("academic_years.id"), nullable=False, index=True)
    class_id: Mapped[str] = mapped_column(String(36), ForeignKey("classes.id"), nullable=False)
    section_id: Mapped[str] = mapped_column(String(36), ForeignKey("sections.id"), nullable=False)
    day_of_week: Mapped[int] = mapped_column(Integer, nullable=False)  # 1=Mon .. 6=Sat
    period_id: Mapped[str] = mapped_column(String(36), ForeignKey("period_configs.id"), nullable=False)
    subject_id: Mapped[str] = mapped_column(String(36), ForeignKey("subjects.id"), nullable=False)
    teacher_id: Mapped[str] = mapped_column(String(36), ForeignKey("staff_profiles.id"), nullable=False)
    classroom_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("classrooms.id"), nullable=True)


class TimetableApproval(TimestampMixin, TenantScopedMixin, Base):
    """Tracks Principal approval status of a class-section timetable."""
    __tablename__ = "timetable_approvals"
    __table_args__ = (
        UniqueConstraint("school_id", "academic_year_id", "class_id", "section_id", name="uq_tt_approval_cls_sec"),
    )

    academic_year_id: Mapped[str] = mapped_column(String(36), ForeignKey("academic_years.id"), nullable=False, index=True)
    class_id: Mapped[str] = mapped_column(String(36), ForeignKey("classes.id"), nullable=False)
    section_id: Mapped[str] = mapped_column(String(36), ForeignKey("sections.id"), nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="draft")  # draft | approved
    approved_by_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)
    approved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    remarks: Mapped[Optional[str]] = mapped_column(Text, nullable=True)



# ==================== COMMUNICATION ====================

class Announcement(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "announcements"

    title: Mapped[str] = mapped_column(String(200), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    audience: Mapped[str] = mapped_column(String(30), default="all")  # all | parents | teachers | students | staff
    priority: Mapped[str] = mapped_column(String(20), default="normal")  # normal | important | urgent
    published_by_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class Circular(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "circulars"

    circular_no: Mapped[str] = mapped_column(String(50), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    audience: Mapped[str] = mapped_column(String(30), default="all")
    issue_date: Mapped[date] = mapped_column(Date, nullable=False)
    attachment_key: Mapped[Optional[str]] = mapped_column(String(300), nullable=True)


class CommunicationIntegrationConfig(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "communication_integration_configs"
    __table_args__ = (UniqueConstraint("school_id", "channel", name="uq_comm_channel_school"),)

    channel: Mapped[str] = mapped_column(String(30), nullable=False)  # sms | email | whatsapp | payment_gateway
    provider_name: Mapped[str] = mapped_column(String(80), default="Unconfigured")
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    is_configured: Mapped[bool] = mapped_column(Boolean, default=False)
    config_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # non-secret settings (sender ID, host, etc.)
    has_credentials: Mapped[bool] = mapped_column(Boolean, default=False)
    last_verified_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class NotificationLog(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "notification_logs"

    channel: Mapped[str] = mapped_column(String(30), nullable=False)  # in_app | sms | email | whatsapp
    recipient_type: Mapped[str] = mapped_column(String(30), nullable=False)
    recipient_contact: Mapped[str] = mapped_column(String(180), nullable=False)
    subject: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(40), nullable=False)  # delivered_in_app | not_configured | sent | failed
    provider_note: Mapped[Optional[str]] = mapped_column(String(250), nullable=True)
    sent_by_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)


class InAppNotification(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "in_app_notifications"

    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(40), default="general")
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    link_path: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)


# ==================== LIBRARY ====================

class BookCategory(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "book_categories"
    __table_args__ = (UniqueConstraint("school_id", "name", name="uq_book_cat_name"),)

    name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class Book(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "books"

    category_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("book_categories.id"), nullable=True)
    isbn: Mapped[Optional[str]] = mapped_column(String(40), nullable=True, index=True)
    title: Mapped[str] = mapped_column(String(220), nullable=False, index=True)
    author: Mapped[str] = mapped_column(String(160), nullable=False)
    publisher: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    rack_location: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    total_copies: Mapped[int] = mapped_column(Integer, default=1)
    available_copies: Mapped[int] = mapped_column(Integer, default=1)


class BookIssue(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "book_issues"

    book_id: Mapped[str] = mapped_column(String(36), ForeignKey("books.id"), nullable=False, index=True)
    student_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("students.id"), nullable=True, index=True)
    staff_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("staff_profiles.id"), nullable=True)
    issue_date: Mapped[date] = mapped_column(Date, nullable=False)
    due_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    return_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    fine_amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("0.00"))
    fine_paid: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(20), default="issued", index=True)  # issued | returned | overdue


# ==================== TRANSPORT ====================

class Vehicle(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "vehicles"
    __table_args__ = (UniqueConstraint("school_id", "registration_no", name="uq_vehicle_reg"),)

    registration_no: Mapped[str] = mapped_column(String(40), nullable=False)
    vehicle_type: Mapped[str] = mapped_column(String(40), default="School Bus")
    capacity: Mapped[int] = mapped_column(Integer, default=40)
    insurance_expiry: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    fitness_expiry: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="active")


class Driver(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "drivers"

    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    phone: Mapped[str] = mapped_column(String(25), nullable=False)
    license_number: Mapped[str] = mapped_column(String(60), nullable=False)
    license_expiry: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    vehicle_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("vehicles.id"), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="active")


class TransportRoute(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "transport_routes"

    name: Mapped[str] = mapped_column(String(140), nullable=False)
    route_code: Mapped[str] = mapped_column(String(30), nullable=False)
    vehicle_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("vehicles.id"), nullable=True)
    driver_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("drivers.id"), nullable=True)
    monthly_fee_inr: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("1500.00"))


class RouteStop(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "route_stops"

    route_id: Mapped[str] = mapped_column(String(36), ForeignKey("transport_routes.id"), nullable=False, index=True)
    stop_name: Mapped[str] = mapped_column(String(160), nullable=False)
    pickup_time: Mapped[Optional[str]] = mapped_column(String(10), nullable=True)
    drop_time: Mapped[Optional[str]] = mapped_column(String(10), nullable=True)
    stop_order: Mapped[int] = mapped_column(Integer, default=1)
    monthly_fee_inr: Mapped[Optional[Decimal]] = mapped_column(Numeric(10, 2), nullable=True)


class StudentTransportAllocation(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "student_transport_allocations"
    __table_args__ = (
        UniqueConstraint("school_id", "student_id", "academic_year_id", name="uq_student_transport_year"),
    )

    academic_year_id: Mapped[str] = mapped_column(String(36), ForeignKey("academic_years.id"), nullable=False)
    student_id: Mapped[str] = mapped_column(String(36), ForeignKey("students.id"), nullable=False, index=True)
    route_id: Mapped[str] = mapped_column(String(36), ForeignKey("transport_routes.id"), nullable=False)
    stop_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("route_stops.id"), nullable=True)
    monthly_fee_inr: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("1500.00"))
    status: Mapped[str] = mapped_column(String(20), default="active")


class VehicleDocument(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "vehicle_documents"

    vehicle_id: Mapped[str] = mapped_column(String(36), ForeignKey("vehicles.id"), nullable=False, index=True)
    document_type: Mapped[str] = mapped_column(String(60), nullable=False)
    expiry_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    file_key: Mapped[Optional[str]] = mapped_column(String(300), nullable=True)


# ==================== INVENTORY & ASSETS ====================

class AssetCategory(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "asset_categories"
    __table_args__ = (UniqueConstraint("school_id", "name", name="uq_asset_cat_name"),)

    name: Mapped[str] = mapped_column(String(100), nullable=False)
    item_group: Mapped[str] = mapped_column(String(30), default="Asset")  # Asset | Stationery | Equipment


class SchoolAsset(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "school_assets"

    category_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("asset_categories.id"), nullable=True)
    asset_code: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(180), nullable=False)
    item_type: Mapped[str] = mapped_column(String(30), default="Equipment")  # Asset | Equipment | Furniture | IT
    location: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    purchase_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    purchase_cost_inr: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    condition_status: Mapped[str] = mapped_column(String(30), default="Good")  # Good | Maintenance | Retired


class StationeryItem(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "stationery_items"

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    sku: Mapped[str] = mapped_column(String(40), nullable=False)
    unit: Mapped[str] = mapped_column(String(20), default="Units")
    quantity_in_stock: Mapped[int] = mapped_column(Integer, default=0)
    reorder_level: Mapped[int] = mapped_column(Integer, default=10)
    unit_cost_inr: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("0.00"))


class PurchaseRecord(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "purchase_records"

    invoice_no: Mapped[str] = mapped_column(String(60), nullable=False)
    vendor_name: Mapped[str] = mapped_column(String(180), nullable=False)
    item_description: Mapped[str] = mapped_column(String(250), nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    total_cost_inr: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    purchase_date: Mapped[date] = mapped_column(Date, nullable=False)


class AssetAllocation(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "asset_allocations"

    asset_id: Mapped[str] = mapped_column(String(36), ForeignKey("school_assets.id"), nullable=False, index=True)
    allocated_to: Mapped[str] = mapped_column(String(160), nullable=False)
    location: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    allocated_date: Mapped[date] = mapped_column(Date, nullable=False)
    returned_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="allocated")


class MaintenanceRecord(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "maintenance_records"

    asset_id: Mapped[str] = mapped_column(String(36), ForeignKey("school_assets.id"), nullable=False, index=True)
    maintenance_date: Mapped[date] = mapped_column(Date, nullable=False)
    issue_description: Mapped[str] = mapped_column(Text, nullable=False)
    vendor_or_technician: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    cost_inr: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("0.00"))
    status: Mapped[str] = mapped_column(String(20), default="completed")
