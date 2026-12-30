from datetime import date
from decimal import Decimal
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.core.database import get_db, utcnow
from app.core.permissions import AuthContext, require_permission, require_school_context
from app.models.academics import (
    AcademicCalendarEvent,
    AcademicYear,
    Classroom,
    ClassSubjectAllocation,
    ClassTeacher,
    CurriculumItem,
    HomeworkAssignment,
    SchoolBoardConfig,
    SchoolClass,
    Section,
    StudyMaterial,
    Subject,
    SyllabusTopic,
)
from app.models.operations import StaffProfile

router = APIRouter(prefix="/academics", tags=["Academic Management"])


class AcademicYearIn(BaseModel):
    name: str
    start_date: date
    end_date: date
    is_current: bool = False
    status: str = "active"


class BoardConfigIn(BaseModel):
    academic_year_id: str
    board_name: str
    affiliation_code: Optional[str] = None
    grading_mode: str = "percentage_and_grade"
    pass_percentage: Decimal = Decimal("33.00")
    term_structure: str = "Two Terms (Half-Yearly & Annual)"
    config_json: Optional[str] = None


class ClassIn(BaseModel):
    name: str
    code: str
    display_order: int = 1
    level: str = "Primary"


class SectionIn(BaseModel):
    class_id: str
    name: str
    capacity: int = 40
    room_number: Optional[str] = None


class SubjectIn(BaseModel):
    name: str
    code: str
    subject_type: str = "Core"
    default_max_marks: Decimal = Decimal("100.00")
    default_pass_marks: Decimal = Decimal("33.00")


class ClassroomIn(BaseModel):
    name: str
    building: Optional[str] = None
    floor: Optional[str] = None
    capacity: int = 40
    room_type: str = "Classroom"


class SubjectAllocationIn(BaseModel):
    academic_year_id: str
    class_id: str
    section_id: Optional[str] = None
    subject_id: str
    teacher_id: Optional[str] = None
    periods_per_week: int = 5


class ClassTeacherIn(BaseModel):
    academic_year_id: str
    class_id: str
    section_id: str
    teacher_id: str


class CurriculumIn(BaseModel):
    academic_year_id: str
    class_id: str
    subject_id: str
    board_name: str = "CBSE"
    term: str = "Term 1"
    unit_title: str
    learning_objectives: Optional[str] = None


class SyllabusIn(BaseModel):
    academic_year_id: str
    class_id: str
    subject_id: str
    chapter_name: str
    topic_name: str
    target_date: Optional[date] = None
    completion_percent: int = 0
    status: str = "pending"


class HomeworkIn(BaseModel):
    academic_year_id: str
    class_id: str
    section_id: Optional[str] = None
    subject_id: str
    teacher_id: Optional[str] = None
    title: str
    description: Optional[str] = None
    assigned_date: date
    due_date: date


class StudyMaterialIn(BaseModel):
    academic_year_id: str
    class_id: str
    subject_id: str
    title: str
    description: Optional[str] = None
    material_type: str = "Notes"
    external_url: Optional[str] = None


class CalendarEventIn(BaseModel):
    academic_year_id: str
    title: str
    event_type: str = "event"
    start_date: date
    end_date: date
    is_holiday: bool = False
    description: Optional[str] = None


# ---- Academic Years ----
@router.get("/years")
def list_academic_years(ctx: AuthContext = Depends(require_school_context), db: Session = Depends(get_db)):
    rows = db.query(AcademicYear).filter(AcademicYear.school_id == ctx.school_id).order_by(AcademicYear.start_date.desc()).all()
    return [
        {
            "id": y.id,
            "name": y.name,
            "start_date": y.start_date.isoformat(),
            "end_date": y.end_date.isoformat(),
            "is_current": y.is_current,
            "status": y.status,
        }
        for y in rows
    ]


