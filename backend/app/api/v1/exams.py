from datetime import date
from decimal import Decimal
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.core.database import get_db, utcnow
from app.core.formatting import format_date_in
from app.core.permissions import ROLE_TEACHER, AuthContext, require_permission, require_school_context
from app.services.teacher_scope import assert_teacher_subject_access, get_teacher_scope
from app.models.academics import AcademicYear, SchoolClass, Section, Subject
from app.models.core import School, SchoolSetting
from app.models.exams import (
    Examination,
    ExamMark,
    ExamResult,
    ExamSchedule,
    ExamType,
    GradingScale,
    GradingScaleBand,
)
from app.models.students import Student, StudentEnrollment
from app.services.excel_service import generate_excel_bytes
from app.services.pdf_service import generate_report_card_pdf

router = APIRouter(prefix="/exams", tags=["Examination & Result Management"])


class GradeBandIn(BaseModel):
    grade: str
    min_percentage: Decimal
    max_percentage: Decimal
    grade_point: Decimal = Decimal("0.00")
    remarks: Optional[str] = None


class GradingScaleIn(BaseModel):
    academic_year_id: str
    name: str
    board_name: str = "CBSE"
    min_pass_percentage: Decimal = Decimal("33.00")
    require_all_subjects_pass: bool = True
    is_default: bool = True
    bands: List[GradeBandIn]


class ExamTypeIn(BaseModel):
    name: str
    code: str
    weightage_percent: Decimal = Decimal("100.00")


class ExaminationIn(BaseModel):
    academic_year_id: str
    exam_type_id: str
    grading_scale_id: str
    name: str
    start_date: date
    end_date: date


class ExamScheduleIn(BaseModel):
    class_id: str
    subject_id: str
    exam_date: date
    start_time: str = "09:00"
    end_time: str = "12:00"
    max_marks: Decimal = Decimal("100.00")
    pass_marks: Decimal = Decimal("33.00")


class MarkEntryIn(BaseModel):
    student_id: str
    marks_obtained: Decimal = Decimal("0.00")
    is_absent: bool = False
    remarks: Optional[str] = None


class BulkMarksIn(BaseModel):
    exam_schedule_id: str
    entries: List[MarkEntryIn]


@router.get("/grading-scales")
def list_grading_scales(
    ctx: AuthContext = Depends(require_school_context),
    db: Session = Depends(get_db),
):
    scales = db.query(GradingScale).filter(GradingScale.school_id == ctx.school_id).all()
    bands = db.query(GradingScaleBand).filter(GradingScaleBand.school_id == ctx.school_id).order_by(GradingScaleBand.min_percentage.desc()).all()
    band_map = {}
    for b in bands:
        band_map.setdefault(b.grading_scale_id, []).append({
            "id": b.id, "grade": b.grade, "min_percentage": float(b.min_percentage),
            "max_percentage": float(b.max_percentage), "grade_point": float(b.grade_point), "remarks": b.remarks
        })
    return [
        {
            "id": s.id,
            "name": s.name,
            "board_name": s.board_name,
            "min_pass_percentage": float(s.min_pass_percentage),
            "require_all_subjects_pass": s.require_all_subjects_pass,
            "is_default": s.is_default,
            "bands": band_map.get(s.id, []),
        }
        for s in scales
    ]


@router.post("/grading-scales", status_code=201)
def create_grading_scale(
    payload: GradingScaleIn,
    ctx: AuthContext = Depends(require_permission("exams.write")),
    db: Session = Depends(get_db),
):
    gs = GradingScale(
        school_id=ctx.school_id,
        academic_year_id=payload.academic_year_id,
        name=payload.name,
        board_name=payload.board_name,
        min_pass_percentage=payload.min_pass_percentage,
        require_all_subjects_pass=payload.require_all_subjects_pass,
        is_default=payload.is_default,
    )
    db.add(gs)
    db.flush()
    for b in payload.bands:
        db.add(GradingScaleBand(school_id=ctx.school_id, grading_scale_id=gs.id, **b.model_dump()))
    db.commit()
    return {"id": gs.id, "name": gs.name}


@router.get("/types")
def list_exam_types(ctx: AuthContext = Depends(require_school_context), db: Session = Depends(get_db)):
    rows = db.query(ExamType).filter(ExamType.school_id == ctx.school_id).all()
    return [{"id": r.id, "name": r.name, "code": r.code, "weightage_percent": float(r.weightage_percent)} for r in rows]


