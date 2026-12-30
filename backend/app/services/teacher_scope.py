"""Backend teacher-scoping helper ensuring teachers only view/modify their assigned classes, sections, subjects, and students."""
from dataclasses import dataclass, field
from typing import List, Optional, Set, Tuple

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.academics import AcademicYear, ClassSubjectAllocation, ClassTeacher
from app.models.core import UserClassAssignment
from app.models.operations import StaffProfile


@dataclass
class TeacherScope:
    staff_id: Optional[str] = None
    class_ids: Set[str] = field(default_factory=set)
    section_ids: Set[str] = field(default_factory=set)
    subject_ids: Set[str] = field(default_factory=set)
    # Pairs of (class_id, section_id or None); section_id=None means all sections of that class
    class_section_pairs: Set[Tuple[str, Optional[str]]] = field(default_factory=set)
    # Triples of (class_id, section_id or None, subject_id)
    class_section_subject_triples: Set[Tuple[str, Optional[str], str]] = field(default_factory=set)
    allocations: List[ClassSubjectAllocation] = field(default_factory=list)
    class_teacher_rows: List[ClassTeacher] = field(default_factory=list)

    def can_access_class_section(self, class_id: str, section_id: Optional[str] = None) -> bool:
        if (class_id, None) in self.class_section_pairs:
            return True
        if section_id is None:
            return class_id in self.class_ids
        return (class_id, section_id) in self.class_section_pairs

    def can_access_subject(self, class_id: str, subject_id: str, section_id: Optional[str] = None) -> bool:
        if (class_id, None, subject_id) in self.class_section_subject_triples:
            return True
        if section_id is not None and (class_id, section_id, subject_id) in self.class_section_subject_triples:
            return True
        # Also allow if any allocation for (class_id, *, subject_id) exists when section_id is omitted
        if section_id is None:
            return any(c == class_id and s == subject_id for c, _, s in self.class_section_subject_triples)
        return False


def get_teacher_scope(
    db: Session,
    school_id: str,
    user_id: str,
    academic_year_id: Optional[str] = None,
) -> TeacherScope:
    scope = TeacherScope()
    staff = (
        db.query(StaffProfile)
        .filter(
            StaffProfile.school_id == school_id,
            StaffProfile.user_id == user_id,
            StaffProfile.deleted_at.is_(None),
        )
        .first()
    )

    if not academic_year_id:
        ay = (
            db.query(AcademicYear)
            .filter(AcademicYear.school_id == school_id, AcademicYear.is_current == True)  # noqa: E712
            .first()
        )
        academic_year_id = ay.id if ay else None

    if staff:
        scope.staff_id = staff.id
        alloc_q = db.query(ClassSubjectAllocation).filter(
            ClassSubjectAllocation.school_id == school_id,
            ClassSubjectAllocation.teacher_id == staff.id,
        )
        if academic_year_id:
            alloc_q = alloc_q.filter(ClassSubjectAllocation.academic_year_id == academic_year_id)
        allocs = alloc_q.all()
        scope.allocations = allocs
        for a in allocs:
            scope.class_ids.add(a.class_id)
            if a.section_id:
                scope.section_ids.add(a.section_id)
            scope.subject_ids.add(a.subject_id)
            scope.class_section_pairs.add((a.class_id, a.section_id))
            scope.class_section_subject_triples.add((a.class_id, a.section_id, a.subject_id))

        ct_q = db.query(ClassTeacher).filter(
            ClassTeacher.school_id == school_id,
            ClassTeacher.teacher_id == staff.id,
        )
        if academic_year_id:
            ct_q = ct_q.filter(ClassTeacher.academic_year_id == academic_year_id)
        ct_rows = ct_q.all()
        scope.class_teacher_rows = ct_rows
        for c in ct_rows:
            scope.class_ids.add(c.class_id)
            scope.section_ids.add(c.section_id)
            scope.class_section_pairs.add((c.class_id, c.section_id))

    # Also honor explicit UserClassAssignment rows if created via User Management
    uca_rows = (
        db.query(UserClassAssignment)
        .filter(
            UserClassAssignment.school_id == school_id,
            UserClassAssignment.user_id == user_id,
        )
        .all()
    )
    for u in uca_rows:
        scope.class_ids.add(u.class_id)
        if u.section_id:
            scope.section_ids.add(u.section_id)
        scope.class_section_pairs.add((u.class_id, u.section_id))

    return scope


def assert_teacher_class_access(
    db: Session,
    school_id: str,
    user_id: str,
    class_id: str,
    section_id: Optional[str] = None,
    academic_year_id: Optional[str] = None,
) -> TeacherScope:
    scope = get_teacher_scope(db, school_id, user_id, academic_year_id=academic_year_id)
    if not scope.can_access_class_section(class_id, section_id):
        raise HTTPException(
            status_code=403,
            detail="Access denied: you are not assigned to this class/section.",
        )
    return scope


def assert_teacher_subject_access(
    db: Session,
    school_id: str,
    user_id: str,
    class_id: str,
    subject_id: str,
    section_id: Optional[str] = None,
    academic_year_id: Optional[str] = None,
) -> TeacherScope:
    scope = get_teacher_scope(db, school_id, user_id, academic_year_id=academic_year_id)
    if not scope.can_access_subject(class_id, subject_id, section_id):
        raise HTTPException(
            status_code=403,
            detail="Access denied: you are not assigned to teach this subject for this class/section.",
        )
    return scope
