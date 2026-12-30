from datetime import date, timedelta
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.core.database import get_db, utcnow
from app.core.permissions import ROLE_TEACHER, AuthContext, require_permission, require_school_context
from app.services.teacher_scope import assert_teacher_class_access, get_teacher_scope
from app.models.academics import AcademicYear, SchoolClass, Section
from app.models.attendance import (
    AttendanceCorrectionLog,
    LeaveRequest,
    StaffAttendance,
    StudentAttendance,
)
from app.models.core import SchoolSetting
from app.models.operations import InAppNotification, StaffProfile
from app.models.students import Student, StudentEnrollment, StudentParentLink

router = APIRouter(prefix="/attendance", tags=["Attendance & Leave Management"])


class StudentAttendanceEntryIn(BaseModel):
    student_id: str
    status: str  # present | absent | late | half_day | on_leave
    remarks: Optional[str] = None


class BulkStudentAttendanceIn(BaseModel):
    academic_year_id: str
    class_id: str
    section_id: str
    attendance_date: date
    entries: List[StudentAttendanceEntryIn]


class AttendanceCorrectionIn(BaseModel):
    new_status: str
    reason: str


class StaffAttendanceEntryIn(BaseModel):
    staff_id: str
    status: str
    check_in_time: Optional[str] = None
    check_out_time: Optional[str] = None
    remarks: Optional[str] = None


class BulkStaffAttendanceIn(BaseModel):
    attendance_date: date
    entries: List[StaffAttendanceEntryIn]


class LeaveRequestCreateIn(BaseModel):
    requester_type: str = "student"  # student | teacher | staff
    student_id: Optional[str] = None
    staff_id: Optional[str] = None
    leave_type: str = "Sick Leave"
    start_date: date
    end_date: date
    reason: str


class LeaveDecisionIn(BaseModel):
    status: str  # approved | rejected
    review_remarks: Optional[str] = None


@router.get("/students")
def get_class_attendance(
    class_id: str = Query(...),
    section_id: str = Query(...),
    attendance_date: date = Query(...),
    academic_year_id: Optional[str] = None,
    ctx: AuthContext = Depends(require_permission("attendance.read")),
    db: Session = Depends(get_db),
):
    ay_id = academic_year_id
    if not ay_id:
        ay = db.query(AcademicYear).filter(AcademicYear.school_id == ctx.school_id, AcademicYear.is_current == True).first()  # noqa: E712
        ay_id = ay.id if ay else None

    if ctx.role == ROLE_TEACHER:
        assert_teacher_class_access(db, ctx.school_id, ctx.user_id, class_id, section_id, academic_year_id=ay_id)

    enrollments = (
        db.query(StudentEnrollment, Student)
        .join(Student, Student.id == StudentEnrollment.student_id)
        .filter(
            StudentEnrollment.school_id == ctx.school_id,
            StudentEnrollment.class_id == class_id,
            StudentEnrollment.section_id == section_id,
            Student.deleted_at.is_(None),
            Student.status == "active",
        )
    )
    if ay_id:
        enrollments = enrollments.filter(StudentEnrollment.academic_year_id == ay_id)
    rows = enrollments.order_by(StudentEnrollment.roll_number.asc(), Student.first_name.asc()).all()

    att_map = {
        a.student_id: a
        for a in db.query(StudentAttendance)
        .filter(
            StudentAttendance.school_id == ctx.school_id,
            StudentAttendance.class_id == class_id,
            StudentAttendance.section_id == section_id,
            StudentAttendance.attendance_date == attendance_date,
        )
        .all()
    }

    return [
        {
            "student_id": st.id,
            "admission_number": st.admission_number,
            "student_name": st.full_name,
            "roll_number": enr.roll_number,
            "attendance_id": att_map[st.id].id if st.id in att_map else None,
            "status": att_map[st.id].status if st.id in att_map else "unmarked",
            "remarks": att_map[st.id].remarks if st.id in att_map else "",
        }
        for enr, st in rows
    ]


