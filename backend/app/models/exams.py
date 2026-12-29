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


class GradingScale(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "grading_scales"

    academic_year_id: Mapped[str] = mapped_column(String(36), ForeignKey("academic_years.id"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    board_name: Mapped[str] = mapped_column(String(60), default="CBSE")
    min_pass_percentage: Mapped[Decimal] = mapped_column(Numeric(5, 2), default=Decimal("33.00"))
    require_all_subjects_pass: Mapped[bool] = mapped_column(Boolean, default=True)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False)


class GradingScaleBand(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "grading_scale_bands"

    grading_scale_id: Mapped[str] = mapped_column(String(36), ForeignKey("grading_scales.id"), nullable=False, index=True)
    grade: Mapped[str] = mapped_column(String(12), nullable=False)
    min_percentage: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    max_percentage: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    grade_point: Mapped[Decimal] = mapped_column(Numeric(4, 2), default=Decimal("0.00"))
    remarks: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)


class ExamType(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "exam_types"
    __table_args__ = (UniqueConstraint("school_id", "code", name="uq_exam_type_code"),)

    name: Mapped[str] = mapped_column(String(100), nullable=False)  # Unit Test 1, Mid-Term, Half-Yearly, Annual
    code: Mapped[str] = mapped_column(String(30), nullable=False)
    weightage_percent: Mapped[Decimal] = mapped_column(Numeric(5, 2), default=Decimal("100.00"))


class Examination(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "examinations"

    academic_year_id: Mapped[str] = mapped_column(String(36), ForeignKey("academic_years.id"), nullable=False, index=True)
    exam_type_id: Mapped[str] = mapped_column(String(36), ForeignKey("exam_types.id"), nullable=False)
    grading_scale_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("grading_scales.id"), nullable=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="scheduled")  # draft | scheduled | marks_entry | verified | published


class ExamSchedule(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "exam_schedules"
    __table_args__ = (
        UniqueConstraint("school_id", "examination_id", "class_id", "subject_id", name="uq_exam_schedule_sub"),
    )

    examination_id: Mapped[str] = mapped_column(String(36), ForeignKey("examinations.id"), nullable=False, index=True)
    class_id: Mapped[str] = mapped_column(String(36), ForeignKey("classes.id"), nullable=False, index=True)
    subject_id: Mapped[str] = mapped_column(String(36), ForeignKey("subjects.id"), nullable=False)
    exam_date: Mapped[date] = mapped_column(Date, nullable=False)
    start_time: Mapped[str] = mapped_column(String(10), default="09:00")
    end_time: Mapped[str] = mapped_column(String(10), default="12:00")
    max_marks: Mapped[Decimal] = mapped_column(Numeric(6, 2), default=Decimal("100.00"))
    pass_marks: Mapped[Decimal] = mapped_column(Numeric(6, 2), default=Decimal("33.00"))
    classroom_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("classrooms.id"), nullable=True)


class ExamMark(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "exam_marks"
    __table_args__ = (
        UniqueConstraint("school_id", "exam_schedule_id", "student_id", name="uq_exam_mark_student"),
    )

    examination_id: Mapped[str] = mapped_column(String(36), ForeignKey("examinations.id"), nullable=False, index=True)
    exam_schedule_id: Mapped[str] = mapped_column(String(36), ForeignKey("exam_schedules.id"), nullable=False, index=True)
    student_id: Mapped[str] = mapped_column(String(36), ForeignKey("students.id"), nullable=False, index=True)
    marks_obtained: Mapped[Decimal] = mapped_column(Numeric(6, 2), default=Decimal("0.00"))
    is_absent: Mapped[bool] = mapped_column(Boolean, default=False)
    remarks: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="submitted")  # draft | submitted | verified
    entered_by_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)
    verified_by_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)


class ExamResult(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "exam_results"
    __table_args__ = (
        UniqueConstraint("school_id", "examination_id", "student_id", name="uq_exam_result_student"),
    )

    examination_id: Mapped[str] = mapped_column(String(36), ForeignKey("examinations.id"), nullable=False, index=True)
    student_id: Mapped[str] = mapped_column(String(36), ForeignKey("students.id"), nullable=False, index=True)
    class_id: Mapped[str] = mapped_column(String(36), ForeignKey("classes.id"), nullable=False)
    section_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("sections.id"), nullable=True)
    total_max_marks: Mapped[Decimal] = mapped_column(Numeric(8, 2), default=Decimal("0.00"))
    total_obtained_marks: Mapped[Decimal] = mapped_column(Numeric(8, 2), default=Decimal("0.00"))
    percentage: Mapped[Decimal] = mapped_column(Numeric(5, 2), default=Decimal("0.00"))
    grade: Mapped[str] = mapped_column(String(12), default="-")
    grade_point: Mapped[Decimal] = mapped_column(Numeric(4, 2), default=Decimal("0.00"))
    result_status: Mapped[str] = mapped_column(String(20), nullable=False)  # PASS | FAIL | COMPARTMENT
    rank_in_class: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    remarks: Mapped[Optional[str]] = mapped_column(String(250), nullable=True)
    processed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
