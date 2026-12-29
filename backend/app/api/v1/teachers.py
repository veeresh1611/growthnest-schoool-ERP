from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.core.database import get_db
from app.core.permissions import ROLE_TEACHER, AuthContext, require_permission, require_school_context
from app.core.security import hash_password
from app.models.academics import (
    AcademicYear,
    ClassSubjectAllocation,
    ClassTeacher,
    SchoolClass,
    Section,
    Subject,
)
from app.models.core import School, User, UserSchoolMembership
from app.models.operations import Department, Designation, PeriodConfig, StaffProfile, TimetableEntry
from app.models.students import Student, StudentEnrollment
from app.services.account_service import create_school_user_account

router = APIRouter(prefix="/teachers", tags=["Teacher Management"])


class TeacherCreateIn(BaseModel):
    employee_code: str = Field(min_length=2, max_length=40)
    full_name: str = Field(min_length=2, max_length=180)
    email: EmailStr
    phone: str
    gender: Optional[str] = None
    date_of_birth: Optional[date] = None
    joining_date: date
    department_id: Optional[str] = None
    designation_id: Optional[str] = None
    qualification: Optional[str] = None
    experience_years: int = 0
    specialization: Optional[str] = None
    address: Optional[str] = None
    create_login: bool = True
    login_password: Optional[str] = "Teacher@123"


@router.get("")
def list_teachers(
    search: Optional[str] = Query(None),
    ctx: AuthContext = Depends(require_school_context),
    db: Session = Depends(get_db),
):
    q = db.query(StaffProfile).filter(
        StaffProfile.school_id == ctx.school_id,
        StaffProfile.is_teaching == True,  # noqa: E712
        StaffProfile.deleted_at.is_(None),
    )
    if search:
        like = f"%{search.strip()}%"
        q = q.filter(
            (StaffProfile.full_name.ilike(like))
            | (StaffProfile.employee_code.ilike(like))
            | (StaffProfile.specialization.ilike(like))
        )
    rows = q.order_by(StaffProfile.full_name.asc()).all()
    dept_map = {d.id: d.name for d in db.query(Department).filter(Department.school_id == ctx.school_id).all()}
    desig_map = {d.id: d.name for d in db.query(Designation).filter(Designation.school_id == ctx.school_id).all()}
    return [
        {
            "id": t.id,
            "employee_code": t.employee_code,
            "full_name": t.full_name,
            "email": t.email,
            "phone": t.phone,
            "gender": t.gender,
            "joining_date": t.joining_date.isoformat(),
            "department": dept_map.get(t.department_id, "Academics"),
            "designation": desig_map.get(t.designation_id, "Teacher"),
            "qualification": t.qualification,
            "experience_years": t.experience_years,
            "specialization": t.specialization,
            "status": t.status,
            "has_login": bool(t.user_id),
        }
        for t in rows
    ]


@router.post("", status_code=201)
def create_teacher(
    payload: TeacherCreateIn,
    ctx: AuthContext = Depends(require_permission("teachers.write")),
    db: Session = Depends(get_db),
):
    if (
        db.query(StaffProfile)
        .filter(StaffProfile.school_id == ctx.school_id, StaffProfile.employee_code == payload.employee_code.strip())
        .first()
    ):
        raise HTTPException(status_code=409, detail="Employee code already exists")

    user_id = None
    generated_creds = None
    if payload.create_login:
        school = db.query(School).filter(School.id == ctx.school_id).first()
        user, mem, temp_pwd = create_school_user_account(
            db=db,
            school=school,
            full_name=payload.full_name,
            role=ROLE_TEACHER,
            email=payload.email,
            phone=payload.phone,
            raw_password=payload.login_password,
            force_password_change=True,
        )
        user_id = user.id
        generated_creds = {
            "login_id": mem.login_id,
            "school_code": school.code,
            "temporary_password": temp_pwd,
            "must_change_password": True,
        }

    teacher = StaffProfile(
        school_id=ctx.school_id,
        user_id=user_id,
        is_teaching=True,
        **payload.model_dump(exclude={"create_login", "login_password"}),
    )
    db.add(teacher)
    record_audit_log(db, action="teachers.created", entity_type="staff_profile", details={"name": payload.full_name}, ctx=ctx)
    db.commit()
    return {
        "id": teacher.id,
        "employee_code": teacher.employee_code,
        "full_name": teacher.full_name,
        "account": generated_creds,
    }