@router.post("/years", status_code=201)
def create_academic_year(
    payload: AcademicYearIn,
    ctx: AuthContext = Depends(require_permission("academics.write")),
    db: Session = Depends(get_db),
):
    if payload.is_current:
        db.query(AcademicYear).filter(AcademicYear.school_id == ctx.school_id).update({"is_current": False})
    yr = AcademicYear(school_id=ctx.school_id, **payload.model_dump())
    db.add(yr)
    record_audit_log(db, action="academics.year_created", entity_type="academic_year", details={"name": payload.name}, ctx=ctx)
    db.commit()
    return {"id": yr.id, "name": yr.name, "is_current": yr.is_current}


# ---- Board Configuration ----
@router.get("/board-configs")
def list_board_configs(
    academic_year_id: Optional[str] = None,
    ctx: AuthContext = Depends(require_school_context),
    db: Session = Depends(get_db),
):
    q = db.query(SchoolBoardConfig).filter(SchoolBoardConfig.school_id == ctx.school_id)
    if academic_year_id:
        q = q.filter(SchoolBoardConfig.academic_year_id == academic_year_id)
    rows = q.all()
    return [
        {
            "id": r.id,
            "academic_year_id": r.academic_year_id,
            "board_name": r.board_name,
            "affiliation_code": r.affiliation_code,
            "grading_mode": r.grading_mode,
            "pass_percentage": float(r.pass_percentage),
            "term_structure": r.term_structure,
        }
        for r in rows
    ]


@router.post("/board-configs", status_code=201)
def create_board_config(
    payload: BoardConfigIn,
    ctx: AuthContext = Depends(require_permission("academics.write")),
    db: Session = Depends(get_db),
):
    obj = SchoolBoardConfig(school_id=ctx.school_id, **payload.model_dump())
    db.add(obj)
    db.commit()
    return {"id": obj.id, "board_name": obj.board_name}


# ---- Classes & Sections ----
@router.get("/classes")
def list_classes(ctx: AuthContext = Depends(require_school_context), db: Session = Depends(get_db)):
    classes = (
        db.query(SchoolClass)
        .filter(SchoolClass.school_id == ctx.school_id, SchoolClass.deleted_at.is_(None))
        .order_by(SchoolClass.display_order.asc(), SchoolClass.name.asc())
        .all()
    )
    sections = (
        db.query(Section)
        .filter(Section.school_id == ctx.school_id, Section.deleted_at.is_(None))
        .order_by(Section.name.asc())
        .all()
    )
    sec_by_class = {}
    for s in sections:
        sec_by_class.setdefault(s.class_id, []).append({
            "id": s.id, "name": s.name, "capacity": s.capacity, "room_number": s.room_number
        })
    return [
        {
            "id": c.id,
            "name": c.name,
            "code": c.code,
            "display_order": c.display_order,
            "level": c.level,
            "sections": sec_by_class.get(c.id, []),
        }
        for c in classes
    ]


@router.post("/classes", status_code=201)
def create_class(
    payload: ClassIn,
    ctx: AuthContext = Depends(require_permission("academics.write")),
    db: Session = Depends(get_db),
):
    obj = SchoolClass(school_id=ctx.school_id, **payload.model_dump())
    db.add(obj)
    db.commit()
    return {"id": obj.id, "name": obj.name}


@router.delete("/classes/{class_id}")
def delete_class(
    class_id: str,
    ctx: AuthContext = Depends(require_permission("academics.write")),
    db: Session = Depends(get_db),
):
    obj = db.query(SchoolClass).filter(SchoolClass.id == class_id, SchoolClass.school_id == ctx.school_id).first()
    if not obj:
        raise HTTPException(status_code=404, detail="Class not found")
    obj.deleted_at = utcnow()
    db.commit()
    return {"message": "Class archived"}


