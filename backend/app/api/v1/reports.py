from datetime import date
from typing import Any, List, Optional, Tuple

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.formatting import format_date_in
from app.core.permissions import (
    FEE_AUTHORIZED_ROLES,
    FEE_SUMMARY_ROLES,
    ROLE_ACCOUNTANT,
    ROLE_TEACHER,
    AuthContext,
    require_permission,
)
from app.models.academics import AcademicYear, SchoolClass, Section
from app.models.attendance import StudentAttendance
from app.models.core import AuditLog, School
from app.models.exams import Examination, ExamResult
from app.models.fees import FeePayment, StudentFeeAccount
from app.models.operations import StaffProfile
from app.models.students import Student, StudentEnrollment
from app.services.excel_service import generate_excel_bytes
from app.services.pdf_service import generate_table_report_pdf

router = APIRouter(prefix="/reports", tags=["Centralized Reports & Analytics"])

REPORT_CATALOG = [
    {"id": "student_strength", "title": "Student Strength Report", "category": "Students"},
    {"id": "admissions", "title": "Admission Report", "category": "Students"},
    {"id": "class_wise_students", "title": "Class-wise Student Report", "category": "Students"},
    {"id": "attendance", "title": "Attendance Report", "category": "Attendance"},
    {"id": "fee_collection", "title": "Fee Collection Report", "category": "Finance"},
    {"id": "outstanding_fees", "title": "Outstanding Fee Report", "category": "Finance"},
    {"id": "defaulters", "title": "Fee Defaulter Report", "category": "Finance"},
    {"id": "examinations", "title": "Examination Result Report", "category": "Examinations"},
    {"id": "student_performance", "title": "Student Performance Report", "category": "Examinations"},
    {"id": "teachers", "title": "Teacher & Faculty Report", "category": "HR"},
    {"id": "parent_contacts", "title": "Parent Contact Directory", "category": "Students"},
    {"id": "financial_summary", "title": "Financial Summary Report", "category": "Finance"},
    {"id": "daily_activity", "title": "Daily Activity & Audit Report", "category": "Operations"},
]