@router.post("/types", status_code=201)
def create_exam_type(
    payload: ExamTypeIn,
    ctx: AuthContext = Depends(require_permission("exams.write")),
    db: Session = Depends(get_db),
):
    obj = ExamType(school_id=ctx.school_id, **payload.model_dump())
    db.add(obj)
    db.commit()
    return {"id": obj.id, "name": obj.name}


@router.get("")
def list_examinations(
    academic_year_id: Optional[str] = None,
    ctx: AuthContext = Depends(require_permission("exams.read")),
    db: Session = Depends(get_db),
):
    q = db.query(Examination).filter(Examination.school_id == ctx.school_id)
    if academic_year_id:
        q = q.filter(Examination.academic_year_id == academic_year_id)
    rows = q.order_by(Examination.start_date.desc()).all()
    et_map = {t.id: t.name for t in db.query(ExamType).filter(ExamType.school_id == ctx.school_id).all()}
    gs_map = {g.id: g.name for g in db.query(GradingScale).filter(GradingScale.school_id == ctx.school_id).all()}
    return [
        {
            "id": e.id,
            "academic_year_id": e.academic_year_id,
            "name": e.name,
            "exam_type_name": et_map.get(e.exam_type_id, ""),
            "grading_scale_id": e.grading_scale_id,
            "grading_scale_name": gs_map.get(e.grading_scale_id, ""),
            "start_date": e.start_date.isoformat(),
            "end_date": e.end_date.isoformat(),
            "status": e.status,
        }
        for e in rows
    ]


@router.post("", status_code=201)
def create_examination(
    payload: ExaminationIn,
    ctx: AuthContext = Depends(require_permission("exams.write")),
    db: Session = Depends(get_db),
):
    ex = Examination(school_id=ctx.school_id, **payload.model_dump(), status="scheduled")
    db.add(ex)
    db.commit()
    return {"id": ex.id, "name": ex.name}


@router.get("/{exam_id}/schedules")
def list_exam_schedules(
    exam_id: str,
    class_id: Optional[str] = None,
    ctx: AuthContext = Depends(require_permission("exams.read")),
    db: Session = Depends(get_db),
):
    q = db.query(ExamSchedule).filter(ExamSchedule.school_id == ctx.school_id, ExamSchedule.examination_id == exam_id)
    if class_id:
        q = q.filter(ExamSchedule.class_id == class_id)
    rows = q.order_by(ExamSchedule.exam_date.asc()).all()
    if ctx.role == ROLE_TEACHER:
        scope = get_teacher_scope(db, ctx.school_id, ctx.user_id)
        rows = [s for s in rows if scope.can_access_subject(s.class_id, s.subject_id)]
    cls_map = {c.id: c.name for c in db.query(SchoolClass).filter(SchoolClass.school_id == ctx.school_id).all()}
    sub_map = {s.id: s.name for s in db.query(Subject).filter(Subject.school_id == ctx.school_id).all()}
    return [
        {
            "id": s.id,
            "class_id": s.class_id,
            "class_name": cls_map.get(s.class_id, ""),
            "subject_id": s.subject_id,
            "subject_name": sub_map.get(s.subject_id, ""),
            "exam_date": s.exam_date.isoformat(),
            "start_time": s.start_time,
            "end_time": s.end_time,
            "max_marks": float(s.max_marks),
            "pass_marks": float(s.pass_marks),
        }
        for s in rows
    ]


@router.post("/{exam_id}/schedules", status_code=201)
def create_exam_schedule(
    exam_id: str,
    payload: ExamScheduleIn,
    ctx: AuthContext = Depends(require_permission("exams.write")),
    db: Session = Depends(get_db),
):
    obj = ExamSchedule(school_id=ctx.school_id, examination_id=exam_id, **payload.model_dump())
    db.add(obj)
    db.commit()
    return {"id": obj.id}


