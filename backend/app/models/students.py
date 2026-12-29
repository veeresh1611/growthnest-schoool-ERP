from datetime import date
from typing import Optional

from sqlalchemy import (
    Boolean,
    Date,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, SoftDeleteMixin, TenantScopedMixin, TimestampMixin


class AdmissionEnquiry(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "admission_enquiries"

    enquiry_no: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    student_name: Mapped[str] = mapped_column(String(180), nullable=False)
    parent_name: Mapped[str] = mapped_column(String(180), nullable=False)
    phone: Mapped[str] = mapped_column(String(25), nullable=False)
    email: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    target_class_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("classes.id"), nullable=True)
    source: Mapped[str] = mapped_column(String(50), default="Walk-in")
    status: Mapped[str] = mapped_column(String(30), default="new", index=True)  # new | contacted | visited | admitted | closed
    enquiry_date: Mapped[date] = mapped_column(Date, nullable=False)
    follow_up_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class Student(TimestampMixin, TenantScopedMixin, SoftDeleteMixin, Base):
    __tablename__ = "students"
    __table_args__ = (
        UniqueConstraint("school_id", "admission_number", name="uq_student_admission_no"),
    )

    admission_number: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    first_name: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    last_name: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    photo_key: Mapped[Optional[str]] = mapped_column(String(300), nullable=True)
    date_of_birth: Mapped[date] = mapped_column(Date, nullable=False)
    gender: Mapped[str] = mapped_column(String(20), nullable=False)
    blood_group: Mapped[Optional[str]] = mapped_column(String(10), nullable=True)
    category: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    address: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    city: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    state: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    pincode: Mapped[Optional[str]] = mapped_column(String(12), nullable=True)

    father_name: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    father_phone: Mapped[Optional[str]] = mapped_column(String(25), nullable=True)
    mother_name: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    mother_phone: Mapped[Optional[str]] = mapped_column(String(25), nullable=True)
    guardian_name: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    guardian_phone: Mapped[Optional[str]] = mapped_column(String(25), nullable=True)
    parent_email: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    emergency_contact_name: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    emergency_contact_phone: Mapped[Optional[str]] = mapped_column(String(25), nullable=True)

    admission_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    previous_school_name: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    previous_class: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="active", index=True)  # active | alumni | withdrawn | transferred
    user_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id"), nullable=True, index=True)

    @property
    def full_name(self) -> str:
        return f"{self.first_name} {self.last_name or ''}".strip()


class StudentEnrollment(TimestampMixin, TenantScopedMixin, Base):
    """Preserves full year-by-year academic enrollment history across promotions."""
    __tablename__ = "student_enrollments"
    __table_args__ = (
        UniqueConstraint("school_id", "student_id", "academic_year_id", name="uq_student_year_enrollment"),
    )

    student_id: Mapped[str] = mapped_column(String(36), ForeignKey("students.id"), nullable=False, index=True)
    academic_year_id: Mapped[str] = mapped_column(String(36), ForeignKey("academic_years.id"), nullable=False, index=True)
    class_id: Mapped[str] = mapped_column(String(36), ForeignKey("classes.id"), nullable=False, index=True)
    section_id: Mapped[str] = mapped_column(String(36), ForeignKey("sections.id"), nullable=False, index=True)
    roll_number: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="active")  # active | promoted | detained | completed | withdrawn
    promoted_from_enrollment_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    remarks: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class StudentParentLink(TimestampMixin, TenantScopedMixin, Base):
    """Links one verified parent account to one or multiple children in the same school."""
    __tablename__ = "student_parents"
    __table_args__ = (
        UniqueConstraint("school_id", "parent_user_id", "student_id", name="uq_parent_student_link"),
    )

    parent_user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    student_id: Mapped[str] = mapped_column(String(36), ForeignKey("students.id"), nullable=False, index=True)
    relationship_type: Mapped[str] = mapped_column(String(30), default="Parent")
    is_primary: Mapped[bool] = mapped_column(Boolean, default=True)


class StudentMedicalRecord(TimestampMixin, TenantScopedMixin, Base):
    """Restricted access medical & special support details."""
    __tablename__ = "student_medical_records"
    __table_args__ = (
        UniqueConstraint("school_id", "student_id", name="uq_student_medical"),
    )

    student_id: Mapped[str] = mapped_column(String(36), ForeignKey("students.id"), nullable=False, index=True)
    allergies: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    chronic_conditions: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    medications: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    special_support_needs: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    doctor_name: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    doctor_phone: Mapped[Optional[str]] = mapped_column(String(25), nullable=True)
    confidential_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class StudentDocument(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "student_documents"

    student_id: Mapped[str] = mapped_column(String(36), ForeignKey("students.id"), nullable=False, index=True)
    document_type: Mapped[str] = mapped_column(String(60), nullable=False)  # Birth Certificate | TC | Aadhaar | Photo | Report Card
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    file_key: Mapped[str] = mapped_column(String(300), nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(Integer, default=0)
    uploaded_by_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)
    verified: Mapped[bool] = mapped_column(Boolean, default=False)


class TransferCertificate(TimestampMixin, TenantScopedMixin, Base):
    __tablename__ = "transfer_certificates"
    __table_args__ = (
        UniqueConstraint("school_id", "tc_number", name="uq_school_tc_number"),
    )

    student_id: Mapped[str] = mapped_column(String(36), ForeignKey("students.id"), nullable=False, index=True)
    tc_number: Mapped[str] = mapped_column(String(50), nullable=False)
    issue_date: Mapped[date] = mapped_column(Date, nullable=False)
    last_attended_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    leaving_reason: Mapped[str] = mapped_column(String(250), nullable=False)
    conduct: Mapped[str] = mapped_column(String(100), default="Good")
    dues_cleared: Mapped[bool] = mapped_column(Boolean, default=True)
    remarks: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    issued_by_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)
