import json
from datetime import date
from decimal import Decimal
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.core.config import settings
from app.core.database import get_db, utcnow
from app.core.formatting import amount_to_indian_words, format_date_in
from app.core.permissions import AuthContext, require_permission, require_school_context
from app.models.academics import AcademicYear, SchoolClass, Section
from app.models.core import School, SchoolSetting
from app.models.fees import (
    FeeCategory,
    FeeConcession,
    FeePayment,
    FeeRefund,
    FeeReminder,
    FeeStructure,
    FeeStructureItem,
    SchoolExpense,
    StudentFeeAccount,
)
from app.models.operations import InAppNotification
from app.models.students import Student, StudentEnrollment, StudentParentLink
from app.services.excel_service import generate_excel_bytes
from app.services.pdf_service import generate_fee_receipt_pdf

router = APIRouter(prefix="/fees", tags=["Fees & Finance Management"])


class FeeCategoryIn(BaseModel):
    name: str
    code: str
    category_type: str = "tuition"
    description: Optional[str] = None
    is_recurring: bool = True


class FeeStructureItemIn(BaseModel):
    fee_category_id: str
    amount: Decimal = Field(gt=0)
    installment_label: str = "Annual / Term"
    due_day: int = 10


class FeeStructureIn(BaseModel):
    academic_year_id: str
    class_id: str
    name: str
    frequency: str = "quarterly"
    due_date: Optional[date] = None
    items: List[FeeStructureItemIn]


class ApplyConcessionIn(BaseModel):
    student_fee_account_id: str
    concession_type: str
    amount: Decimal = Field(gt=0)
    reason: str


class ApplyPenaltyIn(BaseModel):
    student_fee_account_id: str
    amount: Decimal = Field(gt=0)
    reason: Optional[str] = "Late fee penalty"


class CollectPaymentIn(BaseModel):
    student_fee_account_id: str
    amount: Decimal = Field(gt=0)
    late_fee_component: Decimal = Field(default=Decimal("0.00"), ge=0)
    payment_date: Optional[date] = None
    payment_mode: str = "upi"  # cash | upi | bank_transfer | online | cheque
    transaction_ref: Optional[str] = None
    idempotency_key: Optional[str] = None
    remarks: Optional[str] = None


class ProcessRefundIn(BaseModel):
    fee_payment_id: str
    amount: Decimal = Field(gt=0)
    refund_mode: str = "bank_transfer"
    transaction_ref: Optional[str] = None
    reason: str = Field(min_length=3)


class SendFeeReminderIn(BaseModel):
    student_fee_account_ids: List[str]
    channel: str = "in_app"
    message: Optional[str] = None


def _recalculate_account(acc: StudentFeeAccount) -> None:
    net_payable = (acc.total_fee or Decimal("0.00")) - (acc.concession_amount or Decimal("0.00")) + (acc.late_fee_amount or Decimal("0.00"))
    net_paid = (acc.paid_amount or Decimal("0.00")) - (acc.refunded_amount or Decimal("0.00"))
    balance = max(Decimal("0.00"), net_payable - net_paid)
    acc.balance_amount = balance
    if balance == Decimal("0.00") and net_payable > Decimal("0.00"):
        acc.status = "paid"
    elif net_paid > Decimal("0.00"):
        acc.status = "overdue" if (acc.due_date and acc.due_date < date.today()) else "partial"
    else:
        acc.status = "overdue" if (acc.due_date and acc.due_date < date.today()) else "unpaid"


