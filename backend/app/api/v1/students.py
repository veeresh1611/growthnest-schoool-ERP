import csv
import io
from datetime import date
from decimal import Decimal
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.core.database import get_db, utcnow
from app.core.formatting import format_date_in
from app.core.permissions import FEE_AUTHORIZED_ROLES, ROLE_PARENT, ROLE_STUDENT, ROLE_TEACHER, AuthContext, require_permission
from app.services.teacher_scope import get_teacher_scope
from app.core.storage import storage_service
from app.models.academics import AcademicYear, SchoolClass, Section
from app.models.attendance import StudentAttendance
from app.models.core import School, User, UserSchoolMembership
from app.models.exams import Examination, ExamResult
from app.models.fees import FeePayment, FeeStructure, StudentFeeAccount
from app.models.students import (
    AdmissionEnquiry,
    Student,
    StudentDocument,
    StudentEnrollment,
    StudentMedicalRecord,
    StudentParentLink,
    TransferCertificate,
)
from app.services.account_service import (
    create_school_user_account,
    find_or_create_parent_account,
    link_parent_to_student,
)
from app.services.pdf_service import generate_simple_document_pdf

router = APIRouter(prefix="/students", tags=["Admissions & Student Management"])


class EnquiryIn(BaseModel):
    student_name: str = Field(min_length=2)
    parent_name: str = Field(min_length=2)
    phone: str = Field(min_length=7, max_length=25)
    email: Optional[str] = None
    target_class_id: Optional[str] = None
    source: str = "Walk-in"
    follow_up_date: Optional[date] = None
    notes: Optional[str] = None


class ParentLinkIn(BaseModel):
    full_name: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    relationship_type: str = "Parent"
    existing_parent_user_id: Optional[str] = None
    is_primary: bool = True


class StudentCreateIn(BaseModel):
    admission_number: str = Field(min_length=2, max_length=50)
    first_name: str = Field(min_length=1, max_length=100)
    last_name: Optional[str] = None
    date_of_birth: date
    gender: str
    blood_group: Optional[str] = None
    category: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    father_name: Optional[str] = None
    father_phone: Optional[str] = None
    mother_name: Optional[str] = None
    mother_phone: Optional[str] = None
    guardian_name: Optional[str] = None
    guardian_phone: Optional[str] = None
    parent_email: Optional[str] = None
    emergency_contact_name: Optional[str] = None
    emergency_contact_phone: Optional[str] = None
    admission_date: date
    previous_school_name: Optional[str] = None
    previous_class: Optional[str] = None
    academic_year_id: str
    class_id: str
    section_id: str
    roll_number: Optional[str] = None
    create_student_account: bool = True
    create_parent_account: bool = True
    existing_parent_user_id: Optional[str] = None
    parents: List[ParentLinkIn] = []


class StudentUpdateIn(BaseModel):
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    blood_group: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    father_name: Optional[str] = None
    father_phone: Optional[str] = None
    mother_name: Optional[str] = None
    mother_phone: Optional[str] = None
    emergency_contact_name: Optional[str] = None
    emergency_contact_phone: Optional[str] = None
    status: Optional[str] = None


class MedicalRecordIn(BaseModel):
    allergies: Optional[str] = None
    chronic_conditions: Optional[str] = None
    medications: Optional[str] = None
    special_support_needs: Optional[str] = None
    doctor_name: Optional[str] = None
    doctor_phone: Optional[str] = None
    confidential_notes: Optional[str] = None


class PromoteStudentsIn(BaseModel):
    student_ids: List[str]
    from_academic_year_id: str
    to_academic_year_id: str
    to_class_id: str
    to_section_id: str
    remarks: Optional[str] = None


class TransferCertificateIn(BaseModel):
    tc_number: str
    issue_date: date
    last_attended_date: Optional[date] = None
    leaving_reason: str
    conduct: str = "Good"
    dues_cleared: bool = True
    remarks: Optional[str] = None


# ---- Admission Enquiries ----
@router.get("/enquiries")
def list_enquiries(
    status_filter: Optional[str] = None,
    ctx: AuthContext = Depends(require_permission("students.read")),
    db: Session = Depends(get_db),
):
    q = db.query(AdmissionEnquiry).filter(AdmissionEnquiry.school_id == ctx.school_id)
    if status_filter:
        q = q.filter(AdmissionEnquiry.status == status_filter)
    rows = q.order_by(AdmissionEnquiry.created_at.desc()).all()
    cls_map = {c.id: c.name for c in db.query(SchoolClass).filter(SchoolClass.school_id == ctx.school_id).all()}
    return [
        {
            "id": e.id,
            "enquiry_no": e.enquiry_no,
            "student_name": e.student_name,
            "parent_name": e.parent_name,
            "phone": e.phone,
            "email": e.email,
            "target_class_id": e.target_class_id,
            "target_class_name": cls_map.get(e.target_class_id, "-"),
            "source": e.source,
            "status": e.status,
            "enquiry_date": e.enquiry_date.isoformat(),
            "follow_up_date": e.follow_up_date.isoformat() if e.follow_up_date else None,
            "notes": e.notes,
        }
        for e in rows
    ]


