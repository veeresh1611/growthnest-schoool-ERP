from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.v1.exams import _render_report_card_pdf_response
from app.api.v1.fees import _build_receipt_payload
from app.core.database import get_db
from app.core.formatting import format_date_in
from app.core.permissions import AuthContext, require_permission
from app.models.academics import (
    AcademicCalendarEvent,
    AcademicYear,
    HomeworkAssignment,
    SchoolClass,
    Section,
    StudyMaterial,
    Subject,
)
from app.models.attendance import LeaveRequest, StudentAttendance
from app.models.core import School, SchoolSetting
from app.models.exams import Examination, ExamResult
from app.models.fees import FeePayment, StudentFeeAccount
from app.models.operations import Announcement, PeriodConfig, TimetableEntry
from app.models.students import Student, StudentEnrollment, StudentParentLink
from app.services.pdf_service import generate_fee_receipt_pdf

router = APIRouter(prefix="/portal", tags=["Parent & Student Portals"])


class ParentLeaveIn(BaseModel):
    student_id: str
    leave_type: str = "Sick Leave"
    start_date: date
    end_date: date
    reason: str


def _verify_parent_child(db: Session, school_id: str, parent_user_id: str, student_id: str) -> Student:
    link = (
        db.query(StudentParentLink)
        .filter(
            StudentParentLink.school_id == school_id,
            StudentParentLink.parent_user_id == parent_user_id,
            StudentParentLink.student_id == student_id,
        )
        .first()
    )
    if not link:
        raise HTTPException(status_code=403, detail="Access denied: this student is not linked to your verified parent account")
    student = db.query(Student).filter(Student.id == student_id, Student.school_id == school_id).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")
    return student