def _build_report_dataset(
    db: Session,
    school_id: str,
    report_type: str,
    academic_year_id: Optional[str],
    class_id: Optional[str],
    section_id: Optional[str],
    date_from: Optional[date],
    date_to: Optional[date],
    search: Optional[str],
) -> Tuple[str, List[str], List[List[Any]]]:
    ay_id = academic_year_id
    if not ay_id:
        ay = db.query(AcademicYear).filter(AcademicYear.school_id == school_id, AcademicYear.is_current == True).first()  # noqa: E712
        ay_id = ay.id if ay else None

    cls_map = {c.id: c.name for c in db.query(SchoolClass).filter(SchoolClass.school_id == school_id).all()}
    sec_map = {s.id: s.name for s in db.query(Section).filter(Section.school_id == school_id).all()}
    enrs = db.query(StudentEnrollment).filter(StudentEnrollment.school_id == school_id)
    if ay_id:
        enrs = enrs.filter(StudentEnrollment.academic_year_id == ay_id)
    enr_map = {e.student_id: e for e in enrs.all()}

    if report_type == "student_strength":
        counts = {}
        for e in enr_map.values():
            if class_id and e.class_id != class_id:
                continue
            key = (cls_map.get(e.class_id, "-"), sec_map.get(e.section_id, "-"))
            counts[key] = counts.get(key, 0) + 1
        rows = [[k[0], k[1], v] for k, v in sorted(counts.items())]
        return "Student Strength Report", ["Class", "Section", "Total Enrolled Students"], rows

    if report_type in ("admissions", "class_wise_students", "parent_contacts"):
        q = db.query(Student).filter(Student.school_id == school_id, Student.deleted_at.is_(None))
        if date_from:
            q = q.filter(Student.admission_date >= date_from)
        if date_to:
            q = q.filter(Student.admission_date <= date_to)
        if search:
            like = f"%{search.strip()}%"
            q = q.filter((Student.first_name.ilike(like)) | (Student.admission_number.ilike(like)))
        rows = []
        for s in q.order_by(Student.admission_date.desc()).all():
            e = enr_map.get(s.id)
            if class_id and (not e or e.class_id != class_id):
                continue
            if section_id and (not e or e.section_id != section_id):
                continue
            c_sec = f"{cls_map.get(e.class_id, '-')} - {sec_map.get(e.section_id, '-')}" if e else "-"
            if report_type == "parent_contacts":
                rows.append([s.admission_number, s.full_name, c_sec, s.father_name or "-", s.father_phone or "-", s.mother_name or "-", s.parent_email or "-"])
            else:
                rows.append([s.admission_number, s.full_name, c_sec, s.gender, format_date_in(s.admission_date), s.father_name or "-", s.status.upper()])
        if report_type == "parent_contacts":
            return "Parent Contact Report", ["Admission No", "Student", "Class-Sec", "Father Name", "Father Phone", "Mother Name", "Parent Email"], rows
        title = "Admission Report" if report_type == "admissions" else "Class-wise Student Report"
        return title, ["Admission No", "Student Name", "Class-Sec", "Gender", "Admission Date", "Father Name", "Status"], rows

    if report_type == "attendance":
        q = db.query(StudentAttendance, Student).join(Student, Student.id == StudentAttendance.student_id).filter(StudentAttendance.school_id == school_id)
        if class_id:
            q = q.filter(StudentAttendance.class_id == class_id)
        if section_id:
            q = q.filter(StudentAttendance.section_id == section_id)
        if date_from:
            q = q.filter(StudentAttendance.attendance_date >= date_from)
        if date_to:
            q = q.filter(StudentAttendance.attendance_date <= date_to)
        rows = [
            [format_date_in(a.attendance_date), s.admission_number, s.full_name, f"{cls_map.get(a.class_id, '-')}-{sec_map.get(a.section_id, '-')}", a.status.upper(), a.remarks or "-"]
            for a, s in q.order_by(StudentAttendance.attendance_date.desc()).limit(500).all()
        ]
        return "Attendance Report", ["Date", "Admission No", "Student Name", "Class", "Status", "Remarks"], rows

    if report_type in ("fee_collection", "financial_summary"):
        q = db.query(FeePayment, Student).join(Student, Student.id == FeePayment.student_id).filter(FeePayment.school_id == school_id)
        if date_from:
            q = q.filter(FeePayment.payment_date >= date_from)
        if date_to:
            q = q.filter(FeePayment.payment_date <= date_to)
        if search:
            like = f"%{search.strip()}%"
            q = q.filter((FeePayment.receipt_number.ilike(like)) | (Student.first_name.ilike(like)))
        rows = [
            [p.receipt_number, format_date_in(p.payment_date), s.admission_number, s.full_name, float(p.amount), p.payment_mode.upper(), p.transaction_ref or "-", p.status.upper()]
            for p, s in q.order_by(FeePayment.payment_date.desc()).limit(500).all()
        ]
        title = "Fee Collection Report" if report_type == "fee_collection" else "Financial Summary Report"
        return title, ["Receipt No", "Date", "Admission No", "Student Name", "Amount (INR)", "Mode", "Reference", "Status"], rows

    if report_type in ("outstanding_fees", "defaulters"):
        q = db.query(StudentFeeAccount, Student).join(Student, Student.id == StudentFeeAccount.student_id).filter(StudentFeeAccount.school_id == school_id, StudentFeeAccount.balance_amount > 0)
        rows = []
        today = date.today()
        for acc, s in q.order_by(StudentFeeAccount.balance_amount.desc()).all():
            e = enr_map.get(s.id)
            if class_id and (not e or e.class_id != class_id):
                continue
            overdue = (today - acc.due_date).days if (acc.due_date and acc.due_date < today) else 0
            rows.append([s.admission_number, s.full_name, cls_map.get(e.class_id, "-") if e else "-", s.father_phone or "-", float(acc.total_fee), float(acc.paid_amount - acc.refunded_amount), float(acc.balance_amount), format_date_in(acc.due_date), overdue])
        title = "Fee Defaulter Report" if report_type == "defaulters" else "Outstanding Fee Report"
        return title, ["Admission No", "Student", "Class", "Parent Phone", "Total Fee (INR)", "Paid (INR)", "Outstanding (INR)", "Due Date", "Days Overdue"], rows

    if report_type in ("examinations", "student_performance"):
        q = (
            db.query(ExamResult, Student, Examination)
            .join(Student, Student.id == ExamResult.student_id)
            .join(Examination, Examination.id == ExamResult.examination_id)
            .filter(ExamResult.school_id == school_id)
        )
        if class_id:
            q = q.filter(ExamResult.class_id == class_id)
        rows = [
            [ex.name, s.admission_number, s.full_name, cls_map.get(r.class_id, "-"), float(r.total_obtained_marks), float(r.total_max_marks), f"{float(r.percentage):.2f}%", r.grade, r.result_status, r.rank_in_class or "-"]
            for r, s, ex in q.order_by(ExamResult.percentage.desc()).limit(500).all()
        ]
        title = "Examination Report" if report_type == "examinations" else "Student Performance Report"
        return title, ["Examination", "Admission No", "Student", "Class", "Obtained", "Max", "Percentage", "Grade", "Result", "Rank"], rows

    if report_type == "teachers":
        staff = db.query(StaffProfile).filter(StaffProfile.school_id == school_id, StaffProfile.is_teaching == True, StaffProfile.deleted_at.is_(None)).all()  # noqa: E712
        rows = [[t.employee_code, t.full_name, t.email, t.phone, t.qualification or "-", t.specialization or "-", t.experience_years, format_date_in(t.joining_date)] for t in staff]
        return "Teacher Report", ["Emp Code", "Name", "Email", "Phone", "Qualification", "Specialization", "Exp (Yrs)", "Joining Date"], rows

    if report_type == "daily_activity":
        logs = db.query(AuditLog).filter(AuditLog.school_id == school_id).order_by(AuditLog.created_at.desc()).limit(200).all()
        rows = [[l.created_at.strftime("%d-%m-%Y %H:%M"), l.action, l.entity_type, l.details or "-", l.ip_address or "-"] for l in logs]
        return "Daily Activity Report", ["Timestamp", "Action", "Module", "Details", "IP Address"], rows

    raise HTTPException(status_code=404, detail=f"Unknown report type '{report_type}'")