@router.get("/sections")
def list_sections(
    class_id: Optional[str] = None,
    ctx: AuthContext = Depends(require_school_context),
    db: Session = Depends(get_db),
):
    q = db.query(Section).filter(Section.school_id == ctx.school_id, Section.deleted_at.is_(None))
    if class_id:
        q = q.filter(Section.class_id == class_id)
    rows = q.order_by(Section.name.asc()).all()
    cls_map = {c.id: c.name for c in db.query(SchoolClass).filter(SchoolClass.school_id == ctx.school_id).all()}
    return [
        {
            "id": s.id,
            "class_id": s.class_id,
            "class_name": cls_map.get(s.class_id, ""),
            "name": s.name,
            "capacity": s.capacity,
            "room_number": s.room_number,
        }
        for s in rows
    ]


@router.post("/sections", status_code=201)
def create_section(
    payload: SectionIn,
    ctx: AuthContext = Depends(require_permission("academics.write")),
    db: Session = Depends(get_db),
):
    obj = Section(school_id=ctx.school_id, **payload.model_dump())
    db.add(obj)
    db.commit()
    return {"id": obj.id, "name": obj.name}


# ---- Subjects ----
@router.get("/subjects")
def list_subjects(ctx: AuthContext = Depends(require_school_context), db: Session = Depends(get_db)):
    rows = db.query(Subject).filter(Subject.school_id == ctx.school_id, Subject.deleted_at.is_(None)).order_by(Subject.name.asc()).all()
    return [
        {
            "id": s.id,
            "name": s.name,
            "code": s.code,
            "subject_type": s.subject_type,
            "default_max_marks": float(s.default_max_marks),
            "default_pass_marks": float(s.default_pass_marks),
        }
        for s in rows
    ]


@router.post("/subjects", status_code=201)
def create_subject(
    payload: SubjectIn,
    ctx: AuthContext = Depends(require_permission("academics.write")),
    db: Session = Depends(get_db),
):
    obj = Subject(school_id=ctx.school_id, **payload.model_dump())
    db.add(obj)
    db.commit()
    return {"id": obj.id, "name": obj.name, "code": obj.code}


# ---- Classrooms ----
@router.get("/classrooms")
def list_classrooms(ctx: AuthContext = Depends(require_school_context), db: Session = Depends(get_db)):
    rows = db.query(Classroom).filter(Classroom.school_id == ctx.school_id).order_by(Classroom.name.asc()).all()
    return [
        {
            "id": r.id, "name": r.name, "building": r.building,
            "floor": r.floor, "capacity": r.capacity, "room_type": r.room_type
        }
        for r in rows
    ]


@router.post("/classrooms", status_code=201)
def create_classroom(
    payload: ClassroomIn,
    ctx: AuthContext = Depends(require_permission("academics.write")),
    db: Session = Depends(get_db),
):
    obj = Classroom(school_id=ctx.school_id, **payload.model_dump())
    db.add(obj)
    db.commit()
    return {"id": obj.id, "name": obj.name}


@router.put("/classrooms/{room_id}")
def update_classroom(
    room_id: str,
    payload: ClassroomIn,
    ctx: AuthContext = Depends(require_permission("academics.write")),
    db: Session = Depends(get_db),
):
    obj = db.query(Classroom).filter(Classroom.id == room_id, Classroom.school_id == ctx.school_id).first()
    if not obj:
        raise HTTPException(status_code=404, detail="Classroom / Room not found")
    for k, v in payload.model_dump().items():
        setattr(obj, k, v)
    db.commit()
    return {"id": obj.id, "name": obj.name}


@router.delete("/classrooms/{room_id}")
def delete_classroom(
    room_id: str,
    ctx: AuthContext = Depends(require_permission("academics.write")),
    db: Session = Depends(get_db),
):
    obj = db.query(Classroom).filter(Classroom.id == room_id, Classroom.school_id == ctx.school_id).first()
    if not obj:
        raise HTTPException(status_code=404, detail="Classroom / Room not found")
    from app.models.operations import TimetableEntry
    db.query(TimetableEntry).filter(
        TimetableEntry.school_id == ctx.school_id,
        TimetableEntry.classroom_id == room_id,
    ).update({"classroom_id": None}, synchronize_session=False)
    db.delete(obj)
    db.commit()
    return {"deleted": True}