def _build_receipt_payload(db: Session, school_id: str, payment_id: str) -> tuple:
    pay = db.query(FeePayment).filter(FeePayment.id == payment_id, FeePayment.school_id == school_id).first()
    if not pay:
        raise HTTPException(status_code=404, detail="Fee payment / receipt not found")
    school = db.query(School).filter(School.id == school_id).first()
    st_cfg = db.query(SchoolSetting).filter(SchoolSetting.school_id == school_id).first()
    student = db.query(Student).filter(Student.id == pay.student_id, Student.school_id == school_id).first()
    acc = db.query(StudentFeeAccount).filter(StudentFeeAccount.id == pay.student_fee_account_id).first()
    ay = db.query(AcademicYear).filter(AcademicYear.id == pay.academic_year_id).first()
    enr = (
        db.query(StudentEnrollment)
        .filter(
            StudentEnrollment.school_id == school_id,
            StudentEnrollment.student_id == student.id,
            StudentEnrollment.academic_year_id == pay.academic_year_id,
        )
        .first()
    )
    cls_name = db.query(SchoolClass).filter(SchoolClass.id == enr.class_id).first().name if enr else "-"
    sec_name = db.query(Section).filter(Section.id == enr.section_id).first().name if enr else "-"

    breakdown = []
    if pay.fee_breakdown_json:
        try:
            breakdown = json.loads(pay.fee_breakdown_json)
        except Exception:
            breakdown = []
    if not breakdown and acc and acc.fee_structure_id:
        items = (
            db.query(FeeStructureItem, FeeCategory)
            .join(FeeCategory, FeeCategory.id == FeeStructureItem.fee_category_id)
            .filter(FeeStructureItem.fee_structure_id == acc.fee_structure_id)
            .all()
        )
        if items and acc.total_fee and acc.total_fee > 0:
            ratio = pay.amount / acc.total_fee
            for item, cat in items:
                breakdown.append({
                    "label": f"{cat.name} ({item.installment_label})",
                    "amount": float((item.amount * ratio).quantize(Decimal("0.01"))),
                })
    if not breakdown:
        breakdown = [{"label": "School Academic & Tuition Fees", "amount": float(pay.amount)}]

    data = {
        "payment_id": pay.id,
        "receipt_number": pay.receipt_number,
        "payment_date": pay.payment_date.isoformat(),
        "payment_date_display": format_date_in(pay.payment_date),
        "academic_year": ay.name if ay else "-",
        "student_id": student.id,
        "student_name": student.full_name,
        "admission_number": student.admission_number,
        "class_section": f"{cls_name} - {sec_name}",
        "roll_number": enr.roll_number if enr else "-",
        "parent_name": student.father_name or student.mother_name or student.guardian_name or "-",
        "parent_phone": student.father_phone or student.mother_phone or student.guardian_phone or "-",
        "amount": float(pay.amount),
        "amount_in_words": amount_to_indian_words(pay.amount),
        "late_fee_component": float(pay.late_fee_component or 0),
        "payment_mode": pay.payment_mode,
        "transaction_ref": pay.transaction_ref,
        "remarks": pay.remarks,
        "status": pay.status,
        "breakdown": breakdown,
        "total_fee": float(acc.total_fee) if acc else float(pay.amount),
        "concession_amount": float(acc.concession_amount) if acc else 0.0,
        "cumulative_paid": float((acc.paid_amount - acc.refunded_amount)) if acc else float(pay.amount),
        "balance_amount": float(acc.balance_amount) if acc else 0.0,
        "school": {
            "id": school.id,
            "name": school.name,
            "tagline": school.tagline,
            "board_type": school.board_type,
            "affiliation_no": school.affiliation_no,
            "udise_code": school.udise_code,
            "address": ", ".join([p for p in [school.address, school.city, school.state, school.pincode] if p]),
            "phone": school.phone,
            "email": school.email,
            "website": school.website,
            "logo_url": f"/api/v1/settings/public-logo/{school.id}" if school.logo_key else None,
            "signature_url": f"/api/v1/settings/public-signature/{school.id}" if school.signature_key else None,
            "receipt_footer": st_cfg.receipt_footer if st_cfg else "",
            "show_powered_by": st_cfg.receipt_show_powered_by if st_cfg else True,
        },
    }
    return data, school, st_cfg


# ---- Fee Categories ----
@router.get("/categories")
def list_fee_categories(
    ctx: AuthContext = Depends(require_permission("fees.read")),
    db: Session = Depends(get_db),
):
    rows = db.query(FeeCategory).filter(FeeCategory.school_id == ctx.school_id).order_by(FeeCategory.name.asc()).all()
    return [
        {
            "id": c.id,
            "name": c.name,
            "code": c.code,
            "category_type": c.category_type,
            "description": c.description,
            "is_recurring": c.is_recurring,
        }
        for c in rows
    ]


@router.post("/categories", status_code=201)
def create_fee_category(
    payload: FeeCategoryIn,
    ctx: AuthContext = Depends(require_permission("fees.write")),
    db: Session = Depends(get_db),
):
    cat = FeeCategory(school_id=ctx.school_id, **payload.model_dump())
    db.add(cat)
    db.commit()
    return {"id": cat.id, "name": cat.name}


# ---- Fee Structures ----
@router.get("/structures")
def list_fee_structures(
    academic_year_id: Optional[str] = None,
    class_id: Optional[str] = None,
    ctx: AuthContext = Depends(require_permission("fees.read")),
    db: Session = Depends(get_db),
):
    q = db.query(FeeStructure).filter(FeeStructure.school_id == ctx.school_id)
    if academic_year_id:
        q = q.filter(FeeStructure.academic_year_id == academic_year_id)
    if class_id:
        q = q.filter(FeeStructure.class_id == class_id)
    structs = q.order_by(FeeStructure.created_at.desc()).all()
    cls_map = {c.id: c.name for c in db.query(SchoolClass).filter(SchoolClass.school_id == ctx.school_id).all()}
    cat_map = {c.id: c.name for c in db.query(FeeCategory).filter(FeeCategory.school_id == ctx.school_id).all()}
    items = db.query(FeeStructureItem).filter(FeeStructureItem.school_id == ctx.school_id).all()
    items_by_fs = {}
    for it in items:
        items_by_fs.setdefault(it.fee_structure_id, []).append({
            "id": it.id,
            "fee_category_id": it.fee_category_id,
            "category_name": cat_map.get(it.fee_category_id, ""),
            "amount": float(it.amount),
            "installment_label": it.installment_label,
            "due_day": it.due_day,
        })
    return [
        {
            "id": fs.id,
            "academic_year_id": fs.academic_year_id,
            "class_id": fs.class_id,
            "class_name": cls_map.get(fs.class_id, ""),
            "name": fs.name,
            "frequency": fs.frequency,
            "total_amount": float(fs.total_amount),
            "due_date": fs.due_date.isoformat() if fs.due_date else None,
            "is_active": fs.is_active,
            "items": items_by_fs.get(fs.id, []),
        }
        for fs in structs
    ]