@router.get("/me/workspace")
def teacher_workspace(
    ctx: AuthContext = Depends(require_school_context),
    db: Session = Depends(get_db),
):
    staff = (
        db.query(StaffProfile)
        .filter(StaffProfile.school_id == ctx.school_id, StaffProfile.user_id == ctx.user_id)
        .first()
    )
    if not staff:
        return {"profile": None, "assigned_classes": [], "timetable": [], "students_count": 0}

    cls_map = {c.id: c.name for c in db.query(SchoolClass).filter(SchoolClass.school_id == ctx.school_id).all()}
    sec_map = {s.id: s.name for s in db.query(Section).filter(Section.school_id == ctx.school_id).all()}
    sub_map = {s.id: s.name for s in db.query(Subject).filter(Subject.school_id == ctx.school_id).all()}
    per_map = {p.id: p for p in db.query(PeriodConfig).filter(PeriodConfig.school_id == ctx.school_id).all()}

    allocs = db.query(ClassSubjectAllocation).filter(
        ClassSubjectAllocation.school_id == ctx.school_id,
        ClassSubjectAllocation.teacher_id == staff.id,
    ).all()
    ct_rows = db.query(ClassTeacher).filter(
        ClassTeacher.school_id == ctx.school_id,
        ClassTeacher.teacher_id == staff.id,
    ).all()
    tt_rows = db.query(TimetableEntry).filter(
        TimetableEntry.school_id == ctx.school_id,
        TimetableEntry.teacher_id == staff.id,
    ).order_by(TimetableEntry.day_of_week.asc()).all()

    class_ids = {a.class_id for a in allocs} | {c.class_id for c in ct_rows}
    ay = db.query(AcademicYear).filter(AcademicYear.school_id == ctx.school_id, AcademicYear.is_current == True).first()  # noqa: E712
    stu_count = 0
    if ay and class_ids:
        stu_count = (
            db.query(StudentEnrollment)
            .filter(
                StudentEnrollment.school_id == ctx.school_id,
                StudentEnrollment.academic_year_id == ay.id,
                StudentEnrollment.class_id.in_(list(class_ids)),
            )
            .count()
        )

    return {
        "profile": {
            "id": staff.id,
            "employee_code": staff.employee_code,
            "full_name": staff.full_name,
            "qualification": staff.qualification,
            "specialization": staff.specialization,
        },
        "assigned_subjects": [
            {
                "class_id": a.class_id,
                "class_name": cls_map.get(a.class_id, ""),
                "section_name": sec_map.get(a.section_id, "All"),
                "subject_id": a.subject_id,
                "subject_name": sub_map.get(a.subject_id, ""),
                "periods_per_week": a.periods_per_week,
            }
            for a in allocs
        ],
        "class_teacher_of": [
            {"class_id": c.class_id, "class_name": cls_map.get(c.class_id, ""), "section_name": sec_map.get(c.section_id, "")}
            for c in ct_rows
        ],
        "timetable": [
            {
                "day_of_week": t.day_of_week,
                "period_name": per_map[t.period_id].name if t.period_id in per_map else "",
                "start_time": per_map[t.period_id].start_time if t.period_id in per_map else "",
                "class_name": cls_map.get(t.class_id, ""),
                "section_name": sec_map.get(t.section_id, ""),
                "subject_name": sub_map.get(t.subject_id, ""),
            }
            for t in tt_rows
        ],
        "students_count": stu_count,
    }