@router.get("/{exam_id}/marks")
def get_schedule_marks(
    exam_id: str,
    exam_schedule_id: str = Query(...),
    ctx: AuthContext = Depends(require_permission("exams.read")),
    db: Session = Depends(get_db),
):
    sched = db.query(ExamSchedule).filter(ExamSchedule.id == exam_schedule_id, ExamSchedule.school_id == ctx.school_id).first()
    if not sched:
        raise HTTPException(status_code=404, detail="Schedule not found")
    ex = db.query(Examination).filter(Examination.id == exam_id, Examination.school_id == ctx.school_id).first()
    if ctx.role == ROLE_TEACHER:
        assert_teacher_subject_access(
            db, ctx.school_id, ctx.user_id, sched.class_id, sched.subject_id, academic_year_id=ex.academic_year_id if ex else None
        )

    students = (
        db.query(StudentEnrollment, Student)
        .join(Student, Student.id == StudentEnrollment.student_id)
        .filter(
            StudentEnrollment.school_id == ctx.school_id,
            StudentEnrollment.academic_year_id == ex.academic_year_id,
            StudentEnrollment.class_id == sched.class_id,
            Student.deleted_at.is_(None),
        )
        .order_by(StudentEnrollment.roll_number.asc(), Student.first_name.asc())
        .all()
    )
    marks_map = {
        m.student_id: m
        for m in db.query(ExamMark)
        .filter(ExamMark.school_id == ctx.school_id, ExamMark.exam_schedule_id == exam_schedule_id)
        .all()
    }
    return [
        {
            "student_id": st.id,
            "admission_number": st.admission_number,
            "student_name": st.full_name,
            "roll_number": enr.roll_number,
            "max_marks": float(sched.max_marks),
            "pass_marks": float(sched.pass_marks),
            "marks_obtained": float(marks_map[st.id].marks_obtained) if st.id in marks_map else 0.0,
            "is_absent": marks_map[st.id].is_absent if st.id in marks_map else False,
            "status": marks_map[st.id].status if st.id in marks_map else "pending",
            "remarks": marks_map[st.id].remarks if st.id in marks_map else "",
        }
        for enr, st in students
    ]


@router.post("/{exam_id}/marks/bulk")
def save_bulk_marks(
    exam_id: str,
    payload: BulkMarksIn,
    ctx: AuthContext = Depends(require_permission("exams.marks.entry")),
    db: Session = Depends(get_db),
):
    sched = db.query(ExamSchedule).filter(ExamSchedule.id == payload.exam_schedule_id, ExamSchedule.school_id == ctx.school_id).first()
    if not sched:
        raise HTTPException(status_code=404, detail="Exam schedule not found")
    ex = db.query(Examination).filter(Examination.id == exam_id, Examination.school_id == ctx.school_id).first()
    if ctx.role == ROLE_TEACHER:
        assert_teacher_subject_access(
            db, ctx.school_id, ctx.user_id, sched.class_id, sched.subject_id, academic_year_id=ex.academic_year_id if ex else None
        )

    saved = 0
    for entry in payload.entries:
        if not entry.is_absent and (entry.marks_obtained < 0 or entry.marks_obtained > sched.max_marks):
            raise HTTPException(status_code=400, detail=f"Marks must be between 0 and {sched.max_marks}")
        existing = (
            db.query(ExamMark)
            .filter(
                ExamMark.school_id == ctx.school_id,
                ExamMark.exam_schedule_id == sched.id,
                ExamMark.student_id == entry.student_id,
            )
            .first()
        )
        if existing:
            existing.marks_obtained = Decimal("0.00") if entry.is_absent else entry.marks_obtained
            existing.is_absent = entry.is_absent
            existing.remarks = entry.remarks
            existing.status = "submitted"
            existing.entered_by_id = ctx.user_id
        else:
            db.add(
                ExamMark(
                    school_id=ctx.school_id,
                    examination_id=exam_id,
                    exam_schedule_id=sched.id,
                    student_id=entry.student_id,
                    marks_obtained=Decimal("0.00") if entry.is_absent else entry.marks_obtained,
                    is_absent=entry.is_absent,
                    remarks=entry.remarks,
                    status="submitted",
                    entered_by_id=ctx.user_id,
                )
            )
        saved += 1
    db.commit()
    return {"saved_count": saved}


@router.post("/{exam_id}/verify-marks")
def verify_exam_marks(
    exam_id: str,
    ctx: AuthContext = Depends(require_permission("exams.verify")),
    db: Session = Depends(get_db),
):
    ex = db.query(Examination).filter(Examination.id == exam_id, Examination.school_id == ctx.school_id).first()
    if not ex:
        raise HTTPException(status_code=404, detail="Examination not found")
    updated = (
        db.query(ExamMark)
        .filter(ExamMark.school_id == ctx.school_id, ExamMark.examination_id == exam_id)
        .update({"status": "verified", "verified_by_id": ctx.user_id})
    )
    ex.status = "verified"
    record_audit_log(db, action="exams.marks_verified", entity_type="examination", entity_id=exam_id, details={"verified_marks": updated}, ctx=ctx)
    db.commit()
    return {"verified_count": updated, "status": ex.status}