@router.post("/structures", status_code=201)
def create_fee_structure(
    payload: FeeStructureIn,
    ctx: AuthContext = Depends(require_permission("fees.write")),
    db: Session = Depends(get_db),
):
    total = sum((it.amount for it in payload.items), Decimal("0.00"))
    fs = FeeStructure(
        school_id=ctx.school_id,
        academic_year_id=payload.academic_year_id,
        class_id=payload.class_id,
        name=payload.name,
        frequency=payload.frequency,
        total_amount=total,
        due_date=payload.due_date,
        is_active=True,
    )
    db.add(fs)
    db.flush()
    for it in payload.items:
        db.add(FeeStructureItem(school_id=ctx.school_id, fee_structure_id=fs.id, **it.model_dump()))
    record_audit_log(db, action="fees.structure_created", entity_type="fee_structure", entity_id=fs.id, details={"name": fs.name, "total": str(total)}, ctx=ctx)
    db.commit()
    return {"id": fs.id, "total_amount": float(total)}


@router.post("/structures/{structure_id}/assign-class")
def assign_structure_to_class(
    structure_id: str,
    ctx: AuthContext = Depends(require_permission("fees.write")),
    db: Session = Depends(get_db),
):
    fs = db.query(FeeStructure).filter(FeeStructure.id == structure_id, FeeStructure.school_id == ctx.school_id).first()
    if not fs:
        raise HTTPException(status_code=404, detail="Fee structure not found")
    enrollments = (
        db.query(StudentEnrollment)
        .filter(
            StudentEnrollment.school_id == ctx.school_id,
            StudentEnrollment.academic_year_id == fs.academic_year_id,
            StudentEnrollment.class_id == fs.class_id,
        )
        .all()
    )
    assigned = 0
    for enr in enrollments:
        acc = (
            db.query(StudentFeeAccount)
            .filter(
                StudentFeeAccount.school_id == ctx.school_id,
                StudentFeeAccount.student_id == enr.student_id,
                StudentFeeAccount.academic_year_id == fs.academic_year_id,
            )
            .first()
        )
        if not acc:
            acc = StudentFeeAccount(
                school_id=ctx.school_id,
                academic_year_id=fs.academic_year_id,
                student_id=enr.student_id,
                fee_structure_id=fs.id,
                total_fee=fs.total_amount,
                due_date=fs.due_date,
            )
            _recalculate_account(acc)
            db.add(acc)
            assigned += 1
    db.commit()
    return {"assigned_count": assigned}


# ---- Student Fee Accounts & Defaulters ----
@router.get("/accounts")
def list_fee_accounts(
    search: Optional[str] = None,
    class_id: Optional[str] = None,
    status_filter: Optional[str] = None,
    academic_year_id: Optional[str] = None,
    ctx: AuthContext = Depends(require_permission("fees.read")),
    db: Session = Depends(get_db),
):
    ay_id = academic_year_id
    if not ay_id:
        ay = db.query(AcademicYear).filter(AcademicYear.school_id == ctx.school_id, AcademicYear.is_current == True).first()  # noqa: E712
        ay_id = ay.id if ay else None

    q = (
        db.query(StudentFeeAccount, Student)
        .join(Student, Student.id == StudentFeeAccount.student_id)
        .filter(StudentFeeAccount.school_id == ctx.school_id, Student.deleted_at.is_(None))
    )
    if ay_id:
        q = q.filter(StudentFeeAccount.academic_year_id == ay_id)
    if status_filter and status_filter != "all":
        q = q.filter(StudentFeeAccount.status == status_filter)
    if search:
        like = f"%{search.strip()}%"
        q = q.filter(
            (Student.first_name.ilike(like))
            | (Student.last_name.ilike(like))
            | (Student.admission_number.ilike(like))
        )

    rows = q.all()
    enr_map = {}
    if ay_id:
        for e in db.query(StudentEnrollment).filter(StudentEnrollment.school_id == ctx.school_id, StudentEnrollment.academic_year_id == ay_id).all():
            enr_map[e.student_id] = e
    cls_map = {c.id: c.name for c in db.query(SchoolClass).filter(SchoolClass.school_id == ctx.school_id).all()}
    sec_map = {s.id: s.name for s in db.query(Section).filter(Section.school_id == ctx.school_id).all()}

    out = []
    today = date.today()
    for acc, st in rows:
        enr = enr_map.get(st.id)
        if class_id and (not enr or enr.class_id != class_id):
            continue
        days_overdue = 0
        if acc.balance_amount > 0 and acc.due_date and acc.due_date < today:
            days_overdue = (today - acc.due_date).days
        out.append({
            "id": acc.id,
            "student_id": st.id,
            "student_name": st.full_name,
            "admission_number": st.admission_number,
            "class_id": enr.class_id if enr else None,
            "class_name": cls_map.get(enr.class_id, "-") if enr else "-",
            "section_name": sec_map.get(enr.section_id, "-") if enr else "-",
            "parent_name": st.father_name or st.guardian_name or "-",
            "parent_phone": st.father_phone or st.guardian_phone or "-",
            "total_fee": float(acc.total_fee),
            "concession_amount": float(acc.concession_amount),
            "late_fee_amount": float(acc.late_fee_amount),
            "paid_amount": float(acc.paid_amount - acc.refunded_amount),
            "balance_amount": float(acc.balance_amount),
            "due_date": acc.due_date.isoformat() if acc.due_date else None,
            "due_date_display": format_date_in(acc.due_date),
            "days_overdue": days_overdue,
            "status": acc.status,
        })
    return sorted(out, key=lambda x: (-x["balance_amount"], x["student_name"]))


