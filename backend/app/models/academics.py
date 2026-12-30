from datetime import date
from decimal import Decimal
from typing import Optional

from sqlalchemy import (
    Boolean,
    Date,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, SoftDeleteMixin, TenantScopedMixin, TimestampMixin


class AcademicYear(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "academic_years"
    __table_args__ = (UniqueConstraint("school_id", "name", name="uq_academic_year_name"),)

    name: Mapped[str] = mapped_column(String(40), nullable=False)  # e.g., 2026-27
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    is_current: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    status: Mapped[str] = mapped_column(String(20), default="active")  # active | closed | upcoming


class SchoolBoardConfig(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "school_board_configs"
    __table_args__ = (
        UniqueConstraint("school_id", "academic_year_id", "board_name", name="uq_board_config_year"),
    )

    academic_year_id: Mapped[str] = mapped_column(String(36), ForeignKey("academic_years.id"), nullable=False, index=True)
    board_name: Mapped[str] = mapped_column(String(60), nullable=False)  # CBSE | ICSE | State Board | IB | Other
    affiliation_code: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    grading_mode: Mapped[str] = mapped_column(String(40), default="percentage_and_grade")
    pass_percentage: Mapped[Decimal] = mapped_column(Numeric(5, 2), default=Decimal("33.00"))
    term_structure: Mapped[str] = mapped_column(String(60), default="Two Terms (Half-Yearly & Annual)")
    config_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class SchoolClass(TimestampMixin, TenantScopedMixin, SoftDeleteMixin, Base):
    __tablename__ = "classes"
    __table_args__ = (UniqueConstraint("school_id", "name", name="uq_class_name"),)

    name: Mapped[str] = mapped_column(String(60), nullable=False)  # Class 1, Nursery, Class 10
    code: Mapped[str] = mapped_column(String(20), nullable=False)
    display_order: Mapped[int] = mapped_column(Integer, default=1)
    level: Mapped[str] = mapped_column(String(40), default="Primary")  # Pre-Primary | Primary | Middle | Secondary | Senior Secondary


class Section(TimestampMixin, TenantScopedMixin, SoftDeleteMixin, Base):
    __tablename__ = "sections"
    __table_args__ = (UniqueConstraint("school_id", "class_id", "name", name="uq_section_class_name"),)

    class_id: Mapped[str] = mapped_column(String(36), ForeignKey("classes.id"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(20), nullable=False)  # A, B, C
    capacity: Mapped[int] = mapped_column(Integer, default=40)
    room_number: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)


class Subject(TimestampMixin, TenantScopedMixin, SoftDeleteMixin, Base):
    __tablename__ = "subjects"
    __table_args__ = (UniqueConstraint("school_id", "code", name="uq_subject_code"),)

    name: Mapped[str] = mapped_column(String(120), nullable=False)
    code: Mapped[str] = mapped_column(String(30), nullable=False)
    subject_type: Mapped[str] = mapped_column(String(30), default="Core")  # Core | Elective | Language | Co-Scholastic
    default_max_marks: Mapped[Decimal] = mapped_column(Numeric(6, 2), default=Decimal("100.00"))
    default_pass_marks: Mapped[Decimal] = mapped_column(Numeric(6, 2), default=Decimal("33.00"))


class Classroom(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "classrooms"
    __table_args__ = (UniqueConstraint("school_id", "name", name="uq_classroom_name"),)

    name: Mapped[str] = mapped_column(String(80), nullable=False)
    building: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    floor: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    capacity: Mapped[int] = mapped_column(Integer, default=40)
    room_type: Mapped[str] = mapped_column(String(40), default="Classroom")  # Classroom | Lab | Auditorium | Library


class ClassSubjectAllocation(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "class_subject_allocations"
    __table_args__ = (
        UniqueConstraint("school_id", "academic_year_id", "class_id", "section_id", "subject_id", name="uq_class_sub_alloc"),
    )

    academic_year_id: Mapped[str] = mapped_column(String(36), ForeignKey("academic_years.id"), nullable=False, index=True)
    class_id: Mapped[str] = mapped_column(String(36), ForeignKey("classes.id"), nullable=False, index=True)
    section_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("sections.id"), nullable=True)
    subject_id: Mapped[str] = mapped_column(String(36), ForeignKey("subjects.id"), nullable=False)
    teacher_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("staff_profiles.id"), nullable=True)
    periods_per_week: Mapped[int] = mapped_column(Integer, default=5)


class ClassTeacher(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "class_teachers"
    __table_args__ = (
        UniqueConstraint("school_id", "academic_year_id", "class_id", "section_id", name="uq_class_teacher_sec"),
    )

    academic_year_id: Mapped[str] = mapped_column(String(36), ForeignKey("academic_years.id"), nullable=False, index=True)
    class_id: Mapped[str] = mapped_column(String(36), ForeignKey("classes.id"), nullable=False)
    section_id: Mapped[str] = mapped_column(String(36), ForeignKey("sections.id"), nullable=False)
    teacher_id: Mapped[str] = mapped_column(String(36), ForeignKey("staff_profiles.id"), nullable=False)


class CurriculumItem(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "curricula"

    academic_year_id: Mapped[str] = mapped_column(String(36), ForeignKey("academic_years.id"), nullable=False, index=True)
    class_id: Mapped[str] = mapped_column(String(36), ForeignKey("classes.id"), nullable=False)
    subject_id: Mapped[str] = mapped_column(String(36), ForeignKey("subjects.id"), nullable=False)
    board_name: Mapped[str] = mapped_column(String(60), default="CBSE")
    term: Mapped[str] = mapped_column(String(40), default="Term 1")
    unit_title: Mapped[str] = mapped_column(String(200), nullable=False)
    learning_objectives: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class SyllabusTopic(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "syllabi"

    academic_year_id: Mapped[str] = mapped_column(String(36), ForeignKey("academic_years.id"), nullable=False, index=True)
    class_id: Mapped[str] = mapped_column(String(36), ForeignKey("classes.id"), nullable=False)
    subject_id: Mapped[str] = mapped_column(String(36), ForeignKey("subjects.id"), nullable=False)
    chapter_name: Mapped[str] = mapped_column(String(200), nullable=False)
    topic_name: Mapped[str] = mapped_column(String(250), nullable=False)
    target_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    completion_percent: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(30), default="pending")  # pending | in_progress | completed


class HomeworkAssignment(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "homework_assignments"

    academic_year_id: Mapped[str] = mapped_column(String(36), ForeignKey("academic_years.id"), nullable=False, index=True)
    class_id: Mapped[str] = mapped_column(String(36), ForeignKey("classes.id"), nullable=False, index=True)
    section_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("sections.id"), nullable=True)
    subject_id: Mapped[str] = mapped_column(String(36), ForeignKey("subjects.id"), nullable=False)
    teacher_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("staff_profiles.id"), nullable=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    assigned_date: Mapped[date] = mapped_column(Date, nullable=False)
    due_date: Mapped[date] = mapped_column(Date, nullable=False)
    attachment_key: Mapped[Optional[str]] = mapped_column(String(300), nullable=True)


class StudyMaterial(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "study_materials"

    academic_year_id: Mapped[str] = mapped_column(String(36), ForeignKey("academic_years.id"), nullable=False, index=True)
    class_id: Mapped[str] = mapped_column(String(36), ForeignKey("classes.id"), nullable=False, index=True)
    subject_id: Mapped[str] = mapped_column(String(36), ForeignKey("subjects.id"), nullable=False)
    uploaded_by_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    material_type: Mapped[str] = mapped_column(String(40), default="Notes")  # Notes | Worksheet | Presentation | Video Link
    file_key: Mapped[Optional[str]] = mapped_column(String(300), nullable=True)
    external_url: Mapped[Optional[str]] = mapped_column(String(400), nullable=True)


class AcademicCalendarEvent(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "academic_calendar_events"

    academic_year_id: Mapped[str] = mapped_column(String(36), ForeignKey("academic_years.id"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    event_type: Mapped[str] = mapped_column(String(40), default="event")  # holiday | exam | event | ptm | sports
    start_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    is_holiday: Mapped[bool] = mapped_column(Boolean, default=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class LessonPlan(TimestampMixin, TenantScopedMixin, Base):
    """Teacher lesson plans linked to assigned class, subject, and optional syllabus topic."""
    __tablename__ = "lesson_plans"

    academic_year_id: Mapped[str] = mapped_column(String(36), ForeignKey("academic_years.id"), nullable=False, index=True)
    class_id: Mapped[str] = mapped_column(String(36), ForeignKey("classes.id"), nullable=False, index=True)
    section_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("sections.id"), nullable=True)
    subject_id: Mapped[str] = mapped_column(String(36), ForeignKey("subjects.id"), nullable=False, index=True)
    teacher_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("staff_profiles.id"), nullable=True, index=True)
    syllabus_topic_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("syllabi.id"), nullable=True)
    lesson_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    objectives: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    teaching_method: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="planned")  # planned | in_progress | completed
    remarks: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