# ---- Subject Allocations & Class Teachers ----
@router.get("/subject-allocations")
def list_subject_allocations(
    academic_year_id: Optional[str] = None,
    class_id: Optional[str] = None,
    ctx: AuthContext = Depends(require_school_context),
    db: Session = Depends(get_db),
):
    q = db.query(ClassSubjectAllocation).filter(ClassSubjectAllocation.school_id == ctx.school_id)
    if academic_year_id:
        q = q.filter(ClassSubjectAllocation.academic_year_id == academic_year_id)
    if class_id:
        q = q.filter(ClassSubjectAllocation.class_id == class_id)
    rows = q.all()
    cls_map = {c.id: c.name for c in db.query(SchoolClass).filter(SchoolClass.school_id == ctx.school_id).all()}
    sec_map = {s.id: s.name for s in db.query(Section).filter(Section.school_id == ctx.school_id).all()}
    sub_map = {s.id: s.name for s in db.query(Subject).filter(Subject.school_id == ctx.school_id).all()}
    tch_map = {t.id: t.full_name for t in db.query(StaffProfile).filter(StaffProfile.school_id == ctx.school_id).all()}
    return [
        {
            "id": r.id,
            "academic_year_id": r.academic_year_id,
            "class_id": r.class_id,
            "class_name": cls_map.get(r.class_id, ""),
            "section_id": r.section_id,
            "section_name": sec_map.get(r.section_id, "All"),
            "subject_id": r.subject_id,
            "subject_name": sub_map.get(r.subject_id, ""),
            "teacher_id": r.teacher_id,
            "teacher_name": tch_map.get(r.teacher_id, "Unassigned"),
            "periods_per_week": r.periods_per_week,
        }
        for r in rows
    ]


@router.post("/subject-allocations", status_code=201)
def create_subject_allocation(
    payload: SubjectAllocationIn,
    ctx: AuthContext = Depends(require_permission("academics.write")),
    db: Session = Depends(get_db),
):
    obj = ClassSubjectAllocation(school_id=ctx.school_id, **payload.model_dump())
    db.add(obj)
    db.commit()
    return {"id": obj.id}


@router.get("/class-teachers")
def list_class_teachers(
    academic_year_id: Optional[str] = None,
    ctx: AuthContext = Depends(require_school_context),
    db: Session = Depends(get_db),
):
    q = db.query(ClassTeacher).filter(ClassTeacher.school_id == ctx.school_id)
    if academic_year_id:
        q = q.filter(ClassTeacher.academic_year_id == academic_year_id)
    rows = q.all()
    cls_map = {c.id: c.name for c in db.query(SchoolClass).filter(SchoolClass.school_id == ctx.school_id).all()}
    sec_map = {s.id: s.name for s in db.query(Section).filter(Section.school_id == ctx.school_id).all()}
    tch_map = {t.id: t.full_name for t in db.query(StaffProfile).filter(StaffProfile.school_id == ctx.school_id).all()}
    return [
        {
            "id": r.id,
            "class_id": r.class_id,
            "class_name": cls_map.get(r.class_id, ""),
            "section_id": r.section_id,
            "section_name": sec_map.get(r.section_id, ""),
            "teacher_id": r.teacher_id,
            "teacher_name": tch_map.get(r.teacher_id, ""),
        }
        for r in rows
    ]


@router.post("/class-teachers", status_code=201)
def assign_class_teacher(
    payload: ClassTeacherIn,
    ctx: AuthContext = Depends(require_permission("academics.write")),
    db: Session = Depends(get_db),
):
    existing = (
        db.query(ClassTeacher)
        .filter(
            ClassTeacher.school_id == ctx.school_id,
            ClassTeacher.academic_year_id == payload.academic_year_id,
            ClassTeacher.class_id == payload.class_id,
            ClassTeacher.section_id == payload.section_id,
        )
        .first()
    )
    if existing:
        existing.teacher_id = payload.teacher_id
        db.commit()
        return {"id": existing.id, "updated": True}
    obj = ClassTeacher(school_id=ctx.school_id, **payload.model_dump())
    db.add(obj)
    db.commit()
    return {"id": obj.id, "updated": False}


