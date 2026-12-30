from datetime import date, timedelta
from decimal import Decimal
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.v1.exams import exam_performance_analytics
from app.api.v1.fees import get_fee_analytics
from app.core.config import settings
from app.core.database import get_db
from app.core.formatting import format_date_in
from app.core.permissions import FEE_AUTHORIZED_ROLES, AuthContext, require_school_context
from app.models.academics import AcademicCalendarEvent, AcademicYear, SchoolClass, Section
from app.models.attendance import LeaveRequest, StudentAttendance
from app.models.core import AuditLog, School, SchoolSetting
from app.models.exams import Examination
from app.models.fees import FeePayment, StudentFeeAccount
from app.models.operations import Announcement, Book, StaffProfile
from app.models.students import Student, StudentEnrollment

router = APIRouter(prefix="/dashboard", tags=["Main School Dashboard & Global Search"])


@router.get("/overview")
def get_dashboard_overview(
    academic_year_id: Optional[str] = None,
    period_mode: str = Query("academic_year"),
    ctx: AuthContext = Depends(require_school_context),
    db: Session = Depends(get_db),
):
    ay = None
    if academic_year_id:
        ay = db.query(AcademicYear).filter(AcademicYear.id == academic_year_id, AcademicYear.school_id == ctx.school_id).first()
    if not ay:
        ay = db.query(AcademicYear).filter(AcademicYear.school_id == ctx.school_id, AcademicYear.is_current == True).first()  # noqa: E712

    school = db.query(School).filter(School.id == ctx.school_id).first()
    st_cfg = db.query(SchoolSetting).filter(SchoolSetting.school_id == ctx.school_id).first()
    min_att_pct = float(st_cfg.min_attendance_percent) if st_cfg else 75.0
    today = date.today()

    # ---- 8 Core KPI Stat Cards (100% live database calculations) ----
    total_students = (
        db.query(func.count(Student.id))
        .filter(Student.school_id == ctx.school_id, Student.deleted_at.is_(None), Student.status == "active")
        .scalar()
        or 0
    )
    total_teachers = (
        db.query(func.count(StaffProfile.id))
        .filter(StaffProfile.school_id == ctx.school_id, StaffProfile.deleted_at.is_(None), StaffProfile.is_teaching == True)  # noqa: E712
        .scalar()
        or 0
    )
    total_classes = (
        db.query(func.count(SchoolClass.id))
        .filter(SchoolClass.school_id == ctx.school_id, SchoolClass.deleted_at.is_(None))
        .scalar()
        or 0
    )

    # Today's attendance (or most recent marked date if today has none yet, flagged transparently)
    today_att_rows = (
        db.query(StudentAttendance)
        .filter(StudentAttendance.school_id == ctx.school_id, StudentAttendance.attendance_date == today)
        .all()
    )
    att_date_used = today
    if not today_att_rows:
        latest_date = (
            db.query(func.max(StudentAttendance.attendance_date))
            .filter(StudentAttendance.school_id == ctx.school_id)
            .scalar()
        )
        if latest_date:
            att_date_used = latest_date
            today_att_rows = (
                db.query(StudentAttendance)
                .filter(StudentAttendance.school_id == ctx.school_id, StudentAttendance.attendance_date == latest_date)
                .all()
            )

    present_today = sum(1 for a in today_att_rows if a.status in ("present", "late", "half_day"))
    absent_today = sum(1 for a in today_att_rows if a.status == "absent")
    late_today = sum(1 for a in today_att_rows if a.status == "late")
    on_leave_today = sum(1 for a in today_att_rows if a.status == "on_leave")

    # Fee Analytics — STRICTLY restricted to Platform Super Admin, School Admin, and Accountant
    can_view_fees = ctx.role in FEE_AUTHORIZED_ROLES
    if can_view_fees:
        fee_analytics = get_fee_analytics(academic_year_id=ay.id if ay else None, period_mode=period_mode, ctx=ctx, db=db)
        fee_summary = fee_analytics["summary"]
    else:
        fee_analytics = {
            "collection_vs_outstanding": [],
            "monthly_collection": [],
            "class_wise_collection": [],
            "payment_mode_distribution": [],
        }
        fee_summary = {
            "total_expected": 0.0,
            "total_collected": 0.0,
            "total_outstanding": 0.0,
            "collection_percentage": 0.0,
            "today_collection": 0.0,
            "this_month_collection": 0.0,
        }

    # Chart 3: Attendance Analytics (last 30 days)
    cutoff_30 = today - timedelta(days=30)
    recent_att = (
        db.query(StudentAttendance)
        .filter(StudentAttendance.school_id == ctx.school_id, StudentAttendance.attendance_date >= cutoff_30)
        .all()
    )
    att_counts = {"Present": 0, "Absent": 0, "Late": 0, "On Leave": 0}
    stu_att_totals = {}
    for a in recent_att:
        if a.status in ("present", "half_day"):
            att_counts["Present"] += 1
        elif a.status == "absent":
            att_counts["Absent"] += 1
        elif a.status == "late":
            att_counts["Late"] += 1
        elif a.status == "on_leave":
            att_counts["On Leave"] += 1

        sb = stu_att_totals.setdefault(a.student_id, {"present": 0, "total": 0})
        sb["total"] += 1
        if a.status in ("present", "late", "half_day"):
            sb["present"] += 1

    attendance_chart = [{"name": k, "value": v} for k, v in att_counts.items() if v > 0]

    # Chart 4: Student Strength per Class
    classes = db.query(SchoolClass).filter(SchoolClass.school_id == ctx.school_id, SchoolClass.deleted_at.is_(None)).order_by(SchoolClass.display_order.asc()).all()
    enr_q = db.query(StudentEnrollment).filter(StudentEnrollment.school_id == ctx.school_id)
    if ay:
        enr_q = enr_q.filter(StudentEnrollment.academic_year_id == ay.id)
    enr_rows = enr_q.all()
    cls_counts = {c.id: 0 for c in classes}
    enr_by_stu = {}
    for e in enr_rows:
        enr_by_stu[e.student_id] = e
        if e.class_id in cls_counts:
            cls_counts[e.class_id] += 1
    student_strength_chart = [
        {"class_name": c.name, "students": cls_counts[c.id]}
        for c in classes
        if cls_counts[c.id] > 0
    ]

    # Chart 5: Examination Performance (Class x Subject)
    exam_analytics = exam_performance_analytics(examination_id=None, ctx=ctx, db=db)

    # Chart 6: Admission Trends (Monthly)
    month_names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    all_students = db.query(Student).filter(Student.school_id == ctx.school_id, Student.deleted_at.is_(None)).all()
    adm_by_month = {m: 0 for m in range(1, 13)}
    for st in all_students:
        adm_by_month[st.admission_date.month] += 1
    month_order = [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3]
    admission_trends_chart = [{"month": month_names[m - 1], "admissions": adm_by_month[m]} for m in month_order]

    # ---- Operational Widgets ----
    stu_map = {s.id: s for s in all_students}
    cls_map = {c.id: c.name for c in classes}
    sec_map = {s.id: s.name for s in db.query(Section).filter(Section.school_id == ctx.school_id).all()}

    recent_txns = (
        db.query(FeePayment)
        .filter(FeePayment.school_id == ctx.school_id)
        .order_by(FeePayment.payment_date.desc(), FeePayment.created_at.desc())
        .limit(8)
        .all()
    )
    recent_admissions = sorted(all_students, key=lambda s: s.admission_date, reverse=True)[:6]

    low_attendance = []
    for sid, counts in stu_att_totals.items():
        if counts["total"] >= 3:
            pct = round(counts["present"] / counts["total"] * 100, 1)
            if pct < min_att_pct and sid in stu_map:
                st = stu_map[sid]
                enr = enr_by_stu.get(sid)
                low_attendance.append({
                    "student_id": sid,
                    "student_name": st.full_name,
                    "admission_number": st.admission_number,
                    "class_section": f"{cls_map.get(enr.class_id, '-')} - {sec_map.get(enr.section_id, '-')}" if enr else "-",
                    "attendance_percent": pct,
                })
    low_attendance.sort(key=lambda x: x["attendance_percent"])

    defaulter_accs = (
        db.query(StudentFeeAccount)
        .filter(StudentFeeAccount.school_id == ctx.school_id, StudentFeeAccount.balance_amount > 0)
        .order_by(StudentFeeAccount.balance_amount.desc())
        .limit(8)
        .all()
    )
    fee_defaulters = []
    for acc in defaulter_accs:
        st = stu_map.get(acc.student_id)
        if not st:
            continue
        enr = enr_by_stu.get(st.id)
        overdue = (today - acc.due_date).days if (acc.due_date and acc.due_date < today) else 0
        fee_defaulters.append({
            "account_id": acc.id,
            "student_id": st.id,
            "student_name": st.full_name,
            "admission_number": st.admission_number,
            "class_section": f"{cls_map.get(enr.class_id, '-')} - {sec_map.get(enr.section_id, '-')}" if enr else "-",
            "parent_phone": st.father_phone or st.guardian_phone or "-",
            "balance_amount": float(acc.balance_amount),
            "due_date": format_date_in(acc.due_date),
            "days_overdue": overdue,
        })

    upcoming_exams = (
        db.query(Examination)
        .filter(Examination.school_id == ctx.school_id)
        .order_by(Examination.start_date.desc())
        .limit(5)
        .all()
    )
    upcoming_events = (
        db.query(AcademicCalendarEvent)
        .filter(AcademicCalendarEvent.school_id == ctx.school_id)
        .order_by(AcademicCalendarEvent.start_date.asc())
        .limit(6)
        .all()
    )
    pending_leaves = (
        db.query(LeaveRequest)
        .filter(LeaveRequest.school_id == ctx.school_id, LeaveRequest.status == "pending")
        .order_by(LeaveRequest.created_at.desc())
        .limit(6)
        .all()
    )
    announcements = (
        db.query(Announcement)
        .filter(Announcement.school_id == ctx.school_id, Announcement.is_active == True)  # noqa: E712
        .order_by(Announcement.created_at.desc())
        .limit(5)
        .all()
    )
    recent_activities = (
        db.query(AuditLog)
        .filter(AuditLog.school_id == ctx.school_id)
        .order_by(AuditLog.created_at.desc())
        .limit(8)
        .all()
    )

    return {
        "can_view_fees": can_view_fees,
        "meta": {
            "school_name": school.name if school else "",
            "board_type": school.board_type if school else "",
            "academic_year": ay.name if ay else "-",
            "current_date": format_date_in(today),
            "attendance_date": format_date_in(att_date_used),
            "demo_mode": settings.DEMO_MODE,
        },
        "kpis": {
            "total_students": total_students,
            "total_teachers": total_teachers,
            "total_classes": total_classes,
            "present_today": present_today,
            "absent_today": absent_today,
            "late_today": late_today,
            "on_leave_today": on_leave_today,
            "attendance_rate_today": round(present_today / len(today_att_rows) * 100, 1) if today_att_rows else 0.0,
            "total_fees_expected": fee_summary["total_expected"] if can_view_fees else None,
            "fees_collected": fee_summary["total_collected"] if can_view_fees else None,
            "fees_outstanding": fee_summary["total_outstanding"] if can_view_fees else None,
            "fee_collection_percent": fee_summary["collection_percentage"] if can_view_fees else None,
            "today_collection": fee_summary["today_collection"] if can_view_fees else None,
            "this_month_collection": fee_summary["this_month_collection"] if can_view_fees else None,
        },
        "charts": {
            "fee_collection_vs_outstanding": fee_analytics["collection_vs_outstanding"] if can_view_fees else [],
            "monthly_fee_collection": fee_analytics["monthly_collection"] if can_view_fees else [],
            "class_wise_fee_collection": fee_analytics["class_wise_collection"] if can_view_fees else [],
            "attendance_analytics": attendance_chart,
            "student_strength": student_strength_chart,
            "exam_performance": exam_analytics["by_class_subject"],
            "exam_subjects": exam_analytics.get("subjects", []),
            "admission_trends": admission_trends_chart,
            "payment_mode_distribution": fee_analytics["payment_mode_distribution"] if can_view_fees else [],
        },
        "widgets": {
            "recent_transactions": [
                {
                    "id": p.id,
                    "receipt_number": p.receipt_number,
                    "student_name": stu_map[p.student_id].full_name if p.student_id in stu_map else "-",
                    "amount": float(p.amount),
                    "payment_mode": p.payment_mode,
                    "date": format_date_in(p.payment_date),
                }
                for p in recent_txns
            ] if can_view_fees else [],
            "recent_admissions": [
                {
                    "id": s.id,
                    "admission_number": s.admission_number,
                    "full_name": s.full_name,
                    "class_name": cls_map.get(enr_by_stu[s.id].class_id, "-") if s.id in enr_by_stu else "-",
                    "admission_date": format_date_in(s.admission_date),
                }
                for s in recent_admissions
            ],
            "low_attendance_students": low_attendance[:6],
            "fee_defaulters": fee_defaulters if can_view_fees else [],
            "upcoming_examinations": [
                {"id": e.id, "name": e.name, "start_date": format_date_in(e.start_date), "end_date": format_date_in(e.end_date), "status": e.status}
                for e in upcoming_exams
            ],
            "upcoming_events": [
                {"id": e.id, "title": e.title, "event_type": e.event_type, "start_date": format_date_in(e.start_date), "is_holiday": e.is_holiday}
                for e in upcoming_events
            ],
            "pending_leaves": [
                {"id": l.id, "requester_type": l.requester_type, "leave_type": l.leave_type, "start_date": format_date_in(l.start_date), "end_date": format_date_in(l.end_date), "reason": l.reason}
                for l in pending_leaves
            ],
            "announcements": [
                {"id": a.id, "title": a.title, "audience": a.audience, "priority": a.priority, "content": a.content}
                for a in announcements
            ],
            "recent_activities": [
                {"id": a.id, "action": a.action, "entity_type": a.entity_type, "created_at": a.created_at.isoformat()}
                for a in recent_activities
            ],
        },
    }