@router.post("/enquiries", status_code=201)
def create_enquiry(
    payload: EnquiryIn,
    ctx: AuthContext = Depends(require_permission("students.write")),
    db: Session = Depends(get_db),
):
    count = db.query(AdmissionEnquiry).filter(AdmissionEnquiry.school_id == ctx.school_id).count()
    enq = AdmissionEnquiry(
        school_id=ctx.school_id,
        enquiry_no=f"ENQ-{date.today().year}-{count + 101:04d}",
        enquiry_date=date.today(),
        **payload.model_dump(),
    )
    db.add(enq)
    db.commit()
    return {"id": enq.id, "enquiry_no": enq.enquiry_no}


@router.patch("/enquiries/{enquiry_id}/status")
def update_enquiry_status(
    enquiry_id: str,
    status_val: str = Query(..., alias="status"),
    ctx: AuthContext = Depends(require_permission("students.write")),
    db: Session = Depends(get_db),
):
    enq = db.query(AdmissionEnquiry).filter(
        AdmissionEnquiry.id == enquiry_id, AdmissionEnquiry.school_id == ctx.school_id
    ).first()
    if not enq:
        raise HTTPException(status_code=404, detail="Enquiry not found")
    enq.status = status_val
    db.commit()
    return {"id": enq.id, "status": enq.status}


# ---- Student Directory & Registration ----
@router.get("")
def list_students(
    search: Optional[str] = None,
    class_id: Optional[str] = None,
    section_id: Optional[str] = None,
    academic_year_id: Optional[str] = None,
    status_filter: Optional[str] = Query("active"),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    ctx: AuthContext = Depends(require_permission("students.read")),
    db: Session = Depends(get_db),
):
    q = db.query(Student).filter(Student.school_id == ctx.school_id, Student.deleted_at.is_(None))
    if status_filter and status_filter != "all":
        q = q.filter(Student.status == status_filter)
    if search:
        like = f"%{search.strip()}%"
        q = q.filter(
            (Student.first_name.ilike(like))
            | (Student.last_name.ilike(like))
            | (Student.admission_number.ilike(like))
            | (Student.father_name.ilike(like))
            | (Student.father_phone.ilike(like))
        )

    ay = None
    if academic_year_id:
        ay = db.query(AcademicYear).filter(AcademicYear.id == academic_year_id, AcademicYear.school_id == ctx.school_id).first()
    else:
        ay = db.query(AcademicYear).filter(AcademicYear.school_id == ctx.school_id, AcademicYear.is_current == True).first()  # noqa: E712

    enroll_map = {}
    if ay:
        enrolls = db.query(StudentEnrollment).filter(
            StudentEnrollment.school_id == ctx.school_id,
            StudentEnrollment.academic_year_id == ay.id,
        ).all()
        for e in enrolls:
            enroll_map[e.student_id] = e

    cls_map = {c.id: c.name for c in db.query(SchoolClass).filter(SchoolClass.school_id == ctx.school_id).all()}
    sec_map = {s.id: s.name for s in db.query(Section).filter(Section.school_id == ctx.school_id).all()}

    all_students = q.order_by(Student.admission_number.asc()).all()
    teacher_scope = get_teacher_scope(db, ctx.school_id, ctx.user_id, academic_year_id=ay.id if ay else None) if ctx.role == ROLE_TEACHER else None
    filtered = []
    for st in all_students:
        enr = enroll_map.get(st.id)
        if teacher_scope is not None:
            if not enr or not teacher_scope.can_access_class_section(enr.class_id, enr.section_id):
                continue
        if class_id and (not enr or enr.class_id != class_id):
            continue
        if section_id and (not enr or enr.section_id != section_id):
            continue
        filtered.append((st, enr))

    total = len(filtered)
    start = (page - 1) * page_size
    page_items = filtered[start:start + page_size]

    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "items": [
            {
                "id": st.id,
                "admission_number": st.admission_number,
                "full_name": st.full_name,
                "first_name": st.first_name,
                "last_name": st.last_name,
                "gender": st.gender,
                "date_of_birth": st.date_of_birth.isoformat(),
                "dob_display": format_date_in(st.date_of_birth),
                "blood_group": st.blood_group,
                "father_name": st.father_name,
                "father_phone": st.father_phone,
                "mother_name": st.mother_name,
                "parent_email": st.parent_email,
                "admission_date": st.admission_date.isoformat(),
                "status": st.status,
                "class_id": enr.class_id if enr else None,
                "class_name": cls_map.get(enr.class_id, "-") if enr else "-",
                "section_id": enr.section_id if enr else None,
                "section_name": sec_map.get(enr.section_id, "-") if enr else "-",
                "roll_number": enr.roll_number if enr else None,
                "photo_url": f"/api/v1/settings/files/{st.photo_key}" if st.photo_key else None,
            }
            for st, enr in page_items
        ],
    }