@router.post("/students/mark")
def mark_bulk_student_attendance(
    payload: BulkStudentAttendanceIn,
    ctx: AuthContext = Depends(require_permission("attendance.mark")),
    db: Session = Depends(get_db),
):
    if ctx.role == ROLE_TEACHER:
        assert_teacher_class_access(
            db, ctx.school_id, ctx.user_id, payload.class_id, payload.section_id, academic_year_id=payload.academic_year_id
        )
    valid_statuses = {"present", "absent", "late", "half_day", "on_leave"}
    st_settings = db.query(SchoolSetting).filter(SchoolSetting.school_id == ctx.school_id).first()
    notify_absent = bool(st_settings.notify_parent_on_absence) if st_settings else True

    marked = 0
    absent_student_ids = []
    for entry in payload.entries:
        if entry.status not in valid_statuses:
            raise HTTPException(status_code=400, detail=f"Invalid attendance status: {entry.status}")
        existing = (
            db.query(StudentAttendance)
            .filter(
                StudentAttendance.school_id == ctx.school_id,
                StudentAttendance.student_id == entry.student_id,
                StudentAttendance.attendance_date == payload.attendance_date,
            )
            .first()
        )
        if existing:
            if existing.status != entry.status:
                db.add(
                    AttendanceCorrectionLog(
                        school_id=ctx.school_id,
                        attendance_id=existing.id,
                        student_id=entry.student_id,
                        attendance_date=payload.attendance_date,
                        old_status=existing.status,
                        new_status=entry.status,
                        reason=entry.remarks or "Updated during attendance marking",
                        corrected_by_id=ctx.user_id,
                    )
                )
            existing.status = entry.status
            existing.remarks = entry.remarks
            existing.marked_by_id = ctx.user_id
        else:
            db.add(
                StudentAttendance(
                    school_id=ctx.school_id,
                    academic_year_id=payload.academic_year_id,
                    student_id=entry.student_id,
                    class_id=payload.class_id,
                    section_id=payload.section_id,
                    attendance_date=payload.attendance_date,
                    status=entry.status,
                    remarks=entry.remarks,
                    marked_by_id=ctx.user_id,
                )
            )
        if entry.status == "absent":
            absent_student_ids.append(entry.student_id)
        marked += 1

    # Generate in-app absence notifications for linked parents
    if notify_absent and absent_student_ids:
        links = (
            db.query(StudentParentLink, Student)
            .join(Student, Student.id == StudentParentLink.student_id)
            .filter(
                StudentParentLink.school_id == ctx.school_id,
                StudentParentLink.student_id.in_(absent_student_ids),
            )
            .all()
        )
        for link, stu in links:
            db.add(
                InAppNotification(
                    school_id=ctx.school_id,
                    user_id=link.parent_user_id,
                    title="Student Absence Alert",
                    message=f"{stu.full_name} ({stu.admission_number}) was marked ABSENT on {payload.attendance_date.strftime('%d-%m-%Y')}.",
                    category="attendance",
                    link_path="/parent-portal",
                )
            )

    record_audit_log(
        db,
        action="attendance.students_marked",
        entity_type="student_attendance",
        details={"date": payload.attendance_date.isoformat(), "class_id": payload.class_id, "count": marked},
        ctx=ctx,
    )
    db.commit()
    return {"marked_count": marked, "absent_alerts_queued": len(absent_student_ids)}


@router.patch("/students/{attendance_id}/correct")
def correct_student_attendance(
    attendance_id: str,
    payload: AttendanceCorrectionIn,
    ctx: AuthContext = Depends(require_permission("attendance.correct")),
    db: Session = Depends(get_db),
):
    att = db.query(StudentAttendance).filter(
        StudentAttendance.id == attendance_id, StudentAttendance.school_id == ctx.school_id
    ).first()
    if not att:
        raise HTTPException(status_code=404, detail="Attendance record not found")
    old_status = att.status
    att.status = payload.new_status
    db.add(
        AttendanceCorrectionLog(
            school_id=ctx.school_id,
            attendance_id=att.id,
            student_id=att.student_id,
            attendance_date=att.attendance_date,
            old_status=old_status,
            new_status=payload.new_status,
            reason=payload.reason,
            corrected_by_id=ctx.user_id,
        )
    )
    record_audit_log(
        db,
        action="attendance.corrected",
        entity_type="student_attendance",
        entity_id=att.id,
        details={"old": old_status, "new": payload.new_status, "reason": payload.reason},
        ctx=ctx,
    )
    db.commit()
    return {"id": att.id, "old_status": old_status, "new_status": att.status}