@router.get("/global-search")
def global_search(
    q: str = Query(..., min_length=2),
    ctx: AuthContext = Depends(require_school_context),
    db: Session = Depends(get_db),
):
    like = f"%{q.strip()}%"
    students = (
        db.query(Student)
        .filter(
            Student.school_id == ctx.school_id,
            Student.deleted_at.is_(None),
            (Student.first_name.ilike(like)) | (Student.last_name.ilike(like)) | (Student.admission_number.ilike(like)),
        )
        .limit(8)
        .all()
    )
    teachers = (
        db.query(StaffProfile)
        .filter(StaffProfile.school_id == ctx.school_id, StaffProfile.full_name.ilike(like))
        .limit(6)
        .all()
    )
    receipts = (
        db.query(FeePayment)
        .filter(FeePayment.school_id == ctx.school_id, FeePayment.receipt_number.ilike(like))
        .limit(6)
        .all()
    ) if ctx.role in FEE_AUTHORIZED_ROLES else []
    return {
        "students": [{"id": s.id, "label": f"{s.full_name} ({s.admission_number})", "path": f"/students/{s.id}"} for s in students],
        "teachers": [{"id": t.id, "label": f"{t.full_name} ({t.employee_code})", "path": "/teachers"} for t in teachers],
        "receipts": [{"id": r.id, "label": f"{r.receipt_number} — ₹{float(r.amount):,.2f}", "path": f"/fees?receipt={r.id}"} for r in receipts],
    }