def _build_child_portal_bundle(db: Session, school_id: str, st: Student, include_fees: bool = True) -> dict:
    ay = db.query(AcademicYear).filter(AcademicYear.school_id == school_id, AcademicYear.is_current == True).first()  # noqa: E712
    enr = (
        db.query(StudentEnrollment)
        .filter(
            StudentEnrollment.school_id == school_id,
            StudentEnrollment.student_id == st.id,
            StudentEnrollment.academic_year_id == (ay.id if ay else ""),
        )
        .first()
    )
    cls_name = db.query(SchoolClass).filter(SchoolClass.id == enr.class_id).first().name if enr else "-"
    sec_name = db.query(Section).filter(Section.id == enr.section_id).first().name if enr else "-"

    att_rows = (
        db.query(StudentAttendance)
        .filter(StudentAttendance.school_id == school_id, StudentAttendance.student_id == st.id)
        .order_by(StudentAttendance.attendance_date.desc())
        .limit(45)
        .all()
    )
    present_cnt = sum(1 for a in att_rows if a.status in ("present", "late", "half_day"))
    att_pct = round(present_cnt / len(att_rows) * 100, 1) if att_rows else 0.0

    results = (
        db.query(ExamResult, Examination)
        .join(Examination, Examination.id == ExamResult.examination_id)
        .filter(
            ExamResult.school_id == school_id,
            ExamResult.student_id == st.id,
            Examination.status == "published",
        )
        .all()
    )

    sub_map = {s.id: s.name for s in db.query(Subject).filter(Subject.school_id == school_id).all()}
    homework = []
    materials = []
    timetable = []
    if enr:
        hw_rows = (
            db.query(HomeworkAssignment)
            .filter(HomeworkAssignment.school_id == school_id, HomeworkAssignment.class_id == enr.class_id)
            .order_by(HomeworkAssignment.due_date.desc())
            .limit(20)
            .all()
        )
        homework = [
            {
                "id": h.id,
                "subject": sub_map.get(h.subject_id, ""),
                "title": h.title,
                "description": h.description,
                "assigned_date": format_date_in(h.assigned_date),
                "due_date": format_date_in(h.due_date),
            }
            for h in hw_rows
        ]
        mat_rows = (
            db.query(StudyMaterial)
            .filter(StudyMaterial.school_id == school_id, StudyMaterial.class_id == enr.class_id)
            .order_by(StudyMaterial.created_at.desc())
            .limit(20)
            .all()
        )
        materials = [
            {"id": m.id, "subject": sub_map.get(m.subject_id, ""), "title": m.title, "type": m.material_type, "external_url": m.external_url}
            for m in mat_rows
        ]
        per_map = {p.id: p for p in db.query(PeriodConfig).filter(PeriodConfig.school_id == school_id).all()}
        tt_rows = (
            db.query(TimetableEntry)
            .filter(
                TimetableEntry.school_id == school_id,
                TimetableEntry.class_id == enr.class_id,
                TimetableEntry.section_id == enr.section_id,
            )
            .order_by(TimetableEntry.day_of_week.asc())
            .all()
        )
        timetable = [
            {
                "day_of_week": t.day_of_week,
                "period": per_map[t.period_id].name if t.period_id in per_map else "",
                "time": f"{per_map[t.period_id].start_time} - {per_map[t.period_id].end_time}" if t.period_id in per_map else "",
                "subject": sub_map.get(t.subject_id, ""),
            }
            for t in tt_rows
        ]

    fees_data = None
    if include_fees:
        accs = db.query(StudentFeeAccount).filter(StudentFeeAccount.school_id == school_id, StudentFeeAccount.student_id == st.id).all()
        pays = db.query(FeePayment).filter(FeePayment.school_id == school_id, FeePayment.student_id == st.id).order_by(FeePayment.payment_date.desc()).all()
        fees_data = {
            "accounts": [
                {
                    "id": a.id,
                    "total_fee": float(a.total_fee),
                    "concession_amount": float(a.concession_amount),
                    "paid_amount": float(a.paid_amount - a.refunded_amount),
                    "balance_amount": float(a.balance_amount),
                    "due_date": format_date_in(a.due_date),
                    "status": a.status,
                }
                for a in accs
            ],
            "payments": [
                {
                    "id": p.id,
                    "receipt_number": p.receipt_number,
                    "payment_date": format_date_in(p.payment_date),
                    "amount": float(p.amount),
                    "payment_mode": p.payment_mode,
                    "status": p.status,
                }
                for p in pays
            ],
        }

    announcements = (
        db.query(Announcement)
        .filter(Announcement.school_id == school_id, Announcement.is_active == True)  # noqa: E712
        .order_by(Announcement.created_at.desc())
        .limit(10)
        .all()
    )
    events = (
        db.query(AcademicCalendarEvent)
        .filter(AcademicCalendarEvent.school_id == school_id)
        .order_by(AcademicCalendarEvent.start_date.asc())
        .limit(15)
        .all()
    )
    school = db.query(School).filter(School.id == school_id).first()

    return {
        "student": {
            "id": st.id,
            "admission_number": st.admission_number,
            "full_name": st.full_name,
            "class_section": f"{cls_name} - {sec_name}",
            "roll_number": enr.roll_number if enr else "-",
            "dob": format_date_in(st.date_of_birth),
            "blood_group": st.blood_group,
        },
        "school_contact": {
            "name": school.name,
            "phone": school.phone,
            "email": school.email,
            "address": ", ".join([p for p in [school.address, school.city, school.state] if p]),
        },
        "attendance": {
            "percentage": att_pct,
            "present_days": present_cnt,
            "total_days": len(att_rows),
            "records": [{"date": format_date_in(a.attendance_date), "status": a.status, "remarks": a.remarks} for a in att_rows[:20]],
        },
        "exam_results": [
            {
                "examination_id": ex.id,
                "examination_name": ex.name,
                "total_obtained": float(r.total_obtained_marks),
                "total_max": float(r.total_max_marks),
                "percentage": float(r.percentage),
                "grade": r.grade,
                "result_status": r.result_status,
                "rank_in_class": r.rank_in_class,
            }
            for r, ex in results
        ],
        "fees": fees_data,
        "homework": homework,
        "study_materials": materials,
        "timetable": timetable,
        "announcements": [{"id": a.id, "title": a.title, "content": a.content, "priority": a.priority} for a in announcements],
        "calendar": [{"id": e.id, "title": e.title, "event_type": e.event_type, "start_date": format_date_in(e.start_date), "is_holiday": e.is_holiday} for e in events],
    }


# ==================== PARENT PORTAL ====================