@router.post("/{exam_id}/process-results")
def process_exam_results(
    exam_id: str,
    publish: bool = Query(True),
    ctx: AuthContext = Depends(require_permission("exams.publish")),
    db: Session = Depends(get_db),
):
    """Computes results strictly using the school's configured GradingScale & schedule pass_marks."""
    ex = db.query(Examination).filter(Examination.id == exam_id, Examination.school_id == ctx.school_id).first()
    if not ex:
        raise HTTPException(status_code=404, detail="Examination not found")
    if not ex.grading_scale_id:
        raise HTTPException(status_code=400, detail="Examination has no configured Grading Scale. Configure grading rules first.")

    scale = db.query(GradingScale).filter(GradingScale.id == ex.grading_scale_id, GradingScale.school_id == ctx.school_id).first()
    if not scale:
        raise HTTPException(status_code=400, detail="Configured Grading Scale not found")
    bands = (
        db.query(GradingScaleBand)
        .filter(GradingScaleBand.school_id == ctx.school_id, GradingScaleBand.grading_scale_id == scale.id)
        .order_by(GradingScaleBand.min_percentage.desc())
        .all()
    )
    if not bands:
        raise HTTPException(status_code=400, detail="Grading scale has no grade bands defined")

    schedules = {
        s.id: s
        for s in db.query(ExamSchedule).filter(ExamSchedule.school_id == ctx.school_id, ExamSchedule.examination_id == exam_id).all()
    }
    marks = db.query(ExamMark).filter(ExamMark.school_id == ctx.school_id, ExamMark.examination_id == exam_id).all()
    by_student = {}
    for m in marks:
        by_student.setdefault(m.student_id, []).append(m)

    enr_map = {
        e.student_id: e
        for e in db.query(StudentEnrollment)
        .filter(StudentEnrollment.school_id == ctx.school_id, StudentEnrollment.academic_year_id == ex.academic_year_id)
        .all()
    }

    processed_objs = []
    for sid, mlist in by_student.items():
        enr = enr_map.get(sid)
        if not enr:
            continue
        total_max = Decimal("0.00")
        total_obt = Decimal("0.00")
        failed_subjects = 0
        for m in mlist:
            sc = schedules.get(m.exam_schedule_id)
            if not sc:
                continue
            total_max += sc.max_marks
            total_obt += Decimal("0.00") if m.is_absent else m.marks_obtained
            if m.is_absent or m.marks_obtained < sc.pass_marks:
                failed_subjects += 1

        pct = ((total_obt / total_max) * Decimal("100")).quantize(Decimal("0.01")) if total_max > 0 else Decimal("0.00")

        matched_grade = bands[-1].grade
        matched_gp = bands[-1].grade_point
        matched_remarks = bands[-1].remarks or ""
        for b in bands:
            if b.min_percentage <= pct <= b.max_percentage:
                matched_grade = b.grade
                matched_gp = b.grade_point
                matched_remarks = b.remarks or ""
                break

        if scale.require_all_subjects_pass:
            if failed_subjects == 0 and pct >= scale.min_pass_percentage:
                res_status = "PASS"
            elif failed_subjects == 1 and pct >= scale.min_pass_percentage:
                res_status = "COMPARTMENT"
            else:
                res_status = "FAIL"
        else:
            res_status = "PASS" if pct >= scale.min_pass_percentage else "FAIL"

        res = (
            db.query(ExamResult)
            .filter(ExamResult.school_id == ctx.school_id, ExamResult.examination_id == exam_id, ExamResult.student_id == sid)
            .first()
        )
        if not res:
            res = ExamResult(
                school_id=ctx.school_id,
                examination_id=exam_id,
                student_id=sid,
                class_id=enr.class_id,
                section_id=enr.section_id,
            )
            db.add(res)
        res.total_max_marks = total_max
        res.total_obtained_marks = total_obt
        res.percentage = pct
        res.grade = matched_grade
        res.grade_point = matched_gp
        res.result_status = res_status
        res.remarks = matched_remarks
        res.processed_at = utcnow()
        processed_objs.append(res)

    db.flush()
    # Compute class ranks
    by_class = {}
    for r in processed_objs:
        by_class.setdefault(r.class_id, []).append(r)
    for cid, rlist in by_class.items():
        rlist.sort(key=lambda x: x.percentage, reverse=True)
        for rank_idx, r in enumerate(rlist, start=1):
            r.rank_in_class = rank_idx

    if publish:
        ex.status = "published"
    record_audit_log(db, action="exams.results_processed", entity_type="examination", entity_id=exam_id, details={"processed": len(processed_objs), "published": publish}, ctx=ctx)
    db.commit()
    return {"processed_count": len(processed_objs), "status": ex.status}