@router.get("/defaulters")
def list_defaulters(
    class_id: Optional[str] = None,
    academic_year_id: Optional[str] = None,
    export: Optional[str] = Query(None),
    ctx: AuthContext = Depends(require_permission("fees.read")),
    db: Session = Depends(get_db),
):
    accounts = list_fee_accounts(
        search=None, class_id=class_id, status_filter=None, academic_year_id=academic_year_id, ctx=ctx, db=db
    )
    defaulters = [a for a in accounts if a["balance_amount"] > 0]
    defaulters.sort(key=lambda x: (-x["days_overdue"], -x["balance_amount"]))

    if export == "excel":
        headers = ["Student Name", "Admission No", "Class", "Parent Contact", "Total Fee (INR)", "Paid (INR)", "Outstanding (INR)", "Due Date", "Days Overdue"]
        rows = [
            [d["student_name"], d["admission_number"], f"{d['class_name']}-{d['section_name']}", d["parent_phone"], d["total_fee"], d["paid_amount"], d["balance_amount"], d["due_date_display"], d["days_overdue"]]
            for d in defaulters
        ]
        xls = generate_excel_bytes("Fee Defaulters", headers, rows)
        return Response(
            content=xls,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": "attachment; filename=fee_defaulters.xlsx"},
        )
    return defaulters


# ---- Concessions & Penalties ----
@router.post("/concessions", status_code=201)
def apply_concession(
    payload: ApplyConcessionIn,
    ctx: AuthContext = Depends(require_permission("fees.concession")),
    db: Session = Depends(get_db),
):
    acc = db.query(StudentFeeAccount).filter(
        StudentFeeAccount.id == payload.student_fee_account_id,
        StudentFeeAccount.school_id == ctx.school_id,
    ).first()
    if not acc:
        raise HTTPException(status_code=404, detail="Student fee account not found")
    if payload.amount > acc.balance_amount:
        raise HTTPException(status_code=400, detail="Concession cannot exceed remaining outstanding balance")

    conc = FeeConcession(
        school_id=ctx.school_id,
        student_fee_account_id=acc.id,
        student_id=acc.student_id,
        concession_type=payload.concession_type,
        amount=payload.amount,
        reason=payload.reason,
        approved_by_id=ctx.user_id,
        status="approved",
    )
    db.add(conc)
    acc.concession_amount = (acc.concession_amount or Decimal("0.00")) + payload.amount
    _recalculate_account(acc)
    record_audit_log(
        db,
        action="fees.concession_applied",
        entity_type="student_fee_account",
        entity_id=acc.id,
        details={"type": payload.concession_type, "amount": str(payload.amount)},
        ctx=ctx,
    )
    db.commit()
    return {"id": conc.id, "new_balance": float(acc.balance_amount)}


@router.post("/penalties", status_code=201)
def apply_late_penalty(
    payload: ApplyPenaltyIn,
    ctx: AuthContext = Depends(require_permission("fees.write")),
    db: Session = Depends(get_db),
):
    acc = db.query(StudentFeeAccount).filter(
        StudentFeeAccount.id == payload.student_fee_account_id,
        StudentFeeAccount.school_id == ctx.school_id,
    ).first()
    if not acc:
        raise HTTPException(status_code=404, detail="Fee account not found")
    acc.late_fee_amount = (acc.late_fee_amount or Decimal("0.00")) + payload.amount
    _recalculate_account(acc)
    record_audit_log(db, action="fees.penalty_applied", entity_type="student_fee_account", entity_id=acc.id, details={"amount": str(payload.amount), "reason": payload.reason}, ctx=ctx)
    db.commit()
    return {"new_balance": float(acc.balance_amount), "late_fee_amount": float(acc.late_fee_amount)}