@router.get("/corrections")
def list_attendance_corrections(
    ctx: AuthContext = Depends(require_permission("attendance.read")),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(AttendanceCorrectionLog)
        .filter(AttendanceCorrectionLog.school_id == ctx.school_id)
        .order_by(AttendanceCorrectionLog.created_at.desc())
        .limit(100)
        .all()
    )
    st_map = {s.id: s.full_name for s in db.query(Student).filter(Student.school_id == ctx.school_id).all()}
    return [
        {
            "id": r.id,
            "student_name": st_map.get(r.student_id, ""),
            "attendance_date": r.attendance_date.isoformat(),
            "old_status": r.old_status,
            "new_status": r.new_status,
            "reason": r.reason,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


@router.get("/staff")
def get_staff_attendance(
    attendance_date: date = Query(...),
    is_teaching: Optional[bool] = None,
    ctx: AuthContext = Depends(require_permission("attendance.read")),
    db: Session = Depends(get_db),
):
    q = db.query(StaffProfile).filter(StaffProfile.school_id == ctx.school_id, StaffProfile.deleted_at.is_(None))
    if is_teaching is not None:
        q = q.filter(StaffProfile.is_teaching == is_teaching)
    staff_rows = q.order_by(StaffProfile.full_name.asc()).all()
    att_map = {
        a.staff_id: a
        for a in db.query(StaffAttendance)
        .filter(StaffAttendance.school_id == ctx.school_id, StaffAttendance.attendance_date == attendance_date)
        .all()
    }
    return [
        {
            "staff_id": s.id,
            "employee_code": s.employee_code,
            "full_name": s.full_name,
            "is_teaching": s.is_teaching,
            "status": att_map[s.id].status if s.id in att_map else "unmarked",
            "check_in_time": att_map[s.id].check_in_time if s.id in att_map else "08:00",
            "check_out_time": att_map[s.id].check_out_time if s.id in att_map else "15:30",
        }
        for s in staff_rows
    ]


@router.post("/staff/mark")
def mark_staff_attendance(
    payload: BulkStaffAttendanceIn,
    ctx: AuthContext = Depends(require_permission("attendance.mark")),
    db: Session = Depends(get_db),
):
    for entry in payload.entries:
        existing = (
            db.query(StaffAttendance)
            .filter(
                StaffAttendance.school_id == ctx.school_id,
                StaffAttendance.staff_id == entry.staff_id,
                StaffAttendance.attendance_date == payload.attendance_date,
            )
            .first()
        )
        if existing:
            existing.status = entry.status
            existing.check_in_time = entry.check_in_time
            existing.check_out_time = entry.check_out_time
            existing.remarks = entry.remarks
        else:
            db.add(
                StaffAttendance(
                    school_id=ctx.school_id,
                    staff_id=entry.staff_id,
                    attendance_date=payload.attendance_date,
                    status=entry.status,
                    check_in_time=entry.check_in_time,
                    check_out_time=entry.check_out_time,
                    remarks=entry.remarks,
                    marked_by_id=ctx.user_id,
                )
            )
    db.commit()
    return {"marked_count": len(payload.entries)}


@router.get("/leaves")
def list_leave_requests(
    status_filter: Optional[str] = None,
    ctx: AuthContext = Depends(require_school_context),
    db: Session = Depends(get_db),
):
    q = db.query(LeaveRequest).filter(LeaveRequest.school_id == ctx.school_id)
    if not ctx.has_permission("attendance.leaves.approve"):
        q = q.filter(LeaveRequest.requester_user_id == ctx.user_id)
    if status_filter:
        q = q.filter(LeaveRequest.status == status_filter)
    rows = q.order_by(LeaveRequest.created_at.desc()).all()
    st_map = {s.id: s.full_name for s in db.query(Student).filter(Student.school_id == ctx.school_id).all()}
    staff_map = {s.id: s.full_name for s in db.query(StaffProfile).filter(StaffProfile.school_id == ctx.school_id).all()}
    return [
        {
            "id": r.id,
            "requester_type": r.requester_type,
            "applicant_name": st_map.get(r.student_id) or staff_map.get(r.staff_id) or "Applicant",
            "leave_type": r.leave_type,
            "start_date": r.start_date.isoformat(),
            "end_date": r.end_date.isoformat(),
            "reason": r.reason,
            "status": r.status,
            "review_remarks": r.review_remarks,
        }
        for r in rows
    ]


@router.post("/leaves", status_code=201)
def create_leave_request(
    payload: LeaveRequestCreateIn,
    ctx: AuthContext = Depends(require_school_context),
    db: Session = Depends(get_db),
):
    data = payload.model_dump()
    if ctx.role == ROLE_TEACHER:
        staff = db.query(StaffProfile).filter(
            StaffProfile.school_id == ctx.school_id, StaffProfile.user_id == ctx.user_id
        ).first()
        if staff and not data.get("staff_id"):
            data["requester_type"] = "teacher"
            data["staff_id"] = staff.id
    lr = LeaveRequest(
        school_id=ctx.school_id,
        requester_user_id=ctx.user_id,
        **data,
    )
    db.add(lr)
    db.commit()
    return {"id": lr.id, "status": lr.status}


@router.post("/leaves/{leave_id}/decision")
def decide_leave_request(
    leave_id: str,
    payload: LeaveDecisionIn,
    ctx: AuthContext = Depends(require_permission("attendance.leaves.approve")),
    db: Session = Depends(get_db),
):
    lr = db.query(LeaveRequest).filter(LeaveRequest.id == leave_id, LeaveRequest.school_id == ctx.school_id).first()
    if not lr:
        raise HTTPException(status_code=404, detail="Leave request not found")
    if payload.status not in {"approved", "rejected"}:
        raise HTTPException(status_code=400, detail="Status must be approved or rejected")
    lr.status = payload.status
    lr.review_remarks = payload.review_remarks
    lr.reviewed_by_id = ctx.user_id
    lr.reviewed_at = utcnow()
    record_audit_log(db, action="attendance.leave_decided", entity_type="leave_request", entity_id=lr.id, details={"status": payload.status}, ctx=ctx)
    db.commit()
    return {"id": lr.id, "status": lr.status}


@router.get("/analytics")
def attendance_analytics(
    days: int = Query(30, ge=7, le=365),
    ctx: AuthContext = Depends(require_permission("attendance.read")),
    db: Session = Depends(get_db),
):
    cutoff = date.today() - timedelta(days=days)
    rows = (
        db.query(StudentAttendance)
        .filter(StudentAttendance.school_id == ctx.school_id, StudentAttendance.attendance_date >= cutoff)
        .all()
    )
    status_counts = {"present": 0, "absent": 0, "late": 0, "half_day": 0, "on_leave": 0}
    by_date = {}
    by_class = {}
    for r in rows:
        status_counts[r.status] = status_counts.get(r.status, 0) + 1
        d_str = r.attendance_date.isoformat()
        day_b = by_date.setdefault(d_str, {"date": d_str, "present": 0, "absent": 0, "late": 0})
        if r.status in ("present", "half_day"):
            day_b["present"] += 1
        elif r.status == "absent":
            day_b["absent"] += 1
        elif r.status == "late":
            day_b["late"] += 1

        c_b = by_class.setdefault(r.class_id, {"present": 0, "total": 0})
        c_b["total"] += 1
        if r.status in ("present", "late", "half_day"):
            c_b["present"] += 1

    cls_map = {c.id: c.name for c in db.query(SchoolClass).filter(SchoolClass.school_id == ctx.school_id).all()}
    class_stats = [
        {
            "class_id": cid,
            "class_name": cls_map.get(cid, ""),
            "attendance_percent": round(v["present"] / v["total"] * 100, 1) if v["total"] else 0,
            "total_records": v["total"],
        }
        for cid, v in by_class.items()
    ]

    return {
        "breakdown": [
            {"name": "Present", "value": status_counts["present"] + status_counts["half_day"]},
            {"name": "Absent", "value": status_counts["absent"]},
            {"name": "Late", "value": status_counts["late"]},
            {"name": "On Leave", "value": status_counts["on_leave"]},
        ],
        "daily_trend": sorted(by_date.values(), key=lambda x: x["date"])[-14:],
        "class_wise": sorted(class_stats, key=lambda x: x["class_name"]),
    }