# ---- Curriculum & Syllabus ----
@router.get("/curricula")
def list_curricula(
    class_id: Optional[str] = None,
    ctx: AuthContext = Depends(require_school_context),
    db: Session = Depends(get_db),
):
    q = db.query(CurriculumItem).filter(CurriculumItem.school_id == ctx.school_id)
    if class_id:
        q = q.filter(CurriculumItem.class_id == class_id)
    rows = q.all()
    cls_map = {c.id: c.name for c in db.query(SchoolClass).filter(SchoolClass.school_id == ctx.school_id).all()}
    sub_map = {s.id: s.name for s in db.query(Subject).filter(Subject.school_id == ctx.school_id).all()}
    return [
        {
            "id": r.id,
            "class_name": cls_map.get(r.class_id, ""),
            "subject_name": sub_map.get(r.subject_id, ""),
            "board_name": r.board_name,
            "term": r.term,
            "unit_title": r.unit_title,
            "learning_objectives": r.learning_objectives,
        }
        for r in rows
    ]


@router.post("/curricula", status_code=201)
def create_curriculum(
    payload: CurriculumIn,
    ctx: AuthContext = Depends(require_permission("academics.write")),
    db: Session = Depends(get_db),
):
    obj = CurriculumItem(school_id=ctx.school_id, **payload.model_dump())
    db.add(obj)
    db.commit()
    return {"id": obj.id}


@router.get("/syllabi")
def list_syllabi(
    class_id: Optional[str] = None,
    ctx: AuthContext = Depends(require_school_context),
    db: Session = Depends(get_db),
):
    q = db.query(SyllabusTopic).filter(SyllabusTopic.school_id == ctx.school_id)
    if class_id:
        q = q.filter(SyllabusTopic.class_id == class_id)
    rows = q.all()
    cls_map = {c.id: c.name for c in db.query(SchoolClass).filter(SchoolClass.school_id == ctx.school_id).all()}
    sub_map = {s.id: s.name for s in db.query(Subject).filter(Subject.school_id == ctx.school_id).all()}
    return [
        {
            "id": r.id,
            "class_name": cls_map.get(r.class_id, ""),
            "subject_name": sub_map.get(r.subject_id, ""),
            "chapter_name": r.chapter_name,
            "topic_name": r.topic_name,
            "target_date": r.target_date.isoformat() if r.target_date else None,
            "completion_percent": r.completion_percent,
            "status": r.status,
        }
        for r in rows
    ]


@router.post("/syllabi", status_code=201)
def create_syllabus(
    payload: SyllabusIn,
    ctx: AuthContext = Depends(require_permission("academics.write")),
    db: Session = Depends(get_db),
):
    obj = SyllabusTopic(school_id=ctx.school_id, **payload.model_dump())
    db.add(obj)
    db.commit()
    return {"id": obj.id}


# ---- Homework & Study Materials ----
@router.get("/homework")
def list_homework(
    class_id: Optional[str] = None,
    ctx: AuthContext = Depends(require_school_context),
    db: Session = Depends(get_db),
):
    q = db.query(HomeworkAssignment).filter(HomeworkAssignment.school_id == ctx.school_id)
    if class_id:
        q = q.filter(HomeworkAssignment.class_id == class_id)
    rows = q.order_by(HomeworkAssignment.due_date.desc()).all()
    cls_map = {c.id: c.name for c in db.query(SchoolClass).filter(SchoolClass.school_id == ctx.school_id).all()}
    sub_map = {s.id: s.name for s in db.query(Subject).filter(Subject.school_id == ctx.school_id).all()}
    return [
        {
            "id": r.id,
            "class_id": r.class_id,
            "class_name": cls_map.get(r.class_id, ""),
            "subject_id": r.subject_id,
            "subject_name": sub_map.get(r.subject_id, ""),
            "title": r.title,
            "description": r.description,
            "assigned_date": r.assigned_date.isoformat(),
            "due_date": r.due_date.isoformat(),
        }
        for r in rows
    ]