# ---- Atomic Fee Collection (Prevent Duplicate Payments & Receipts) ----
@router.post("/payments", status_code=201)
def collect_fee_payment(
    payload: CollectPaymentIn,
    ctx: AuthContext = Depends(require_permission("fees.collect")),
    db: Session = Depends(get_db),
):
    valid_modes = {"cash", "upi", "bank_transfer", "online", "cheque"}
    if payload.payment_mode not in valid_modes:
        raise HTTPException(status_code=400, detail=f"Invalid payment_mode. Choose from {valid_modes}")

    if payload.idempotency_key:
        dup = (
            db.query(FeePayment)
            .filter(FeePayment.school_id == ctx.school_id, FeePayment.idempotency_key == payload.idempotency_key)
            .first()
        )
        if dup:
            receipt_data, _, _ = _build_receipt_payload(db, ctx.school_id, dup.id)
            return {"duplicate_prevented": True, "receipt": receipt_data}

    acc_q = db.query(StudentFeeAccount).filter(
        StudentFeeAccount.id == payload.student_fee_account_id,
        StudentFeeAccount.school_id == ctx.school_id,
    )
    if settings.is_postgres:
        acc_q = acc_q.with_for_update()
    acc = acc_q.first()
    if not acc:
        raise HTTPException(status_code=404, detail="Student fee account not found")

    if payload.late_fee_component > 0:
        acc.late_fee_amount = (acc.late_fee_amount or Decimal("0.00")) + payload.late_fee_component
        _recalculate_account(acc)

    if payload.amount > acc.balance_amount:
        raise HTTPException(
            status_code=400,
            detail=f"Payment amount (₹{payload.amount}) exceeds outstanding balance (₹{acc.balance_amount})",
        )

    st_cfg_q = db.query(SchoolSetting).filter(SchoolSetting.school_id == ctx.school_id)
    if settings.is_postgres:
        st_cfg_q = st_cfg_q.with_for_update()
    st_cfg = st_cfg_q.first()
    if not st_cfg:
        st_cfg = SchoolSetting(school_id=ctx.school_id)
        db.add(st_cfg)
        db.flush()

    seq = st_cfg.receipt_next_seq or 1001
    prefix = (st_cfg.receipt_prefix or "RCPT/").strip()
    if not prefix.endswith("/") and not prefix.endswith("-"):
        prefix = prefix + "-"
    receipt_number = f"{prefix}{seq:05d}"
    st_cfg.receipt_next_seq = seq + 1

    pay = FeePayment(
        school_id=ctx.school_id,
        student_fee_account_id=acc.id,
        student_id=acc.student_id,
        academic_year_id=acc.academic_year_id,
        receipt_number=receipt_number,
        idempotency_key=payload.idempotency_key,
        payment_date=payload.payment_date or date.today(),
        amount=payload.amount,
        late_fee_component=payload.late_fee_component,
        payment_mode=payload.payment_mode,
        transaction_ref=payload.transaction_ref,
        remarks=payload.remarks,
        collected_by_id=ctx.user_id,
        status="completed",
    )
    db.add(pay)
    db.flush()

    acc.paid_amount = (acc.paid_amount or Decimal("0.00")) + payload.amount
    _recalculate_account(acc)

    record_audit_log(
        db,
        action="fees.payment_collected",
        entity_type="fee_payment",
        entity_id=pay.id,
        details={
            "receipt_number": receipt_number,
            "student_id": acc.student_id,
            "amount": str(payload.amount),
            "mode": payload.payment_mode,
            "remaining_balance": str(acc.balance_amount),
        },
        ctx=ctx,
    )
    db.commit()
    receipt_data, _, _ = _build_receipt_payload(db, ctx.school_id, pay.id)
    return {"duplicate_prevented": False, "receipt": receipt_data}


@router.get("/payments")
def list_payments(
    search: Optional[str] = None,
    payment_mode: Optional[str] = None,
    date_from: Optional[date] = None,
    date_to: Optional[date] = None,
    ctx: AuthContext = Depends(require_permission("fees.read")),
    db: Session = Depends(get_db),
):
    q = (
        db.query(FeePayment, Student)
        .join(Student, Student.id == FeePayment.student_id)
        .filter(FeePayment.school_id == ctx.school_id)
    )
    if payment_mode and payment_mode != "all":
        q = q.filter(FeePayment.payment_mode == payment_mode)
    if date_from:
        q = q.filter(FeePayment.payment_date >= date_from)
    if date_to:
        q = q.filter(FeePayment.payment_date <= date_to)
    if search:
        like = f"%{search.strip()}%"
        q = q.filter(
            (FeePayment.receipt_number.ilike(like))
            | (Student.first_name.ilike(like))
            | (Student.admission_number.ilike(like))
            | (FeePayment.transaction_ref.ilike(like))
        )
    rows = q.order_by(FeePayment.payment_date.desc(), FeePayment.created_at.desc()).limit(250).all()
    return [
        {
            "id": p.id,
            "receipt_number": p.receipt_number,
            "student_id": st.id,
            "student_name": st.full_name,
            "admission_number": st.admission_number,
            "payment_date": p.payment_date.isoformat(),
            "payment_date_display": format_date_in(p.payment_date),
            "amount": float(p.amount),
            "payment_mode": p.payment_mode,
            "transaction_ref": p.transaction_ref,
            "status": p.status,
            "remarks": p.remarks,
        }
        for p, st in rows
    ]


# ---- Branded Fee Receipt JSON & PDF ----
@router.get("/receipts/{payment_id}")
def get_fee_receipt(
    payment_id: str,
    ctx: AuthContext = Depends(require_permission("fees.read")),
    db: Session = Depends(get_db),
):
    receipt_data, _, _ = _build_receipt_payload(db, ctx.school_id, payment_id)
    return receipt_data