@router.get("/{exam_id}/results")
def list_exam_results(
    exam_id: str,
    class_id: Optional[str] = None,
    ctx: AuthContext = Depends(require_permission("exams.read")),
    db: Session = Depends(get_db),
):
    q = (
        db.query(ExamResult, Student)
        .join(Student, Student.id == ExamResult.student_id)
        .filter(ExamResult.school_id == ctx.school_id, ExamResult.examination_id == exam_id)
    )
    if class_id:
        q = q.filter(ExamResult.class_id == class_id)
    rows = q.order_by(ExamResult.class_id.asc(), ExamResult.rank_in_class.asc()).all()
    cls_map = {c.id: c.name for c in db.query(SchoolClass).filter(SchoolClass.school_id == ctx.school_id).all()}
    sec_map = {s.id: s.name for s in db.query(Section).filter(Section.school_id == ctx.school_id).all()}
    return [
        {
            "id": r.id,
            "student_id": st.id,
            "student_name": st.full_name,
            "admission_number": st.admission_number,
            "class_name": cls_map.get(r.class_id, ""),
            "section_name": sec_map.get(r.section_id, ""),
            "total_max_marks": float(r.total_max_marks),
            "total_obtained_marks": float(r.total_obtained_marks),
            "percentage": float(r.percentage),
            "grade": r.grade,
            "grade_point": float(r.grade_point),
            "result_status": r.result_status,
            "rank_in_class": r.rank_in_class,
        }
        for r, st in rows
    ]


@router.get("/{exam_id}/report-card/{student_id}/pdf")
def download_report_card_pdf(
    exam_id: str,
    student_id: str,
    ctx: AuthContext = Depends(require_permission("exams.read")),
    db: Session = Depends(get_db),
):
    return _render_report_card_pdf_response(db, ctx.school_id, exam_id, student_id)


def _render_report_card_pdf_response(db: Session, school_id: str, exam_id: str, student_id: str) -> Response:
    ex = db.query(Examination).filter(Examination.id == exam_id, Examination.school_id == school_id).first()
    res = db.query(ExamResult).filter(ExamResult.school_id == school_id, ExamResult.examination_id == exam_id, ExamResult.student_id == student_id).first()
    st = db.query(Student).filter(Student.id == student_id, Student.school_id == school_id).first()
    if not ex or not res or not st:
        raise HTTPException(status_code=404, detail="Report card not found. Process results first.")
    school = db.query(School).filter(School.id == school_id).first()
    st_cfg = db.query(SchoolSetting).filter(SchoolSetting.school_id == school_id).first()
    ay = db.query(AcademicYear).filter(AcademicYear.id == ex.academic_year_id).first()
    cls_name = db.query(SchoolClass).filter(SchoolClass.id == res.class_id).first().name
    sec_name = db.query(Section).filter(Section.id == res.section_id).first().name if res.section_id else "-"
    enr = db.query(StudentEnrollment).filter(StudentEnrollment.school_id == school_id, StudentEnrollment.student_id == student_id, StudentEnrollment.academic_year_id == ex.academic_year_id).first()

    sub_map = {s.id: s.name for s in db.query(Subject).filter(Subject.school_id == school_id).all()}
    marks_rows = (
        db.query(ExamMark, ExamSchedule)
        .join(ExamSchedule, ExamSchedule.id == ExamMark.exam_schedule_id)
        .filter(ExamMark.school_id == school_id, ExamMark.examination_id == exam_id, ExamMark.student_id == student_id)
        .all()
    )
    subjects_data = [
        {
            "subject_name": sub_map.get(sc.subject_id, "Subject"),
            "max_marks": float(sc.max_marks),
            "pass_marks": float(sc.pass_marks),
            "marks_obtained": float(m.marks_obtained),
            "is_absent": m.is_absent,
            "subject_status": "ABSENT" if m.is_absent else ("PASS" if m.marks_obtained >= sc.pass_marks else "FAIL"),
        }
        for m, sc in marks_rows
    ]
    report_data = {
        "examination_name": ex.name,
        "academic_year": ay.name if ay else "-",
        "student_name": st.full_name,
        "admission_number": st.admission_number,
        "class_section": f"{cls_name} - {sec_name}",
        "roll_number": enr.roll_number if enr else "-",
        "parent_name": st.father_name or st.mother_name or "-",
        "dob": format_date_in(st.date_of_birth),
        "subjects": subjects_data,
        "total_obtained": float(res.total_obtained_marks),
        "total_max": float(res.total_max_marks),
        "percentage": float(res.percentage),
        "grade": res.grade,
        "result_status": res.result_status,
    }
    pdf = generate_report_card_pdf(report_data, school, st_cfg)
    return Response(content=pdf, media_type="application/pdf", headers={"Content-Disposition": f"inline; filename=ReportCard_{st.admission_number}.pdf"})