@router.post("", status_code=201)
def create_student(
    payload: StudentCreateIn,
    ctx: AuthContext = Depends(require_permission("students.write")),
    db: Session = Depends(get_db),
):
    exists = (
        db.query(Student)
        .filter(
            Student.school_id == ctx.school_id,
            Student.admission_number == payload.admission_number.strip(),
        )
        .first()
    )
    if exists:
        raise HTTPException(status_code=409, detail="Admission number already exists in this school")

    data = payload.model_dump(
        exclude={
            "academic_year_id",
            "class_id",
            "section_id",
            "roll_number",
            "create_student_account",
            "create_parent_account",
            "existing_parent_user_id",
            "parents",
        }
    )
    student = Student(school_id=ctx.school_id, **data)
    db.add(student)
    db.flush()

    school = db.query(School).filter(School.id == ctx.school_id).first()
    generated_student_creds = None
    generated_parent_creds = []

    if payload.create_student_account:
        stu_user, stu_mem, stu_pwd = create_school_user_account(
            db=db,
            school=school,
            full_name=student.full_name,
            role=ROLE_STUDENT,
            email=None,
            phone=student.father_phone or student.mother_phone,
            force_password_change=True,
        )
        student.user_id = stu_user.id
        generated_student_creds = {
            "user_id": stu_user.id,
            "full_name": stu_user.full_name,
            "login_id": stu_mem.login_id,
            "school_code": school.code,
            "temporary_password": stu_pwd,
            "must_change_password": True,
        }

    # Parent linking: either explicit `parents` list or primary father/guardian info (reuses existing parent to prevent duplicates!)
    parent_specs = list(payload.parents)
    if not parent_specs and payload.create_parent_account:
        primary_name = payload.father_name or payload.mother_name or payload.guardian_name
        primary_phone = payload.father_phone or payload.mother_phone or payload.guardian_phone
        if payload.existing_parent_user_id or primary_name:
            parent_specs.append(
                ParentLinkIn(
                    full_name=primary_name or f"Parent of {student.full_name}",
                    phone=primary_phone,
                    email=payload.parent_email,
                    relationship_type="Father" if payload.father_name else "Parent",
                    existing_parent_user_id=payload.existing_parent_user_id,
                    is_primary=True,
                )
            )

    for p_spec in parent_specs:
        if not p_spec.existing_parent_user_id and not p_spec.full_name:
            continue
        p_user, p_mem, p_pwd, reused = find_or_create_parent_account(
            db=db,
            school=school,
            parent_name=p_spec.full_name or "Parent",
            parent_phone=p_spec.phone,
            parent_email=p_spec.email,
            existing_parent_user_id=p_spec.existing_parent_user_id,
        )
        link_parent_to_student(
            db=db,
            school_id=ctx.school_id,
            parent_user_id=p_user.id,
            student_id=student.id,
            relationship_type=p_spec.relationship_type,
            is_primary=p_spec.is_primary,
        )
        generated_parent_creds.append({
            "user_id": p_user.id,
            "full_name": p_user.full_name,
            "login_id": p_mem.login_id,
            "school_code": school.code,
            "phone": p_user.phone,
            "email": p_user.email,
            "reused_existing_account": reused,
            "temporary_password": p_pwd,  # None if existing parent reused
            "must_change_password": bool(p_user.must_change_password),
        })

    enrollment = StudentEnrollment(
        school_id=ctx.school_id,
        student_id=student.id,
        academic_year_id=payload.academic_year_id,
        class_id=payload.class_id,
        section_id=payload.section_id,
        roll_number=payload.roll_number,
        status="active",
    )
    db.add(enrollment)

    # Auto-initialize StudentFeeAccount if an active FeeStructure exists for this class & year
    fs = (
        db.query(FeeStructure)
        .filter(
            FeeStructure.school_id == ctx.school_id,
            FeeStructure.academic_year_id == payload.academic_year_id,
            FeeStructure.class_id == payload.class_id,
            FeeStructure.is_active == True,  # noqa: E712
        )
        .first()
    )
    if fs:
        db.add(
            StudentFeeAccount(
                school_id=ctx.school_id,
                academic_year_id=payload.academic_year_id,
                student_id=student.id,
                fee_structure_id=fs.id,
                total_fee=fs.total_amount,
                balance_amount=fs.total_amount,
                due_date=fs.due_date,
                status="unpaid",
            )
        )

    record_audit_log(
        db,
        action="students.created",
        entity_type="student",
        entity_id=student.id,
        details={
            "admission_number": student.admission_number,
            "name": student.full_name,
            "student_login_id": generated_student_creds["login_id"] if generated_student_creds else None,
            "linked_parents": [p["login_id"] for p in generated_parent_creds],
        },
        ctx=ctx,
    )
    db.commit()
    return {
        "id": student.id,
        "admission_number": student.admission_number,
        "full_name": student.full_name,
        "student_account": generated_student_creds,
        "parent_accounts": generated_parent_creds,
    }