@router.get("/receipts/{payment_id}/pdf")
def download_fee_receipt_pdf(
    payment_id: str,
    ctx: AuthContext = Depends(require_permission("fees.read")),
    db: Session = Depends(get_db),
):
    receipt_data, school, st_cfg = _build_receipt_payload(db, ctx.school_id, payment_id)
    pdf_bytes = generate_fee_receipt_pdf(receipt_data, school, st_cfg)
    safe_rcpt = receipt_data["receipt_number"].replace("/", "_")
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f"inline; filename=Receipt_{safe_rcpt}.pdf"},
    )


# ---- Refunds & Reversals (Immutable Ledger) ----
@router.get("/refunds")
def list_refunds(
    ctx: AuthContext = Depends(require_permission("fees.read")),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(FeeRefund, Student, FeePayment)
        .join(Student, Student.id == FeeRefund.student_id)
        .join(FeePayment, FeePayment.id == FeeRefund.fee_payment_id)
        .filter(FeeRefund.school_id == ctx.school_id)
        .order_by(FeeRefund.refund_date.desc())
        .all()
    )
    return [
        {
            "id": r.id,
            "refund_number": r.refund_number,
            "receipt_number": p.receipt_number,
            "student_name": st.full_name,
            "admission_number": st.admission_number,
            "refund_date": r.refund_date.isoformat(),
            "amount": float(r.amount),
            "refund_mode": r.refund_mode,
            "transaction_ref": r.transaction_ref,
            "reason": r.reason,
        }
        for r, st, p in rows
    ]


@router.post("/refunds", status_code=201)
def process_refund(
    payload: ProcessRefundIn,
    ctx: AuthContext = Depends(require_permission("fees.refund")),
    db: Session = Depends(get_db),
):
    pay = db.query(FeePayment).filter(FeePayment.id == payload.fee_payment_id, FeePayment.school_id == ctx.school_id).first()
    if not pay:
        raise HTTPException(status_code=404, detail="Original fee payment not found")

    already_refunded = (
        db.query(func.coalesce(func.sum(FeeRefund.amount), 0))
        .filter(FeeRefund.school_id == ctx.school_id, FeeRefund.fee_payment_id == pay.id)
        .scalar()
        or Decimal("0.00")
    )
    refundable = pay.amount - Decimal(str(already_refunded))
    if payload.amount > refundable:
        raise HTTPException(status_code=400, detail=f"Refund amount exceeds remaining refundable balance (₹{refundable})")

    cnt = db.query(FeeRefund).filter(FeeRefund.school_id == ctx.school_id).count()
    refund_no = f"RFND-{date.today().year}-{cnt + 1001:04d}"

    refund = FeeRefund(
        school_id=ctx.school_id,
        fee_payment_id=pay.id,
        student_fee_account_id=pay.student_fee_account_id,
        student_id=pay.student_id,
        refund_number=refund_no,
        refund_date=date.today(),
        amount=payload.amount,
        refund_mode=payload.refund_mode,
        transaction_ref=payload.transaction_ref,
        reason=payload.reason,
        processed_by_id=ctx.user_id,
    )
    db.add(refund)

    new_refunded_total = Decimal(str(already_refunded)) + payload.amount
    pay.status = "refunded" if new_refunded_total >= pay.amount else "partially_refunded"

    acc = db.query(StudentFeeAccount).filter(StudentFeeAccount.id == pay.student_fee_account_id).first()
    if acc:
        acc.refunded_amount = (acc.refunded_amount or Decimal("0.00")) + payload.amount
        _recalculate_account(acc)

    record_audit_log(
        db,
        action="fees.refund_processed",
        entity_type="fee_refund",
        entity_id=pay.id,
        details={"refund_number": refund_no, "amount": str(payload.amount), "reason": payload.reason},
        ctx=ctx,
    )
    db.commit()
    return {"id": refund.id, "refund_number": refund_no, "payment_status": pay.status, "account_balance": float(acc.balance_amount) if acc else 0}


@router.post("/reminders", status_code=201)
def send_fee_reminders(
    payload: SendFeeReminderIn,
    ctx: AuthContext = Depends(require_permission("fees.write")),
    db: Session = Depends(get_db),
):
    sent = 0
    for acc_id in payload.student_fee_account_ids:
        acc = db.query(StudentFeeAccount).filter(StudentFeeAccount.id == acc_id, StudentFeeAccount.school_id == ctx.school_id).first()
        if not acc or acc.balance_amount <= 0:
            continue
        st = db.query(Student).filter(Student.id == acc.student_id).first()
        msg = payload.message or f"Dear Parent, fee balance of ₹{acc.balance_amount:.2f} for {st.full_name} ({st.admission_number}) is due by {format_date_in(acc.due_date)}."
        status_str = "delivered_in_app" if payload.channel == "in_app" else "not_configured_external"
        db.add(
            FeeReminder(
                school_id=ctx.school_id,
                student_id=acc.student_id,
                student_fee_account_id=acc.id,
                channel=payload.channel,
                message=msg,
                delivery_status=status_str,
                sent_by_id=ctx.user_id,
                sent_at=utcnow(),
            )
        )
        links = db.query(StudentParentLink).filter(StudentParentLink.school_id == ctx.school_id, StudentParentLink.student_id == acc.student_id).all()
        for lnk in links:
            db.add(
                InAppNotification(
                    school_id=ctx.school_id,
                    user_id=lnk.parent_user_id,
                    title="Fee Payment Reminder",
                    message=msg,
                    category="fees",
                    link_path="/parent-portal",
                )
            )
        sent += 1
    db.commit()
    return {"reminders_logged": sent, "channel": payload.channel}