@router.get("/parent/children")
def get_parent_children(
    ctx: AuthContext = Depends(require_permission("portal.parent")),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(StudentParentLink, Student)
        .join(Student, Student.id == StudentParentLink.student_id)
        .filter(
            StudentParentLink.school_id == ctx.school_id,
            StudentParentLink.parent_user_id == ctx.user_id,
            Student.deleted_at.is_(None),
        )
        .all()
    )
    return [
        {
            "student_id": st.id,
            "full_name": st.full_name,
            "admission_number": st.admission_number,
            "relationship": lnk.relationship_type,
        }
        for lnk, st in rows
    ]


@router.get("/parent/children/{student_id}/overview")
def get_parent_child_overview(
    student_id: str,
    ctx: AuthContext = Depends(require_permission("portal.parent")),
    db: Session = Depends(get_db),
):
    st = _verify_parent_child(db, ctx.school_id, ctx.user_id, student_id)
    return _build_child_portal_bundle(db, ctx.school_id, st, include_fees=True)


@router.get("/parent/children/{student_id}/receipts/{payment_id}/pdf")
def parent_download_receipt(
    student_id: str,
    payment_id: str,
    ctx: AuthContext = Depends(require_permission("portal.parent")),
    db: Session = Depends(get_db),
):
    _verify_parent_child(db, ctx.school_id, ctx.user_id, student_id)
    pay = db.query(FeePayment).filter(
        FeePayment.id == payment_id, FeePayment.school_id == ctx.school_id, FeePayment.student_id == student_id
    ).first()
    if not pay:
        raise HTTPException(status_code=404, detail="Receipt not found for this student")
    receipt_data, school, st_cfg = _build_receipt_payload(db, ctx.school_id, payment_id)
    pdf = generate_fee_receipt_pdf(receipt_data, school, st_cfg)
    return Response(content=pdf, media_type="application/pdf", headers={"Content-Disposition": f"inline; filename=Receipt_{pay.receipt_number.replace('/', '_')}.pdf"})


@router.get("/parent/children/{student_id}/report-card/{exam_id}/pdf")
def parent_download_report_card(
    student_id: str,
    exam_id: str,
    ctx: AuthContext = Depends(require_permission("portal.parent")),
    db: Session = Depends(get_db),
):
    _verify_parent_child(db, ctx.school_id, ctx.user_id, student_id)
    return _render_report_card_pdf_response(db, ctx.school_id, exam_id, student_id)


@router.post("/parent/leave-requests", status_code=201)
def parent_submit_leave(
    payload: ParentLeaveIn,
    ctx: AuthContext = Depends(require_permission("portal.parent")),
    db: Session = Depends(get_db),
):
    _verify_parent_child(db, ctx.school_id, ctx.user_id, payload.student_id)
    lr = LeaveRequest(
        school_id=ctx.school_id,
        requester_user_id=ctx.user_id,
        requester_type="student",
        student_id=payload.student_id,
        leave_type=payload.leave_type,
        start_date=payload.start_date,
        end_date=payload.end_date,
        reason=payload.reason,
    )
    db.add(lr)
    db.commit()
    return {"id": lr.id, "status": lr.status}


# ==================== STUDENT PORTAL ====================

@router.get("/student/me/overview")
def student_portal_overview(
    ctx: AuthContext = Depends(require_permission("portal.student")),
    db: Session = Depends(get_db),
):
    st = db.query(Student).filter(Student.school_id == ctx.school_id, Student.user_id == ctx.user_id).first()
    if not st:
        raise HTTPException(status_code=404, detail="No student profile linked to this account")
    st_cfg = db.query(SchoolSetting).filter(SchoolSetting.school_id == ctx.school_id).first()
    allow_fees = bool(st_cfg.student_portal_show_fees) if st_cfg else False
    return _build_child_portal_bundle(db, ctx.school_id, st, include_fees=allow_fees)


@router.get("/student/me/report-card/{exam_id}/pdf")
def student_download_report_card(
    exam_id: str,
    ctx: AuthContext = Depends(require_permission("portal.student")),
    db: Session = Depends(get_db),
):
    st = db.query(Student).filter(Student.school_id == ctx.school_id, Student.user_id == ctx.user_id).first()
    if not st:
        raise HTTPException(status_code=404, detail="Student profile not found")
    return _render_report_card_pdf_response(db, ctx.school_id, exam_id, st.id)