@router.get("/parents/lookup")
def lookup_school_parents(
    search: Optional[str] = None,
    ctx: AuthContext = Depends(require_permission("students.read")),
    db: Session = Depends(get_db),
):
    """Search existing parent accounts within the active school to reuse when admitting siblings."""
    q = (
        db.query(UserSchoolMembership, User)
        .join(User, User.id == UserSchoolMembership.user_id)
        .filter(
            UserSchoolMembership.school_id == ctx.school_id,
            UserSchoolMembership.role == ROLE_PARENT,
            UserSchoolMembership.is_active == True,  # noqa: E712
        )
    )
    if search:
        like = f"%{search.strip()}%"
        q = q.filter(
            (User.full_name.ilike(like))
            | (User.phone.ilike(like))
            | (User.email.ilike(like))
            | (UserSchoolMembership.login_id.ilike(like))
        )
    rows = q.order_by(User.full_name.asc()).limit(50).all()
    stu_map = {s.id: s.full_name for s in db.query(Student).filter(Student.school_id == ctx.school_id).all()}
    links = db.query(StudentParentLink).filter(StudentParentLink.school_id == ctx.school_id).all()
    kids = {}
    for lnk in links:
        if lnk.student_id in stu_map:
            kids.setdefault(lnk.parent_user_id, []).append(stu_map[lnk.student_id])

    return [
        {
            "user_id": u.id,
            "login_id": mem.login_id or u.email,
            "full_name": u.full_name,
            "phone": u.phone,
            "email": u.email,
            "linked_children": kids.get(u.id, []),
        }
        for mem, u in rows
    ]


@router.post("/{student_id}/link-parent", status_code=201)
def link_or_create_student_parent(
    student_id: str,
    payload: ParentLinkIn,
    ctx: AuthContext = Depends(require_permission("students.write")),
    db: Session = Depends(get_db),
):
    st = db.query(Student).filter(Student.id == student_id, Student.school_id == ctx.school_id).first()
    if not st:
        raise HTTPException(status_code=404, detail="Student not found")
    school = db.query(School).filter(School.id == ctx.school_id).first()
    p_user, p_mem, p_pwd, reused = find_or_create_parent_account(
        db=db,
        school=school,
        parent_name=payload.full_name or f"Parent of {st.full_name}",
        parent_phone=payload.phone,
        parent_email=payload.email,
        existing_parent_user_id=payload.existing_parent_user_id,
    )
    link_parent_to_student(
        db=db,
        school_id=ctx.school_id,
        parent_user_id=p_user.id,
        student_id=st.id,
        relationship_type=payload.relationship_type,
        is_primary=payload.is_primary,
    )
    record_audit_log(
        db,
        action="students.parent_linked",
        entity_type="student_parent",
        entity_id=st.id,
        details={"parent_login_id": p_mem.login_id, "reused": reused},
        ctx=ctx,
    )
    db.commit()
    return {
        "student_id": st.id,
        "parent_user_id": p_user.id,
        "full_name": p_user.full_name,
        "login_id": p_mem.login_id,
        "school_code": school.code,
        "reused_existing_account": reused,
        "temporary_password": p_pwd,
    }


@router.get("/bulk-template")
def download_bulk_import_template(ctx: AuthContext = Depends(require_permission("students.read"))):
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "admission_number", "first_name", "last_name", "date_of_birth", "gender",
        "blood_group", "father_name", "father_phone", "mother_name", "address",
        "city", "state", "admission_date", "class_name", "section_name", "roll_number",
    ])
    writer.writerow([
        "ADM-2026-901", "Aarav", "Sharma", "2015-06-15", "Male",
        "B+", "Rajesh Sharma", "+91-9876543210", "Sunita Sharma", "12 MG Road",
        "Bengaluru", "Karnataka", "2026-04-05", "Class 5", "A", "25",
    ])
    return Response(
        content=buf.getvalue().encode("utf-8"),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=student_bulk_import_template.csv"},
    )