# ---- Real Database-Driven Fee Analytics ----
@router.get("/analytics")
def get_fee_analytics(
    academic_year_id: Optional[str] = None,
    period_mode: str = Query("academic_year"),  # academic_year (Apr-Mar) | calendar_year (Jan-Dec)
    ctx: AuthContext = Depends(require_school_context),
    db: Session = Depends(get_db),
):
    if not (ctx.has_permission("fees.read") or ctx.has_permission("fees.summary")):
        raise HTTPException(status_code=403, detail="Missing required permission: fees.summary or fees.read")
    ay_id = academic_year_id
    if not ay_id:
        ay = db.query(AcademicYear).filter(AcademicYear.school_id == ctx.school_id, AcademicYear.is_current == True).first()  # noqa: E712
        ay_id = ay.id if ay else None

    acc_q = db.query(StudentFeeAccount).filter(StudentFeeAccount.school_id == ctx.school_id)
    pay_q = db.query(FeePayment).filter(FeePayment.school_id == ctx.school_id)
    if ay_id:
        acc_q = acc_q.filter(StudentFeeAccount.academic_year_id == ay_id)
        pay_q = pay_q.filter(FeePayment.academic_year_id == ay_id)

    accounts = acc_q.all()
    payments = pay_q.all()

    total_expected = sum(((a.total_fee - a.concession_amount + a.late_fee_amount) for a in accounts), Decimal("0.00"))
    total_collected = sum(((a.paid_amount - a.refunded_amount) for a in accounts), Decimal("0.00"))
    total_outstanding = sum((a.balance_amount for a in accounts), Decimal("0.00"))
    collection_pct = round(float(total_collected / total_expected * 100), 1) if total_expected > 0 else 0.0

    today = date.today()
    today_collection = sum((p.amount for p in payments if p.payment_date == today and p.status != "refunded"), Decimal("0.00"))
    this_month_collection = sum(
        (p.amount for p in payments if p.payment_date.year == today.year and p.payment_date.month == today.month and p.status != "refunded"),
        Decimal("0.00"),
    )

    # Monthly series (Apr-Mar or Jan-Dec)
    month_labels = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    month_order = [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3] if period_mode == "academic_year" else list(range(1, 13))
    monthly_collected_map = {m: Decimal("0.00") for m in range(1, 13)}
    for p in payments:
        if p.status != "refunded":
            monthly_collected_map[p.payment_date.month] += p.amount

    avg_monthly_due = (total_expected / Decimal("12")).quantize(Decimal("0.01")) if total_expected > 0 else Decimal("0.00")
    running_due = total_expected
    monthly_series = []
    for m in month_order:
        col = monthly_collected_map[m]
        running_due = max(Decimal("0.00"), running_due - col)
        monthly_series.append({
            "month": month_labels[m - 1],
            "collected": float(col),
            "due": float(avg_monthly_due),
            "outstanding_trend": float(running_due),
        })

    # Class-wise collection
    enr_map = {}
    if ay_id:
        for e in db.query(StudentEnrollment).filter(StudentEnrollment.school_id == ctx.school_id, StudentEnrollment.academic_year_id == ay_id).all():
            enr_map[e.student_id] = e.class_id
    classes = db.query(SchoolClass).filter(SchoolClass.school_id == ctx.school_id, SchoolClass.deleted_at.is_(None)).order_by(SchoolClass.display_order.asc()).all()
    cls_totals = {c.id: {"class_name": c.name, "collected": Decimal("0.00"), "outstanding": Decimal("0.00"), "expected": Decimal("0.00")} for c in classes}
    for a in accounts:
        cid = enr_map.get(a.student_id)
        if cid in cls_totals:
            cls_totals[cid]["expected"] += (a.total_fee - a.concession_amount + a.late_fee_amount)
            cls_totals[cid]["collected"] += (a.paid_amount - a.refunded_amount)
            cls_totals[cid]["outstanding"] += a.balance_amount

    class_wise = [
        {
            "class_name": v["class_name"],
            "collected": float(v["collected"]),
            "outstanding": float(v["outstanding"]),
            "expected": float(v["expected"]),
        }
        for v in cls_totals.values()
        if v["expected"] > 0 or v["collected"] > 0
    ]

    # Payment Mode Distribution
    mode_labels = {"cash": "Cash", "upi": "UPI", "bank_transfer": "Bank Transfer", "online": "Online Gateway", "cheque": "Cheque"}
    mode_sums = {k: Decimal("0.00") for k in mode_labels}
    for p in payments:
        if p.status != "refunded":
            mode_sums[p.payment_mode] = mode_sums.get(p.payment_mode, Decimal("0.00")) + p.amount
    payment_modes = [
        {"name": mode_labels[k], "value": float(v)}
        for k, v in mode_sums.items()
        if v > 0
    ]

    return {
        "summary": {
            "total_expected": float(total_expected),
            "total_collected": float(total_collected),
            "total_outstanding": float(total_outstanding),
            "collection_percentage": collection_pct,
            "today_collection": float(today_collection),
            "this_month_collection": float(this_month_collection),
        },
        "collection_vs_outstanding": [
            {"name": "Collected", "value": float(total_collected)},
            {"name": "Outstanding", "value": float(total_outstanding)},
        ],
        "monthly_collection": monthly_series,
        "class_wise_collection": class_wise,
        "payment_mode_distribution": payment_modes,
    }