@router.post("/homework", status_code=201)
def create_homework(
    payload: HomeworkIn,
    ctx: AuthContext = Depends(require_school_context),
    db: Session = Depends(get_db),
):
    if not (ctx.has_permission("academics.write") or ctx.has_permission("academics.homework.write")):
        raise HTTPException(status_code=403, detail="Permission denied")
    obj = HomeworkAssignment(school_id=ctx.school_id, **payload.model_dump())
    db.add(obj)
    db.commit()
    return {"id": obj.id, "title": obj.title}


@router.get("/study-materials")
def list_study_materials(
    class_id: Optional[str] = None,
    ctx: AuthContext = Depends(require_school_context),
    db: Session = Depends(get_db),
):
    q = db.query(StudyMaterial).filter(StudyMaterial.school_id == ctx.school_id)
    if class_id:
        q = q.filter(StudyMaterial.class_id == class_id)
    rows = q.order_by(StudyMaterial.created_at.desc()).all()
    cls_map = {c.id: c.name for c in db.query(SchoolClass).filter(SchoolClass.school_id == ctx.school_id).all()}
    sub_map = {s.id: s.name for s in db.query(Subject).filter(Subject.school_id == ctx.school_id).all()}
    return [
        {
            "id": r.id,
            "class_name": cls_map.get(r.class_id, ""),
            "subject_name": sub_map.get(r.subject_id, ""),
            "title": r.title,
            "description": r.description,
            "material_type": r.material_type,
            "external_url": r.external_url,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


@router.post("/study-materials", status_code=201)
def create_study_material(
    payload: StudyMaterialIn,
    ctx: AuthContext = Depends(require_school_context),
    db: Session = Depends(get_db),
):
    if not (ctx.has_permission("academics.write") or ctx.has_permission("academics.materials.write")):
        raise HTTPException(status_code=403, detail="Permission denied")
    obj = StudyMaterial(school_id=ctx.school_id, uploaded_by_id=ctx.user_id, **payload.model_dump())
    db.add(obj)
    db.commit()
    return {"id": obj.id, "title": obj.title}


# ---- Academic Calendar & Holidays ----
@router.get("/calendar")
def list_calendar_events(
    academic_year_id: Optional[str] = None,
    event_type: Optional[str] = Query(None),
    ctx: AuthContext = Depends(require_school_context),
    db: Session = Depends(get_db),
):
    q = db.query(AcademicCalendarEvent).filter(AcademicCalendarEvent.school_id == ctx.school_id)
    if academic_year_id:
        q = q.filter(AcademicCalendarEvent.academic_year_id == academic_year_id)
    if event_type:
        q = q.filter(AcademicCalendarEvent.event_type == event_type)
    rows = q.order_by(AcademicCalendarEvent.start_date.asc()).all()
    return [
        {
            "id": r.id,
            "title": r.title,
            "event_type": r.event_type,
            "start_date": r.start_date.isoformat(),
            "end_date": r.end_date.isoformat(),
            "is_holiday": r.is_holiday,
            "description": r.description,
        }
        for r in rows
    ]


@router.post("/calendar", status_code=201)
def create_calendar_event(
    payload: CalendarEventIn,
    ctx: AuthContext = Depends(require_permission("academics.write")),
    db: Session = Depends(get_db),
):
    obj = AcademicCalendarEvent(school_id=ctx.school_id, **payload.model_dump())
    db.add(obj)
    db.commit()
    return {"id": obj.id, "title": obj.title}