@router.post("/bulk-import")
async def bulk_import_students(
    academic_year_id: str = Query(...),
    file: UploadFile = File(...),
    ctx: AuthContext = Depends(require_permission("students.write")),
    db: Session = Depends(get_db),
):
    raw = await file.read()
    text = raw.decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(text))

    cls_by_name = {
        c.name.lower(): c
        for c in db.query(SchoolClass).filter(SchoolClass.school_id == ctx.school_id, SchoolClass.deleted_at.is_(None)).all()
    }
    sec_by_key = {
        (s.class_id, s.name.lower()): s
        for s in db.query(Section).filter(Section.school_id == ctx.school_id, Section.deleted_at.is_(None)).all()
    }

    imported = 0
    errors = []
    for idx, row in enumerate(reader, start=2):
        adm = (row.get("admission_number") or "").strip()
        fname = (row.get("first_name") or "").strip()
        if not adm or not fname:
            errors.append(f"Row {idx}: missing admission_number or first_name")
            continue
        if db.query(Student).filter(Student.school_id == ctx.school_id, Student.admission_number == adm).first():
            errors.append(f"Row {idx}: duplicate admission_number '{adm}'")
            continue
        cls_name = (row.get("class_name") or "").strip().lower()
        cls_obj = cls_by_name.get(cls_name)
        if not cls_obj:
            errors.append(f"Row {idx}: class '{row.get('class_name')}' not found")
            continue
        sec_name = (row.get("section_name") or "A").strip().lower()
        sec_obj = sec_by_key.get((cls_obj.id, sec_name))
        if not sec_obj:
            errors.append(f"Row {idx}: section '{row.get('section_name')}' not found in '{cls_obj.name}'")
            continue
        try:
            dob = date.fromisoformat((row.get("date_of_birth") or "2015-01-01").strip())
            adm_date = date.fromisoformat((row.get("admission_date") or date.today().isoformat()).strip())
        except ValueError:
            errors.append(f"Row {idx}: invalid date format (use YYYY-MM-DD)")
            continue

        st = Student(
            school_id=ctx.school_id,
            admission_number=adm,
            first_name=fname,
            last_name=(row.get("last_name") or "").strip() or None,
            date_of_birth=dob,
            gender=(row.get("gender") or "Other").strip(),
            blood_group=(row.get("blood_group") or "").strip() or None,
            father_name=(row.get("father_name") or "").strip() or None,
            father_phone=(row.get("father_phone") or "").strip() or None,
            mother_name=(row.get("mother_name") or "").strip() or None,
            address=(row.get("address") or "").strip() or None,
            city=(row.get("city") or "").strip() or None,
            state=(row.get("state") or "").strip() or None,
            admission_date=adm_date,
        )
        db.add(st)
        db.flush()
        db.add(
            StudentEnrollment(
                school_id=ctx.school_id,
                student_id=st.id,
                academic_year_id=academic_year_id,
                class_id=cls_obj.id,
                section_id=sec_obj.id,
                roll_number=(row.get("roll_number") or "").strip() or None,
                status="active",
            )
        )
        imported += 1

    record_audit_log(
        db,
        action="students.bulk_import",
        entity_type="student",
        details={"imported": imported, "error_count": len(errors)},
        ctx=ctx,
    )
    db.commit()
    return {"imported_count": imported, "errors": errors[:50]}


@router.post("/promote")
def promote_students(
    payload: PromoteStudentsIn,
    ctx: AuthContext = Depends(require_permission("students.promote")),
    db: Session = Depends(get_db),
):
    """Promotes students to a new academic year & class while preserving historical enrollments intact."""
    promoted = 0
    for sid in payload.student_ids:
        prev = (
            db.query(StudentEnrollment)
            .filter(
                StudentEnrollment.school_id == ctx.school_id,
                StudentEnrollment.student_id == sid,
                StudentEnrollment.academic_year_id == payload.from_academic_year_id,
            )
            .first()
        )
        existing_target = (
            db.query(StudentEnrollment)
            .filter(
                StudentEnrollment.school_id == ctx.school_id,
                StudentEnrollment.student_id == sid,
                StudentEnrollment.academic_year_id == payload.to_academic_year_id,
            )
            .first()
        )
        if existing_target:
            continue
        if prev:
            prev.status = "promoted"
        db.add(
            StudentEnrollment(
                school_id=ctx.school_id,
                student_id=sid,
                academic_year_id=payload.to_academic_year_id,
                class_id=payload.to_class_id,
                section_id=payload.to_section_id,
                status="active",
                promoted_from_enrollment_id=prev.id if prev else None,
                remarks=payload.remarks,
            )
        )
        promoted += 1

    record_audit_log(
        db,
        action="students.promoted",
        entity_type="student_enrollment",
        details={"promoted_count": promoted, "to_year": payload.to_academic_year_id, "to_class": payload.to_class_id},
        ctx=ctx,
    )
    db.commit()
    return {"promoted_count": promoted}


@router.get("/transfer-certificates")
def list_tcs(
    ctx: AuthContext = Depends(require_permission("students.read")),
    db: Session = Depends(get_db),
):
    rows = db.query(TransferCertificate).filter(TransferCertificate.school_id == ctx.school_id).order_by(TransferCertificate.issue_date.desc()).all()
    st_map = {s.id: s for s in db.query(Student).filter(Student.school_id == ctx.school_id).all()}
    return [
        {
            "id": tc.id,
            "tc_number": tc.tc_number,
            "student_id": tc.student_id,
            "student_name": st_map[tc.student_id].full_name if tc.student_id in st_map else "-",
            "admission_number": st_map[tc.student_id].admission_number if tc.student_id in st_map else "-",
            "issue_date": tc.issue_date.isoformat(),
            "leaving_reason": tc.leaving_reason,
            "conduct": tc.conduct,
            "dues_cleared": tc.dues_cleared,
        }
        for tc in rows
    ]