# ==================== SCHOOL EXPENSE MANAGEMENT (Accountant / School Admin) ====================

class SchoolExpenseIn(BaseModel):
    academic_year_id: Optional[str] = None
    expense_date: date
    category: str = Field(min_length=2, max_length=60)
    title: str = Field(min_length=2, max_length=200)
    vendor_name: Optional[str] = None
    amount: Decimal = Field(gt=0)
    payment_mode: str = "bank_transfer"
    reference_no: Optional[str] = None
    remarks: Optional[str] = None


@router.get("/expenses")
def list_expenses(
    category: Optional[str] = None,
    academic_year_id: Optional[str] = None,
    ctx: AuthContext = Depends(require_permission("fees.expenses")),
    db: Session = Depends(get_db),
):
    q = db.query(SchoolExpense).filter(
        SchoolExpense.school_id == ctx.school_id,
        SchoolExpense.status != "cancelled",
    )
    if category:
        q = q.filter(SchoolExpense.category == category)
    if academic_year_id:
        q = q.filter(SchoolExpense.academic_year_id == academic_year_id)
    rows = q.order_by(SchoolExpense.expense_date.desc(), SchoolExpense.created_at.desc()).all()
    total_amount = sum((r.amount for r in rows), Decimal("0.00"))
    today = date.today()
    this_month_amount = sum(
        (r.amount for r in rows if r.expense_date.year == today.year and r.expense_date.month == today.month),
        Decimal("0.00"),
    )
    by_cat = {}
    for r in rows:
        by_cat[r.category] = by_cat.get(r.category, Decimal("0.00")) + r.amount
    return {
        "total_amount": float(total_amount),
        "this_month_amount": float(this_month_amount),
        "by_category": [{"name": k, "value": float(v)} for k, v in sorted(by_cat.items())],
        "items": [
            {
                "id": r.id,
                "expense_date": r.expense_date.isoformat(),
                "expense_date_display": format_date_in(r.expense_date),
                "category": r.category,
                "title": r.title,
                "vendor_name": r.vendor_name or "-",
                "amount": float(r.amount),
                "payment_mode": r.payment_mode,
                "reference_no": r.reference_no or "-",
                "remarks": r.remarks or "",
                "status": r.status,
            }
            for r in rows
        ],
    }


@router.post("/expenses", status_code=201)
def create_expense(
    payload: SchoolExpenseIn,
    ctx: AuthContext = Depends(require_permission("fees.expenses")),
    db: Session = Depends(get_db),
):
    ay_id = payload.academic_year_id
    if not ay_id:
        ay = db.query(AcademicYear).filter(AcademicYear.school_id == ctx.school_id, AcademicYear.is_current == True).first()  # noqa: E712
        ay_id = ay.id if ay else None
    obj = SchoolExpense(
        school_id=ctx.school_id,
        academic_year_id=ay_id,
        expense_date=payload.expense_date,
        category=payload.category.strip(),
        title=payload.title.strip(),
        vendor_name=payload.vendor_name.strip() if payload.vendor_name else None,
        amount=payload.amount,
        payment_mode=payload.payment_mode,
        reference_no=payload.reference_no.strip() if payload.reference_no else None,
        remarks=payload.remarks,
        recorded_by_id=ctx.user_id,
    )
    db.add(obj)
    record_audit_log(
        db,
        action="fees.expense_recorded",
        entity_type="school_expense",
        details={"title": obj.title, "category": obj.category, "amount": float(obj.amount)},
        ctx=ctx,
    )
    db.commit()
    return {"id": obj.id, "title": obj.title, "amount": float(obj.amount)}


@router.delete("/expenses/{expense_id}")
def cancel_expense(
    expense_id: str,
    ctx: AuthContext = Depends(require_permission("fees.expenses")),
    db: Session = Depends(get_db),
):
    obj = db.query(SchoolExpense).filter(SchoolExpense.id == expense_id, SchoolExpense.school_id == ctx.school_id).first()
    if not obj:
        raise HTTPException(status_code=404, detail="Expense record not found")
    obj.status = "cancelled"
    record_audit_log(
        db,
        action="fees.expense_cancelled",
        entity_type="school_expense",
        entity_id=obj.id,
        details={"title": obj.title, "amount": float(obj.amount)},
        ctx=ctx,
    )
    db.commit()
    return {"cancelled": True}

