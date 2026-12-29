from datetime import date, datetime
from typing import Optional

from sqlalchemy import (
    Date,
    DateTime,
    ForeignKey,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, TenantScopedMixin, TimestampMixin


class StudentAttendance(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "student_attendance"
    __table_args__ = (
        UniqueConstraint("school_id", "student_id", "attendance_date", name="uq_student_attendance_day"),
    )

    academic_year_id: Mapped[str] = mapped_column(String(36), ForeignKey("academic_years.id"), nullable=False, index=True)
    student_id: Mapped[str] = mapped_column(String(36), ForeignKey("students.id"), nullable=False, index=True)
    class_id: Mapped[str] = mapped_column(String(36), ForeignKey("classes.id"), nullable=False, index=True)
    section_id: Mapped[str] = mapped_column(String(36), ForeignKey("sections.id"), nullable=False, index=True)
    attendance_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False)  # present | absent | late | half_day | on_leave
    remarks: Mapped[Optional[str]] = mapped_column(String(250), nullable=True)
    marked_by_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)


class AttendanceCorrectionLog(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "attendance_correction_logs"

    attendance_id: Mapped[str] = mapped_column(String(36), ForeignKey("student_attendance.id"), nullable=False, index=True)
    student_id: Mapped[str] = mapped_column(String(36), ForeignKey("students.id"), nullable=False)
    attendance_date: Mapped[date] = mapped_column(Date, nullable=False)
    old_status: Mapped[str] = mapped_column(String(20), nullable=False)
    new_status: Mapped[str] = mapped_column(String(20), nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    corrected_by_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False)


class StaffAttendance(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "staff_attendance"
    __table_args__ = (
        UniqueConstraint("school_id", "staff_id", "attendance_date", name="uq_staff_attendance_day"),
    )

    staff_id: Mapped[str] = mapped_column(String(36), ForeignKey("staff_profiles.id"), nullable=False, index=True)
    attendance_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False)  # present | absent | late | half_day | on_leave
    check_in_time: Mapped[Optional[str]] = mapped_column(String(10), nullable=True)
    check_out_time: Mapped[Optional[str]] = mapped_column(String(10), nullable=True)
    remarks: Mapped[Optional[str]] = mapped_column(String(250), nullable=True)
    marked_by_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)


class LeaveRequest(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "leave_requests"

    requester_user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    requester_type: Mapped[str] = mapped_column(String(20), nullable=False)  # student | teacher | staff
    student_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("students.id"), nullable=True, index=True)
    staff_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("staff_profiles.id"), nullable=True, index=True)
    leave_type: Mapped[str] = mapped_column(String(40), default="Sick Leave")
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True)  # pending | approved | rejected
    reviewed_by_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)
    review_remarks: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    reviewed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