FEE_DETAILED_REPORT_TYPES = {"fee_collection", "outstanding_fees", "defaulters"}
FEE_SUMMARY_REPORT_TYPES = {"financial_summary"}
EXAM_REPORT_TYPES = {"examinations", "student_performance"}


def _is_report_allowed(role: str, report_id: str) -> bool:
    if report_id in FEE_DETAILED_REPORT_TYPES:
        return role in FEE_AUTHORIZED_ROLES
    if report_id in FEE_SUMMARY_REPORT_TYPES:
        return role in FEE_SUMMARY_ROLES
    if report_id in EXAM_REPORT_TYPES and role == ROLE_ACCOUNTANT:
        return False
    if report_id in ("daily_activity", "teachers") and role == ROLE_TEACHER:
        return False
    return True


@router.get("/catalog")
def list_report_catalog(ctx: AuthContext = Depends(require_permission("reports.read"))):
    return [r for r in REPORT_CATALOG if _is_report_allowed(ctx.role, r["id"])]


@router.get("/{report_type}")
def generate_report(
    report_type: str,
    export_format: str = Query("json", alias="format"),
    academic_year_id: Optional[str] = None,
    class_id: Optional[str] = None,
    section_id: Optional[str] = None,
    date_from: Optional[date] = None,
    date_to: Optional[date] = None,
    search: Optional[str] = None,
    ctx: AuthContext = Depends(require_permission("reports.read")),
    db: Session = Depends(get_db),
):
    if not _is_report_allowed(ctx.role, report_type):
        raise HTTPException(
            status_code=403,
            detail=f"Role '{ctx.role}' is not authorized to access report '{report_type}'.",
        )
    title, headers, rows = _build_report_dataset(
        db, ctx.school_id, report_type, academic_year_id, class_id, section_id, date_from, date_to, search
    )
    if export_format == "excel":
        xls = generate_excel_bytes(title, headers, rows)
        return Response(
            content=xls,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f"attachment; filename={report_type}.xlsx"},
        )
    if export_format == "pdf":
        school = db.query(School).filter(School.id == ctx.school_id).first()
        pdf = generate_table_report_pdf(school, title, headers, rows)
        return Response(
            content=pdf,
            media_type="application/pdf",
            headers={"Content-Disposition": f"inline; filename={report_type}.pdf"},
        )
    return {"report_type": report_type, "title": title, "headers": headers, "rows": rows, "total_rows": len(rows)}