@router.get("/{student_id}/profile")
def get_student_profile(
    student_id: str,
    ctx: AuthContext = Depends(require_permission("students.read")),
    db: Session = Depends(get_db),
):
    st = db.query(Student).filter(Student.id == student_id, Student.school_id == ctx.school_id, Student.deleted_at.is_(None)).first()
    if not st:
        raise HTTPException(status_code=404, detail="Student not found")

    if ctx.role == ROLE_TEACHER:
        scope = get_teacher_scope(db, ctx.school_id, ctx.user_id)
        enrs = db.query(StudentEnrollment).filter(
            StudentEnrollment.school_id == ctx.school_id,
            StudentEnrollment.student_id == st.id,
        ).all()
        if not any(scope.can_access_class_section(e.class_id, e.section_id) for e in enrs):
            raise HTTPException(status_code=403, detail="Access denied: student is not in your assigned classes.")

    cls_map = {c.id: c.name for c in db.query(SchoolClass).filter(SchoolClass.school_id == ctx.school_id).all()}
    sec_map = {s.id: s.name for s in db.query(Section).filter(Section.school_id == ctx.school_id).all()}
    ay_map = {y.id: y.name for y in db.query(AcademicYear).filter(AcademicYear.school_id == ctx.school_id).all()}

    enrollments = (
        db.query(StudentEnrollment)
        .filter(StudentEnrollment.school_id == ctx.school_id, StudentEnrollment.student_id == st.id)
        .order_by(StudentEnrollment.created_at.desc())
        .all()
    )
    attendance_rows = (
        db.query(StudentAttendance)
        .filter(StudentAttendance.school_id == ctx.school_id, StudentAttendance.student_id == st.id)
        .order_by(StudentAttendance.attendance_date.desc())
        .limit(60)
        .all()
    )
    can_view_fees = ctx.role in FEE_AUTHORIZED_ROLES
    fee_accounts = (
        db.query(StudentFeeAccount)
        .filter(StudentFeeAccount.school_id == ctx.school_id, StudentFeeAccount.student_id == st.id)
        .all()
    ) if can_view_fees else []
    payments = (
        db.query(FeePayment)
        .filter(FeePayment.school_id == ctx.school_id, FeePayment.student_id == st.id)
        .order_by(FeePayment.payment_date.desc())
        .all()
    ) if can_view_fees else []
    results = (
        db.query(ExamResult, Examination)
        .join(Examination, Examination.id == ExamResult.examination_id)
        .filter(ExamResult.school_id == ctx.school_id, ExamResult.student_id == st.id)
        .all()
    )
    docs = (
        db.query(StudentDocument)
        .filter(StudentDocument.school_id == ctx.school_id, StudentDocument.student_id == st.id)
        .all()
    )

    present_cnt = sum(1 for a in attendance_rows if a.status in ("present", "late"))
    att_pct = round((present_cnt / len(attendance_rows) * 100), 1) if attendance_rows else 0.0

    return {
        "student": {
            "id": st.id,
            "admission_number": st.admission_number,
            "first_name": st.first_name,
            "last_name": st.last_name,
            "full_name": st.full_name,
            "date_of_birth": st.date_of_birth.isoformat(),
            "dob_display": format_date_in(st.date_of_birth),
            "gender": st.gender,
            "blood_group": st.blood_group,
            "address": st.address,
            "city": st.city,
            "state": st.state,
            "pincode": st.pincode,
            "father_name": st.father_name,
            "father_phone": st.father_phone,
            "mother_name": st.mother_name,
            "mother_phone": st.mother_phone,
            "guardian_name": st.guardian_name,
            "guardian_phone": st.guardian_phone,
            "parent_email": st.parent_email,
            "emergency_contact_name": st.emergency_contact_name,
            "emergency_contact_phone": st.emergency_contact_phone,
            "admission_date": st.admission_date.isoformat(),
            "previous_school_name": st.previous_school_name,
            "previous_class": st.previous_class,
            "status": st.status,
            "photo_url": f"/api/v1/settings/files/{st.photo_key}" if st.photo_key else None,
        },
        "academic_history": [
            {
                "id": e.id,
                "academic_year": ay_map.get(e.academic_year_id, ""),
                "class_name": cls_map.get(e.class_id, ""),
                "section_name": sec_map.get(e.section_id, ""),
                "roll_number": e.roll_number,
                "status": e.status,
            }
            for e in enrollments
        ],
        "attendance_summary": {
            "total_days": len(attendance_rows),
            "present_days": present_cnt,
            "attendance_percent": att_pct,
            "recent": [
                {"date": a.attendance_date.isoformat(), "status": a.status, "remarks": a.remarks}
                for a in attendance_rows[:20]
            ],
        },
        "fee_accounts": [
            {
                "id": fa.id,
                "academic_year": ay_map.get(fa.academic_year_id, ""),
                "total_fee": float(fa.total_fee),
                "concession_amount": float(fa.concession_amount),
                "paid_amount": float(fa.paid_amount),
                "balance_amount": float(fa.balance_amount),
                "status": fa.status,
                "due_date": fa.due_date.isoformat() if fa.due_date else None,
            }
            for fa in fee_accounts
        ],
        "fee_payments": [
            {
                "id": p.id,
                "receipt_number": p.receipt_number,
                "payment_date": p.payment_date.isoformat(),
                "amount": float(p.amount),
                "payment_mode": p.payment_mode,
                "transaction_ref": p.transaction_ref,
                "status": p.status,
            }
            for p in payments
        ],
        "exam_results": [
            {
                "examination_id": ex.id,
                "examination_name": ex.name,
                "total_obtained": float(res.total_obtained_marks),
                "total_max": float(res.total_max_marks),
                "percentage": float(res.percentage),
                "grade": res.grade,
                "result_status": res.result_status,
            }
            for res, ex in results
        ],
        "documents": [
            {
                "id": d.id,
                "document_type": d.document_type,
                "title": d.title,
                "file_url": f"/api/v1/settings/files/{d.file_key}",
                "verified": d.verified,
            }
            for d in docs
        ],
        "can_view_medical": ctx.has_permission("students.medical.read"),
        "can_view_fees": can_view_fees,
    }