@router.get("/{exam_id}/result-sheet/excel")
def export_exam_results_excel(
    exam_id: str,
    class_id: Optional[str] = None,
    ctx: AuthContext = Depends(require_permission("exams.read")),
    db: Session = Depends(get_db),
):
    results = list_exam_results(exam_id=exam_id, class_id=class_id, ctx=ctx, db=db)
    headers = ["Rank", "Admission No", "Student Name", "Class", "Obtained", "Max Marks", "Percentage (%)", "Grade", "Result"]
    rows = [
        [r["rank_in_class"], r["admission_number"], r["student_name"], f"{r['class_name']}-{r['section_name']}", r["total_obtained_marks"], r["total_max_marks"], r["percentage"], r["grade"], r["result_status"]]
        for r in results
    ]
    xls = generate_excel_bytes("Exam Results", headers, rows)
    return Response(
        content=xls,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=exam_results.xlsx"},
    )


@router.get("/analytics/performance")
def exam_performance_analytics(
    examination_id: Optional[str] = None,
    ctx: AuthContext = Depends(require_school_context),
    db: Session = Depends(get_db),
):
    ex_id = examination_id
    if not ex_id:
        latest = db.query(Examination).filter(Examination.school_id == ctx.school_id).order_by(Examination.start_date.desc()).first()
        ex_id = latest.id if latest else None
    if not ex_id:
        return {"by_class_subject": [], "pass_fail_summary": []}

    cls_map = {c.id: c.name for c in db.query(SchoolClass).filter(SchoolClass.school_id == ctx.school_id).all()}
    sub_map = {s.id: s.name for s in db.query(Subject).filter(Subject.school_id == ctx.school_id).all()}
    marks_rows = (
        db.query(ExamMark, ExamSchedule)
        .join(ExamSchedule, ExamSchedule.id == ExamMark.exam_schedule_id)
        .filter(ExamMark.school_id == ctx.school_id, ExamMark.examination_id == ex_id, ExamMark.is_absent == False)  # noqa: E712
        .all()
    )
    agg = {}
    subjects_seen = set()
    for m, sc in marks_rows:
        cname = cls_map.get(sc.class_id, "Class")
        sname = sub_map.get(sc.subject_id, "Subject")
        subjects_seen.add(sname)
        pct = float(m.marks_obtained / sc.max_marks * 100) if sc.max_marks > 0 else 0.0
        bucket = agg.setdefault(cname, {}).setdefault(sname, [])
        bucket.append(pct)

    chart_rows = []
    for cname, smap in sorted(agg.items()):
        entry = {"class_name": cname}
        for sname, vals in smap.items():
            entry[sname] = round(sum(vals) / len(vals), 1)
        chart_rows.append(entry)

    results = db.query(ExamResult).filter(ExamResult.school_id == ctx.school_id, ExamResult.examination_id == ex_id).all()
    pf = {"PASS": 0, "COMPARTMENT": 0, "FAIL": 0}
    for r in results:
        pf[r.result_status] = pf.get(r.result_status, 0) + 1

    return {
        "subjects": sorted(list(subjects_seen)),
        "by_class_subject": chart_rows,
        "pass_fail_summary": [{"name": k, "value": v} for k, v in pf.items() if v > 0],
    }