@router.put("/{student_id}")
def update_student(
    student_id: str,
    payload: StudentUpdateIn,
    ctx: AuthContext = Depends(require_permission("students.write")),
    db: Session = Depends(get_db),
):
    st = db.query(Student).filter(Student.id == student_id, Student.school_id == ctx.school_id).first()
    if not st:
        raise HTTPException(status_code=404, detail="Student not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(st, k, v)
    record_audit_log(db, action="students.updated", entity_type="student", entity_id=st.id, ctx=ctx)
    db.commit()
    return {"id": st.id, "full_name": st.full_name, "status": st.status}


@router.get("/{student_id}/medical")
def get_student_medical(
    student_id: str,
    ctx: AuthContext = Depends(require_permission("students.medical.read")),
    db: Session = Depends(get_db),
):
    rec = (
        db.query(StudentMedicalRecord)
        .filter(StudentMedicalRecord.school_id == ctx.school_id, StudentMedicalRecord.student_id == student_id)
        .first()
    )
    record_audit_log(db, action="students.medical_viewed", entity_type="student_medical", entity_id=student_id, ctx=ctx)
    db.commit()
    if not rec:
        return {"student_id": student_id, "allergies": "", "chronic_conditions": "", "medications": "", "special_support_needs": "", "doctor_name": "", "doctor_phone": "", "confidential_notes": ""}
    return {
        "student_id": student_id,
        "allergies": rec.allergies,
        "chronic_conditions": rec.chronic_conditions,
        "medications": rec.medications,
        "special_support_needs": rec.special_support_needs,
        "doctor_name": rec.doctor_name,
        "doctor_phone": rec.doctor_phone,
        "confidential_notes": rec.confidential_notes,
    }


@router.put("/{student_id}/medical")
def upsert_student_medical(
    student_id: str,
    payload: MedicalRecordIn,
    ctx: AuthContext = Depends(require_permission("students.medical.write")),
    db: Session = Depends(get_db),
):
    rec = (
        db.query(StudentMedicalRecord)
        .filter(StudentMedicalRecord.school_id == ctx.school_id, StudentMedicalRecord.student_id == student_id)
        .first()
    )
    if not rec:
        rec = StudentMedicalRecord(school_id=ctx.school_id, student_id=student_id, **payload.model_dump())
        db.add(rec)
    else:
        for k, v in payload.model_dump().items():
            setattr(rec, k, v)
    record_audit_log(db, action="students.medical_updated", entity_type="student_medical", entity_id=student_id, ctx=ctx)
    db.commit()
    return {"message": "Medical record saved securely"}


@router.post("/{student_id}/documents", status_code=201)
async def upload_student_document(
    student_id: str,
    document_type: str = Query(...),
    title: str = Query(...),
    file: UploadFile = File(...),
    ctx: AuthContext = Depends(require_permission("students.write")),
    db: Session = Depends(get_db),
):
    st = db.query(Student).filter(Student.id == student_id, Student.school_id == ctx.school_id).first()
    if not st:
        raise HTTPException(status_code=404, detail="Student not found")
    key, size_bytes, _ = await storage_service.save_upload(file, school_id=ctx.school_id, category="student_docs")
    doc = StudentDocument(
        school_id=ctx.school_id,
        student_id=st.id,
        document_type=document_type,
        title=title,
        file_key=key,
        file_size_bytes=size_bytes,
        uploaded_by_id=ctx.user_id,
    )
    db.add(doc)
    school = db.query(School).filter(School.id == ctx.school_id).first()
    school.storage_used_bytes = (school.storage_used_bytes or 0) + size_bytes
    db.commit()
    return {"id": doc.id, "file_url": f"/api/v1/settings/files/{key}"}


@router.post("/{student_id}/tc", status_code=201)
def issue_transfer_certificate(
    student_id: str,
    payload: TransferCertificateIn,
    ctx: AuthContext = Depends(require_permission("students.write")),
    db: Session = Depends(get_db),
):
    st = db.query(Student).filter(Student.id == student_id, Student.school_id == ctx.school_id).first()
    if not st:
        raise HTTPException(status_code=404, detail="Student not found")
    tc = TransferCertificate(school_id=ctx.school_id, student_id=st.id, issued_by_id=ctx.user_id, **payload.model_dump())
    st.status = "transferred"
    db.add(tc)
    record_audit_log(db, action="students.tc_issued", entity_type="transfer_certificate", entity_id=st.id, details={"tc_number": payload.tc_number}, ctx=ctx)
    db.commit()
    return {"id": tc.id, "tc_number": tc.tc_number}


@router.get("/{student_id}/id-card/pdf")
def download_student_id_card_pdf(
    student_id: str,
    ctx: AuthContext = Depends(require_permission("students.read")),
    db: Session = Depends(get_db),
):
    st = db.query(Student).filter(Student.id == student_id, Student.school_id == ctx.school_id).first()
    if not st:
        raise HTTPException(status_code=404, detail="Student not found")
    school = db.query(School).filter(School.id == ctx.school_id).first()
    enr = db.query(StudentEnrollment).filter(StudentEnrollment.school_id == ctx.school_id, StudentEnrollment.student_id == st.id).order_by(StudentEnrollment.created_at.desc()).first()
    cls_name = db.query(SchoolClass).filter(SchoolClass.id == enr.class_id).first().name if enr else "-"
    sec_name = db.query(Section).filter(Section.id == enr.section_id).first().name if enr else "-"
    pdf = generate_simple_document_pdf(
        school,
        "STUDENT IDENTITY CARD",
        [
            ("Student Full Name", st.full_name),
            ("Admission Number", st.admission_number),
            ("Class & Section", f"{cls_name} - {sec_name}"),
            ("Roll Number", enr.roll_number if enr else "-"),
            ("Date of Birth", format_date_in(st.date_of_birth)),
            ("Blood Group", st.blood_group or "-"),
            ("Father / Guardian", st.father_name or st.guardian_name or "-"),
            ("Emergency Phone", st.emergency_contact_phone or st.father_phone or "-"),
            ("Residential Address", ", ".join([p for p in [st.address, st.city, st.state, st.pincode] if p]) or "-"),
        ],
        footer_note="If found, please return to the school administrative office.",
    )
    return Response(content=pdf, media_type="application/pdf", headers={"Content-Disposition": f"inline; filename=ID_{st.admission_number}.pdf"})


@router.get("/tc/{tc_id}/pdf")
def download_tc_pdf(
    tc_id: str,
    ctx: AuthContext = Depends(require_permission("students.read")),
    db: Session = Depends(get_db),
):
    tc = db.query(TransferCertificate).filter(TransferCertificate.id == tc_id, TransferCertificate.school_id == ctx.school_id).first()
    if not tc:
        raise HTTPException(status_code=404, detail="Transfer Certificate not found")
    st = db.query(Student).filter(Student.id == tc.student_id).first()
    school = db.query(School).filter(School.id == ctx.school_id).first()
    pdf = generate_simple_document_pdf(
        school,
        "TRANSFER CERTIFICATE",
        [
            ("TC Number", tc.tc_number),
            ("Date of Issue", format_date_in(tc.issue_date)),
            ("Student Full Name", st.full_name),
            ("Admission Number", st.admission_number),
            ("Father's Name", st.father_name or "-"),
            ("Mother's Name", st.mother_name or "-"),
            ("Date of Birth", format_date_in(st.date_of_birth)),
            ("Date of Admission", format_date_in(st.admission_date)),
            ("Last Attended Date", format_date_in(tc.last_attended_date)),
            ("Reason for Leaving", tc.leaving_reason),
            ("General Conduct", tc.conduct),
            ("Fee Dues Cleared", "Yes" if tc.dues_cleared else "Pending"),
            ("Remarks", tc.remarks or "-"),
        ],
    )
    return Response(content=pdf, media_type="application/pdf", headers={"Content-Disposition": f"inline; filename=TC_{tc.tc_number}.pdf"})
