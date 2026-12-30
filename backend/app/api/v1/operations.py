import json
from datetime import date
from decimal import Decimal
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.core.database import get_db, utcnow
from app.core.formatting import format_date_in, format_inr
from app.core.permissions import (
    ROLE_TEACHER,
    AuthContext,
    require_permission,
    require_school_context,
)
from app.services.teacher_scope import get_teacher_scope
from app.models.academics import Classroom, SchoolClass, Section, Subject
from app.models.core import School, User, UserSchoolMembership
from app.models.operations import (
    Announcement,
    AssetAllocation,
    AssetCategory,
    Book,
    BookCategory,
    BookIssue,
    Circular,
    CommunicationIntegrationConfig,
    Department,
    Designation,
    Driver,
    InAppNotification,
    MaintenanceRecord,
    NotificationLog,
    PayrollRun,
    Payslip,
    PeriodConfig,
    PurchaseRecord,
    RouteStop,
    SalaryStructure,
    SchoolAsset,
    StaffProfile,
    StationeryItem,
    StudentTransportAllocation,
    TimetableApproval,
    TimetableEntry,
    TransportRoute,
    Vehicle,
    VehicleDocument,
)
from app.models.students import Student
from app.services.pdf_service import generate_simple_document_pdf

router = APIRouter(tags=["Timetable, Communication, Library, Transport, HR & Inventory"])


# ==================== TIMETABLE ====================

class PeriodConfigIn(BaseModel):
    period_number: int
    name: str
    start_time: str
    end_time: str
    is_break: bool = False


class TimetableEntryIn(BaseModel):
    academic_year_id: str
    class_id: str
    section_id: str
    day_of_week: int  # 1=Mon .. 7=Sun
    period_id: str
    subject_id: str
    teacher_id: str
    classroom_id: Optional[str] = None


@router.get("/timetable/periods")
def list_periods(ctx: AuthContext = Depends(require_school_context), db: Session = Depends(get_db)):
    rows = db.query(PeriodConfig).filter(PeriodConfig.school_id == ctx.school_id).order_by(PeriodConfig.period_number.asc()).all()
    return [
        {"id": p.id, "period_number": p.period_number, "name": p.name, "start_time": p.start_time, "end_time": p.end_time, "is_break": p.is_break}
        for p in rows
    ]


@router.post("/timetable/periods", status_code=201)
def create_period(payload: PeriodConfigIn, ctx: AuthContext = Depends(require_permission("timetable.write")), db: Session = Depends(get_db)):
    exists = db.query(PeriodConfig).filter(
        PeriodConfig.school_id == ctx.school_id,
        PeriodConfig.period_number == payload.period_number,
    ).first()
    if exists:
        raise HTTPException(status_code=409, detail=f"Period order #{payload.period_number} already exists")
    obj = PeriodConfig(school_id=ctx.school_id, **payload.model_dump())
    db.add(obj)
    db.commit()
    return {"id": obj.id, "name": obj.name}


@router.put("/timetable/periods/{period_id}")
def update_period(
    period_id: str,
    payload: PeriodConfigIn,
    ctx: AuthContext = Depends(require_permission("timetable.write")),
    db: Session = Depends(get_db),
):
    obj = db.query(PeriodConfig).filter(PeriodConfig.id == period_id, PeriodConfig.school_id == ctx.school_id).first()
    if not obj:
        raise HTTPException(status_code=404, detail="Period not found")
    for k, v in payload.model_dump().items():
        setattr(obj, k, v)
    db.commit()
    return {"id": obj.id, "name": obj.name}


@router.delete("/timetable/periods/{period_id}")
def delete_period(
    period_id: str,
    ctx: AuthContext = Depends(require_permission("timetable.write")),
    db: Session = Depends(get_db),
):
    obj = db.query(PeriodConfig).filter(PeriodConfig.id == period_id, PeriodConfig.school_id == ctx.school_id).first()
    if not obj:
        raise HTTPException(status_code=404, detail="Period not found")
    db.query(TimetableEntry).filter(
        TimetableEntry.school_id == ctx.school_id,
        TimetableEntry.period_id == period_id,
    ).delete(synchronize_session=False)
    db.delete(obj)
    db.commit()
    return {"deleted": True}


@router.get("/timetable/entries")
def list_timetable_entries(
    academic_year_id: Optional[str] = None,
    class_id: Optional[str] = None,
    section_id: Optional[str] = None,
    teacher_id: Optional[str] = None,
    ctx: AuthContext = Depends(require_permission("timetable.read")),
    db: Session = Depends(get_db),
):
    q = db.query(TimetableEntry).filter(TimetableEntry.school_id == ctx.school_id)
    if academic_year_id:
        q = q.filter(TimetableEntry.academic_year_id == academic_year_id)
    if ctx.role == ROLE_TEACHER:
        scope = get_teacher_scope(db, ctx.school_id, ctx.user_id, academic_year_id=academic_year_id)
        if not scope.staff_id:
            return []
        q = q.filter(TimetableEntry.teacher_id == scope.staff_id)
    else:
        if class_id:
            q = q.filter(TimetableEntry.class_id == class_id)
        if section_id:
            q = q.filter(TimetableEntry.section_id == section_id)
        if teacher_id:
            q = q.filter(TimetableEntry.teacher_id == teacher_id)
    rows = q.order_by(TimetableEntry.day_of_week.asc()).all()
    cls_map = {c.id: c.name for c in db.query(SchoolClass).filter(SchoolClass.school_id == ctx.school_id).all()}
    sec_map = {s.id: s.name for s in db.query(Section).filter(Section.school_id == ctx.school_id).all()}
    sub_map = {s.id: s.name for s in db.query(Subject).filter(Subject.school_id == ctx.school_id).all()}
    tch_map = {t.id: t.full_name for t in db.query(StaffProfile).filter(StaffProfile.school_id == ctx.school_id).all()}
    per_map = {p.id: p for p in db.query(PeriodConfig).filter(PeriodConfig.school_id == ctx.school_id).all()}
    room_map = {r.id: r.name for r in db.query(Classroom).filter(Classroom.school_id == ctx.school_id).all()}
    return [
        {
            "id": r.id,
            "day_of_week": r.day_of_week,
            "period_id": r.period_id,
            "period_number": per_map[r.period_id].period_number if r.period_id in per_map else 0,
            "period_name": per_map[r.period_id].name if r.period_id in per_map else "",
            "time_slot": f"{per_map[r.period_id].start_time}-{per_map[r.period_id].end_time}" if r.period_id in per_map else "",
            "class_id": r.class_id,
            "class_name": cls_map.get(r.class_id, ""),
            "section_id": r.section_id,
            "section_name": sec_map.get(r.section_id, ""),
            "subject_id": r.subject_id,
            "subject_name": sub_map.get(r.subject_id, ""),
            "teacher_id": r.teacher_id,
            "teacher_name": tch_map.get(r.teacher_id, ""),
            "classroom_id": r.classroom_id,
            "classroom_name": room_map.get(r.classroom_id, "-"),
        }
        for r in rows
    ]


@router.post("/timetable/entries", status_code=201)
def create_timetable_entry(
    payload: TimetableEntryIn,
    ctx: AuthContext = Depends(require_permission("timetable.write")),
    db: Session = Depends(get_db),
):
    # Prevent Teacher conflict
    teacher_clash = (
        db.query(TimetableEntry)
        .filter(
            TimetableEntry.school_id == ctx.school_id,
            TimetableEntry.academic_year_id == payload.academic_year_id,
            TimetableEntry.day_of_week == payload.day_of_week,
            TimetableEntry.period_id == payload.period_id,
            TimetableEntry.teacher_id == payload.teacher_id,
        )
        .first()
    )
    if teacher_clash:
        raise HTTPException(
            status_code=409,
            detail="Timetable Conflict: This teacher is already assigned to another class in this period.",
        )

    # Prevent Classroom conflict
    if payload.classroom_id:
        room_clash = (
            db.query(TimetableEntry)
            .filter(
                TimetableEntry.school_id == ctx.school_id,
                TimetableEntry.academic_year_id == payload.academic_year_id,
                TimetableEntry.day_of_week == payload.day_of_week,
                TimetableEntry.period_id == payload.period_id,
                TimetableEntry.classroom_id == payload.classroom_id,
            )
            .first()
        )
        if room_clash:
            raise HTTPException(
                status_code=409,
                detail="Timetable Conflict: This classroom is already occupied during this period.",
            )

    # Prevent Class-Section slot duplicate
    slot_clash = (
        db.query(TimetableEntry)
        .filter(
            TimetableEntry.school_id == ctx.school_id,
            TimetableEntry.academic_year_id == payload.academic_year_id,
            TimetableEntry.class_id == payload.class_id,
            TimetableEntry.section_id == payload.section_id,
            TimetableEntry.day_of_week == payload.day_of_week,
            TimetableEntry.period_id == payload.period_id,
        )
        .first()
    )
    if slot_clash:
        raise HTTPException(status_code=409, detail="Timetable Conflict: This class & section already has a period assigned.")

    entry = TimetableEntry(school_id=ctx.school_id, **payload.model_dump())
    db.add(entry)
    db.commit()
    return {"id": entry.id}


@router.delete("/timetable/entries/{entry_id}")
def delete_timetable_entry(entry_id: str, ctx: AuthContext = Depends(require_permission("timetable.write")), db: Session = Depends(get_db)):
    obj = db.query(TimetableEntry).filter(TimetableEntry.id == entry_id, TimetableEntry.school_id == ctx.school_id).first()
    if not obj:
        raise HTTPException(status_code=404, detail="Entry not found")
    db.delete(obj)
    db.commit()
    return {"message": "Timetable slot removed"}


class TimetableApprovalIn(BaseModel):
    academic_year_id: str
    class_id: str
    section_id: str
    status: str = "approved"  # approved | draft
    remarks: Optional[str] = None


@router.get("/timetable/approvals")
def list_timetable_approvals(
    academic_year_id: Optional[str] = None,
    ctx: AuthContext = Depends(require_permission("timetable.read")),
    db: Session = Depends(get_db),
):
    q = db.query(TimetableApproval).filter(TimetableApproval.school_id == ctx.school_id)
    if academic_year_id:
        q = q.filter(TimetableApproval.academic_year_id == academic_year_id)
    rows = q.all()
    usr_map = {u.id: u.full_name for u in db.query(User).all()}
    return [
        {
            "id": r.id,
            "academic_year_id": r.academic_year_id,
            "class_id": r.class_id,
            "section_id": r.section_id,
            "status": r.status,
            "approved_by": usr_map.get(r.approved_by_id, "-"),
            "approved_at": r.approved_at.isoformat() if r.approved_at else None,
            "remarks": r.remarks,
        }
        for r in rows
    ]


@router.post("/timetable/approvals")
def set_timetable_approval(
    payload: TimetableApprovalIn,
    ctx: AuthContext = Depends(require_permission("timetable.approve")),
    db: Session = Depends(get_db),
):
    if payload.status not in ("approved", "draft"):
        raise HTTPException(status_code=400, detail="status must be 'approved' or 'draft'")
    existing = (
        db.query(TimetableApproval)
        .filter(
            TimetableApproval.school_id == ctx.school_id,
            TimetableApproval.academic_year_id == payload.academic_year_id,
            TimetableApproval.class_id == payload.class_id,
            TimetableApproval.section_id == payload.section_id,
        )
        .first()
    )
    if existing:
        existing.status = payload.status
        existing.remarks = payload.remarks
        existing.approved_by_id = ctx.user_id if payload.status == "approved" else None
        existing.approved_at = utcnow() if payload.status == "approved" else None
        obj = existing
    else:
        obj = TimetableApproval(
            school_id=ctx.school_id,
            academic_year_id=payload.academic_year_id,
            class_id=payload.class_id,
            section_id=payload.section_id,
            status=payload.status,
            approved_by_id=ctx.user_id if payload.status == "approved" else None,
            approved_at=utcnow() if payload.status == "approved" else None,
            remarks=payload.remarks,
        )
        db.add(obj)
    record_audit_log(
        db,
        action=f"timetable.{payload.status}",
        entity_type="timetable_approval",
        details={"class_id": payload.class_id, "section_id": payload.section_id, "status": payload.status},
        ctx=ctx,
    )
    db.commit()
    return {"id": obj.id, "status": obj.status}


# ==================== COMMUNICATION ====================

class AnnouncementIn(BaseModel):
    title: str
    content: str
    audience: str = "all"
    priority: str = "normal"


class CircularIn(BaseModel):
    circular_no: str
    title: str
    body: str
    audience: str = "all"
    issue_date: date


class IntegrationConfigIn(BaseModel):
    provider_name: str
    is_enabled: bool = False
    config_json: Optional[str] = None
    api_key_or_token: Optional[str] = None  # presence checked; never echoed back


class SendNotificationIn(BaseModel):
    channel: str = "in_app"  # in_app | sms | email | whatsapp
    recipient_type: str = "parents"
    recipient_contact: str
    subject: Optional[str] = None
    message: str


@router.get("/communication/announcements")
def list_announcements(ctx: AuthContext = Depends(require_school_context), db: Session = Depends(get_db)):
    rows = db.query(Announcement).filter(Announcement.school_id == ctx.school_id).order_by(Announcement.created_at.desc()).limit(50).all()
    return [
        {"id": a.id, "title": a.title, "content": a.content, "audience": a.audience, "priority": a.priority, "created_at": a.created_at.isoformat()}
        for a in rows
    ]


@router.post("/communication/announcements", status_code=201)
def create_announcement(payload: AnnouncementIn, ctx: AuthContext = Depends(require_permission("communication.write")), db: Session = Depends(get_db)):
    ann = Announcement(school_id=ctx.school_id, published_by_id=ctx.user_id, **payload.model_dump())
    db.add(ann)
    # Deliver in-app notifications to matching school members
    mem_q = db.query(UserSchoolMembership).filter(UserSchoolMembership.school_id == ctx.school_id, UserSchoolMembership.is_active == True)  # noqa: E712
    if payload.audience == "parents":
        mem_q = mem_q.filter(UserSchoolMembership.role == "parent")
    elif payload.audience == "teachers":
        mem_q = mem_q.filter(UserSchoolMembership.role == "teacher")
    elif payload.audience == "students":
        mem_q = mem_q.filter(UserSchoolMembership.role == "student")
    for mem in mem_q.all():
        db.add(InAppNotification(school_id=ctx.school_id, user_id=mem.user_id, title=payload.title, message=payload.content[:240], category="announcement"))
    record_audit_log(db, action="communication.announcement_published", entity_type="announcement", details={"title": payload.title, "audience": payload.audience}, ctx=ctx)
    db.commit()
    return {"id": ann.id, "title": ann.title}


@router.get("/communication/circulars")
def list_circulars(ctx: AuthContext = Depends(require_school_context), db: Session = Depends(get_db)):
    rows = db.query(Circular).filter(Circular.school_id == ctx.school_id).order_by(Circular.issue_date.desc()).all()
    return [
        {"id": c.id, "circular_no": c.circular_no, "title": c.title, "body": c.body, "audience": c.audience, "issue_date": c.issue_date.isoformat()}
        for c in rows
    ]


@router.post("/communication/circulars", status_code=201)
def create_circular(payload: CircularIn, ctx: AuthContext = Depends(require_permission("communication.write")), db: Session = Depends(get_db)):
    c = Circular(school_id=ctx.school_id, **payload.model_dump())
    db.add(c)
    db.commit()
    return {"id": c.id}


@router.get("/communication/integrations")
def list_integrations(ctx: AuthContext = Depends(require_permission("communication.read")), db: Session = Depends(get_db)):
    defaults = [
        ("sms", "MSG91 / Twilio / Fast2SMS (Awaiting API Credentials)"),
        ("email", "SMTP / Amazon SES (Awaiting Credentials)"),
        ("whatsapp", "Meta WhatsApp Business Cloud API (Awaiting Access Token)"),
        ("payment_gateway", "Razorpay / Cashfree / UPI Gateway (Awaiting Live Keys)"),
    ]
    existing = {c.channel: c for c in db.query(CommunicationIntegrationConfig).filter(CommunicationIntegrationConfig.school_id == ctx.school_id).all()}
    out = []
    for ch, default_name in defaults:
        cfg = existing.get(ch)
        out.append({
            "channel": ch,
            "provider_name": cfg.provider_name if cfg else default_name,
            "is_enabled": cfg.is_enabled if cfg else False,
            "is_configured": cfg.is_configured if cfg else False,
            "has_credentials": cfg.has_credentials if cfg else False,
            "config_json": cfg.config_json if cfg else "{}",
            "status_note": "Ready" if (cfg and cfg.is_configured and cfg.has_credentials) else "Awaiting live provider credentials — external dispatch is disabled until configured.",
        })
    return out


@router.put("/communication/integrations/{channel}")
def save_integration(
    channel: str,
    payload: IntegrationConfigIn,
    ctx: AuthContext = Depends(require_permission("communication.settings")),
    db: Session = Depends(get_db),
):
    if channel not in {"sms", "email", "whatsapp", "payment_gateway"}:
        raise HTTPException(status_code=400, detail="Unsupported integration channel")
    cfg = db.query(CommunicationIntegrationConfig).filter(
        CommunicationIntegrationConfig.school_id == ctx.school_id,
        CommunicationIntegrationConfig.channel == channel,
    ).first()
    has_creds = bool(payload.api_key_or_token and len(payload.api_key_or_token.strip()) >= 8)
    if not cfg:
        cfg = CommunicationIntegrationConfig(
            school_id=ctx.school_id,
            channel=channel,
            provider_name=payload.provider_name,
            is_enabled=payload.is_enabled and has_creds,
            is_configured=has_creds,
            has_credentials=has_creds,
            config_json=payload.config_json or "{}",
        )
        db.add(cfg)
    else:
        cfg.provider_name = payload.provider_name
        if payload.api_key_or_token:
            cfg.has_credentials = has_creds
        cfg.is_configured = cfg.has_credentials
        cfg.is_enabled = payload.is_enabled and cfg.is_configured
        cfg.config_json = payload.config_json or cfg.config_json
    record_audit_log(db, action="communication.integration_updated", entity_type="integration", details={"channel": channel, "provider": payload.provider_name, "configured": cfg.is_configured}, ctx=ctx)
    db.commit()
    return {"channel": channel, "is_configured": cfg.is_configured, "is_enabled": cfg.is_enabled}


@router.post("/communication/send", status_code=201)
def send_notification(
    payload: SendNotificationIn,
    ctx: AuthContext = Depends(require_permission("communication.write")),
    db: Session = Depends(get_db),
):
    if payload.channel == "in_app":
        status_str = "delivered_in_app"
        note = "Delivered to in-app inbox"
    else:
        cfg = db.query(CommunicationIntegrationConfig).filter(
            CommunicationIntegrationConfig.school_id == ctx.school_id,
            CommunicationIntegrationConfig.channel == payload.channel,
        ).first()
        if not cfg or not cfg.is_enabled or not cfg.has_credentials:
            status_str = "not_configured"
            note = f"{payload.channel.upper()} provider credentials are not configured. Message NOT sent externally."
        else:
            status_str = "queued_for_provider"
            note = f"Queued for configured provider ({cfg.provider_name}); awaiting live gateway webhook confirmation."

    log = NotificationLog(
        school_id=ctx.school_id,
        channel=payload.channel,
        recipient_type=payload.recipient_type,
        recipient_contact=payload.recipient_contact,
        subject=payload.subject,
        message=payload.message,
        status=status_str,
        provider_note=note,
        sent_by_id=ctx.user_id,
    )
    db.add(log)
    db.commit()
    return {"id": log.id, "status": status_str, "provider_note": note}


@router.get("/communication/history")
def list_notification_history(ctx: AuthContext = Depends(require_permission("communication.read")), db: Session = Depends(get_db)):
    rows = db.query(NotificationLog).filter(NotificationLog.school_id == ctx.school_id).order_by(NotificationLog.created_at.desc()).limit(100).all()
    return [
        {
            "id": r.id, "channel": r.channel, "recipient_type": r.recipient_type, "recipient_contact": r.recipient_contact,
            "subject": r.subject, "message": r.message, "status": r.status, "provider_note": r.provider_note,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


@router.get("/notifications/me")
def my_notifications(ctx: AuthContext = Depends(require_school_context), db: Session = Depends(get_db)):
    rows = (
        db.query(InAppNotification)
        .filter(InAppNotification.school_id == ctx.school_id, InAppNotification.user_id == ctx.user_id)
        .order_by(InAppNotification.created_at.desc())
        .limit(40)
        .all()
    )
    return [
        {"id": n.id, "title": n.title, "message": n.message, "category": n.category, "is_read": n.is_read, "created_at": n.created_at.isoformat()}
        for n in rows
    ]


@router.post("/notifications/{notif_id}/read")
def mark_notification_read(notif_id: str, ctx: AuthContext = Depends(require_school_context), db: Session = Depends(get_db)):
    n = db.query(InAppNotification).filter(InAppNotification.id == notif_id, InAppNotification.user_id == ctx.user_id, InAppNotification.school_id == ctx.school_id).first()
    if n:
        n.is_read = True
        db.commit()
    return {"read": True}


# ==================== LIBRARY ====================

class BookCategoryIn(BaseModel):
    name: str
    description: Optional[str] = None


class BookIn(BaseModel):
    category_id: Optional[str] = None
    isbn: Optional[str] = None
    title: str
    author: str
    publisher: Optional[str] = None
    rack_location: Optional[str] = None
    total_copies: int = 1


class BookIssueIn(BaseModel):
    book_id: str
    student_id: Optional[str] = None
    staff_id: Optional[str] = None
    due_date: date


@router.get("/library/books")
def list_books(search: Optional[str] = None, ctx: AuthContext = Depends(require_permission("library.read")), db: Session = Depends(get_db)):
    q = db.query(Book).filter(Book.school_id == ctx.school_id)
    if search:
        like = f"%{search.strip()}%"
        q = q.filter((Book.title.ilike(like)) | (Book.author.ilike(like)) | (Book.isbn.ilike(like)))
    rows = q.order_by(Book.title.asc()).all()
    cat_map = {c.id: c.name for c in db.query(BookCategory).filter(BookCategory.school_id == ctx.school_id).all()}
    return [
        {
            "id": b.id, "isbn": b.isbn, "title": b.title, "author": b.author, "publisher": b.publisher,
            "category": cat_map.get(b.category_id, "General"), "rack_location": b.rack_location,
            "total_copies": b.total_copies, "available_copies": b.available_copies,
        }
        for b in rows
    ]


@router.post("/library/books", status_code=201)
def create_book(payload: BookIn, ctx: AuthContext = Depends(require_permission("library.write")), db: Session = Depends(get_db)):
    b = Book(school_id=ctx.school_id, available_copies=payload.total_copies, **payload.model_dump())
    db.add(b)
    db.commit()
    return {"id": b.id, "title": b.title}


@router.get("/library/categories")
def list_book_categories(ctx: AuthContext = Depends(require_permission("library.read")), db: Session = Depends(get_db)):
    return [{"id": c.id, "name": c.name, "description": c.description} for c in db.query(BookCategory).filter(BookCategory.school_id == ctx.school_id).all()]


@router.post("/library/categories", status_code=201)
def create_book_category(payload: BookCategoryIn, ctx: AuthContext = Depends(require_permission("library.write")), db: Session = Depends(get_db)):
    c = BookCategory(school_id=ctx.school_id, **payload.model_dump())
    db.add(c)
    db.commit()
    return {"id": c.id, "name": c.name}


@router.get("/library/issues")
def list_book_issues(status_filter: Optional[str] = None, ctx: AuthContext = Depends(require_permission("library.read")), db: Session = Depends(get_db)):
    q = db.query(BookIssue).filter(BookIssue.school_id == ctx.school_id)
    if status_filter and status_filter != "all":
        q = q.filter(BookIssue.status == status_filter)
    rows = q.order_by(BookIssue.issue_date.desc()).all()
    b_map = {b.id: b.title for b in db.query(Book).filter(Book.school_id == ctx.school_id).all()}
    s_map = {s.id: f"{s.full_name} ({s.admission_number})" for s in db.query(Student).filter(Student.school_id == ctx.school_id).all()}
    today = date.today()
    return [
        {
            "id": i.id,
            "book_title": b_map.get(i.book_id, ""),
            "borrower": s_map.get(i.student_id, "Staff Member"),
            "issue_date": i.issue_date.isoformat(),
            "due_date": i.due_date.isoformat(),
            "return_date": i.return_date.isoformat() if i.return_date else None,
            "fine_amount": float(i.fine_amount),
            "status": "overdue" if (i.status == "issued" and i.due_date < today) else i.status,
        }
        for i in rows
    ]


@router.post("/library/issues", status_code=201)
def issue_book(payload: BookIssueIn, ctx: AuthContext = Depends(require_permission("library.write")), db: Session = Depends(get_db)):
    book = db.query(Book).filter(Book.id == payload.book_id, Book.school_id == ctx.school_id).first()
    if not book:
        raise HTTPException(status_code=404, detail="Book not found")
    if book.available_copies < 1:
        raise HTTPException(status_code=400, detail="No available copies in stock")
    book.available_copies -= 1
    issue = BookIssue(school_id=ctx.school_id, issue_date=date.today(), status="issued", **payload.model_dump())
    db.add(issue)
    db.commit()
    return {"id": issue.id, "available_copies": book.available_copies}


@router.post("/library/issues/{issue_id}/return")
def return_book(issue_id: str, fine_per_day: Decimal = Query(Decimal("5.00")), ctx: AuthContext = Depends(require_permission("library.write")), db: Session = Depends(get_db)):
    issue = db.query(BookIssue).filter(BookIssue.id == issue_id, BookIssue.school_id == ctx.school_id).first()
    if not issue or issue.status == "returned":
        raise HTTPException(status_code=400, detail="Issue record not found or already returned")
    today = date.today()
    issue.return_date = today
    issue.status = "returned"
    if today > issue.due_date:
        overdue_days = (today - issue.due_date).days
        issue.fine_amount = fine_per_day * Decimal(overdue_days)
    book = db.query(Book).filter(Book.id == issue.book_id).first()
    if book:
        book.available_copies = min(book.total_copies, book.available_copies + 1)
    db.commit()
    return {"id": issue.id, "fine_amount": float(issue.fine_amount), "status": "returned"}


# ==================== TRANSPORT ====================

class VehicleIn(BaseModel):
    registration_no: str
    vehicle_type: str = "School Bus"
    capacity: int = 40
    insurance_expiry: Optional[date] = None
    fitness_expiry: Optional[date] = None


class DriverIn(BaseModel):
    full_name: str
    phone: str
    license_number: str
    license_expiry: Optional[date] = None
    vehicle_id: Optional[str] = None


class RouteIn(BaseModel):
    name: str
    route_code: str
    vehicle_id: Optional[str] = None
    driver_id: Optional[str] = None
    monthly_fee_inr: Decimal = Decimal("1500.00")


class RouteStopIn(BaseModel):
    route_id: str
    stop_name: str
    pickup_time: Optional[str] = None
    drop_time: Optional[str] = None
    stop_order: int = 1
    monthly_fee_inr: Optional[Decimal] = None


class StudentTransportIn(BaseModel):
    academic_year_id: str
    student_id: str
    route_id: str
    stop_id: Optional[str] = None
    monthly_fee_inr: Decimal = Decimal("1500.00")


@router.get("/transport/overview")
def transport_overview(ctx: AuthContext = Depends(require_permission("transport.read")), db: Session = Depends(get_db)):
    vehicles = db.query(Vehicle).filter(Vehicle.school_id == ctx.school_id).all()
    drivers = db.query(Driver).filter(Driver.school_id == ctx.school_id).all()
    routes = db.query(TransportRoute).filter(TransportRoute.school_id == ctx.school_id).all()
    stops = db.query(RouteStop).filter(RouteStop.school_id == ctx.school_id).order_by(RouteStop.stop_order.asc()).all()
    allocs = db.query(StudentTransportAllocation).filter(StudentTransportAllocation.school_id == ctx.school_id).all()
    v_map = {v.id: v.registration_no for v in vehicles}
    d_map = {d.id: d.full_name for d in drivers}
    r_map = {r.id: r.name for r in routes}
    s_map = {s.id: s.full_name for s in db.query(Student).filter(Student.school_id == ctx.school_id).all()}
    return {
        "vehicles": [{"id": v.id, "registration_no": v.registration_no, "vehicle_type": v.vehicle_type, "capacity": v.capacity, "insurance_expiry": v.insurance_expiry.isoformat() if v.insurance_expiry else None, "status": v.status} for v in vehicles],
        "drivers": [{"id": d.id, "full_name": d.full_name, "phone": d.phone, "license_number": d.license_number, "vehicle": v_map.get(d.vehicle_id, "-"), "status": d.status} for d in drivers],
        "routes": [{"id": r.id, "name": r.name, "route_code": r.route_code, "vehicle": v_map.get(r.vehicle_id, "-"), "driver": d_map.get(r.driver_id, "-"), "monthly_fee_inr": float(r.monthly_fee_inr)} for r in routes],
        "stops": [{"id": st.id, "route_name": r_map.get(st.route_id, ""), "stop_name": st.stop_name, "pickup_time": st.pickup_time, "drop_time": st.drop_time} for st in stops],
        "allocations": [{"id": a.id, "student_name": s_map.get(a.student_id, ""), "route_name": r_map.get(a.route_id, ""), "monthly_fee_inr": float(a.monthly_fee_inr), "status": a.status} for a in allocs],
    }


@router.post("/transport/vehicles", status_code=201)
def create_vehicle(payload: VehicleIn, ctx: AuthContext = Depends(require_permission("transport.write")), db: Session = Depends(get_db)):
    v = Vehicle(school_id=ctx.school_id, **payload.model_dump())
    db.add(v)
    db.commit()
    return {"id": v.id}


@router.post("/transport/drivers", status_code=201)
def create_driver(payload: DriverIn, ctx: AuthContext = Depends(require_permission("transport.write")), db: Session = Depends(get_db)):
    d = Driver(school_id=ctx.school_id, **payload.model_dump())
    db.add(d)
    db.commit()
    return {"id": d.id}


@router.post("/transport/routes", status_code=201)
def create_route(payload: RouteIn, ctx: AuthContext = Depends(require_permission("transport.write")), db: Session = Depends(get_db)):
    r = TransportRoute(school_id=ctx.school_id, **payload.model_dump())
    db.add(r)
    db.commit()
    return {"id": r.id}


@router.post("/transport/stops", status_code=201)
def create_stop(payload: RouteStopIn, ctx: AuthContext = Depends(require_permission("transport.write")), db: Session = Depends(get_db)):
    s = RouteStop(school_id=ctx.school_id, **payload.model_dump())
    db.add(s)
    db.commit()
    return {"id": s.id}


@router.post("/transport/allocations", status_code=201)
def allocate_transport(payload: StudentTransportIn, ctx: AuthContext = Depends(require_permission("transport.write")), db: Session = Depends(get_db)):
    a = StudentTransportAllocation(school_id=ctx.school_id, **payload.model_dump())
    db.add(a)
    db.commit()
    return {"id": a.id}


# ==================== STAFF & HR / PAYROLL ====================

class StaffIn(BaseModel):
    employee_code: str
    full_name: str
    email: str
    phone: str
    joining_date: date
    is_teaching: bool = False
    department_id: Optional[str] = None
    designation_id: Optional[str] = None
    qualification: Optional[str] = None


class SalaryStructureIn(BaseModel):
    staff_id: str
    basic_salary: Decimal
    hra: Decimal = Decimal("0.00")
    da: Decimal = Decimal("0.00")
    allowances: Decimal = Decimal("0.00")
    pf_deduction: Decimal = Decimal("0.00")
    tds_deduction: Decimal = Decimal("0.00")
    other_deductions: Decimal = Decimal("0.00")


class RunPayrollIn(BaseModel):
    month: int
    year: int


@router.get("/hr/overview")
def hr_overview(ctx: AuthContext = Depends(require_permission("hr.read")), db: Session = Depends(get_db)):
    depts = db.query(Department).filter(Department.school_id == ctx.school_id).all()
    desigs = db.query(Designation).filter(Designation.school_id == ctx.school_id).all()
    staff = db.query(StaffProfile).filter(StaffProfile.school_id == ctx.school_id, StaffProfile.deleted_at.is_(None)).order_by(StaffProfile.full_name.asc()).all()
    salaries = {s.staff_id: s for s in db.query(SalaryStructure).filter(SalaryStructure.school_id == ctx.school_id).all()}
    payslips = db.query(Payslip).filter(Payslip.school_id == ctx.school_id).order_by(Payslip.year.desc(), Payslip.month.desc()).limit(100).all()
    d_map = {d.id: d.name for d in depts}
    g_map = {g.id: g.name for g in desigs}
    st_map = {s.id: s.full_name for s in staff}
    return {
        "departments": [{"id": d.id, "name": d.name, "code": d.code} for d in depts],
        "designations": [{"id": g.id, "name": g.name, "category": g.category} for g in desigs],
        "staff": [
            {
                "id": s.id, "employee_code": s.employee_code, "full_name": s.full_name, "email": s.email, "phone": s.phone,
                "is_teaching": s.is_teaching, "department": d_map.get(s.department_id, "-"), "designation": g_map.get(s.designation_id, "-"),
                "joining_date": s.joining_date.isoformat(), "status": s.status,
                "net_monthly_salary": float(
                    (salaries[s.id].basic_salary + salaries[s.id].hra + salaries[s.id].da + salaries[s.id].allowances)
                    - (salaries[s.id].pf_deduction + salaries[s.id].tds_deduction + salaries[s.id].other_deductions)
                ) if s.id in salaries else 0.0,
            }
            for s in staff
        ],
        "payslips": [
            {
                "id": p.id, "staff_id": p.staff_id, "staff_name": st_map.get(p.staff_id, ""),
                "month": p.month, "year": p.year, "gross_salary": float(p.gross_salary),
                "total_deductions": float(p.total_deductions), "net_salary": float(p.net_salary),
                "payment_status": p.payment_status,
            }
            for p in payslips
        ],
    }


@router.post("/hr/staff", status_code=201)
def create_staff(payload: StaffIn, ctx: AuthContext = Depends(require_permission("hr.write")), db: Session = Depends(get_db)):
    s = StaffProfile(school_id=ctx.school_id, **payload.model_dump())
    db.add(s)
    db.commit()
    return {"id": s.id}


@router.post("/hr/salary-structures", status_code=201)
def upsert_salary_structure(payload: SalaryStructureIn, ctx: AuthContext = Depends(require_permission("hr.payroll")), db: Session = Depends(get_db)):
    existing = db.query(SalaryStructure).filter(SalaryStructure.school_id == ctx.school_id, SalaryStructure.staff_id == payload.staff_id).first()
    if existing:
        for k, v in payload.model_dump(exclude={"staff_id"}).items():
            setattr(existing, k, v)
        db.commit()
        return {"id": existing.id, "updated": True}
    ss = SalaryStructure(school_id=ctx.school_id, **payload.model_dump())
    db.add(ss)
    db.commit()
    return {"id": ss.id, "updated": False}


@router.post("/hr/payroll/run", status_code=201)
def run_payroll(payload: RunPayrollIn, ctx: AuthContext = Depends(require_permission("hr.payroll")), db: Session = Depends(get_db)):
    if db.query(PayrollRun).filter(PayrollRun.school_id == ctx.school_id, PayrollRun.month == payload.month, PayrollRun.year == payload.year).first():
        raise HTTPException(status_code=409, detail="Payroll for this month & year has already been generated")
    structures = db.query(SalaryStructure).filter(SalaryStructure.school_id == ctx.school_id).all()
    run = PayrollRun(school_id=ctx.school_id, month=payload.month, year=payload.year, processed_by_id=ctx.user_id)
    db.add(run)
    db.flush()
    total_net = Decimal("0.00")
    for ss in structures:
        gross = ss.basic_salary + ss.hra + ss.da + ss.allowances
        ded = ss.pf_deduction + ss.tds_deduction + ss.other_deductions
        net = max(Decimal("0.00"), gross - ded)
        total_net += net
        db.add(Payslip(school_id=ctx.school_id, payroll_run_id=run.id, staff_id=ss.staff_id, month=payload.month, year=payload.year, gross_salary=gross, total_deductions=ded, net_salary=net))
    run.total_net_payout = total_net
    record_audit_log(db, action="hr.payroll_generated", entity_type="payroll_run", entity_id=run.id, details={"month": payload.month, "year": payload.year, "total_net": str(total_net)}, ctx=ctx)
    db.commit()
    return {"payroll_run_id": run.id, "payslips_generated": len(structures), "total_net_payout": float(total_net)}


@router.get("/hr/payslips/{payslip_id}/pdf")
def download_payslip_pdf(payslip_id: str, ctx: AuthContext = Depends(require_permission("hr.read")), db: Session = Depends(get_db)):
    p = db.query(Payslip).filter(Payslip.id == payslip_id, Payslip.school_id == ctx.school_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Payslip not found")
    st = db.query(StaffProfile).filter(StaffProfile.id == p.staff_id).first()
    school = db.query(School).filter(School.id == ctx.school_id).first()
    pdf = generate_simple_document_pdf(
        school,
        "SALARY PAYSLIP",
        [
            ("Employee Name", st.full_name if st else "-"),
            ("Employee Code", st.employee_code if st else "-"),
            ("Pay Period", f"{p.month:02d}-{p.year}"),
            ("Days Worked", str(p.days_worked)),
            ("Gross Salary", format_inr(p.gross_salary)),
            ("Total Deductions", format_inr(p.total_deductions)),
            ("Net Salary Paid", format_inr(p.net_salary)),
            ("Payment Status", p.payment_status.upper()),
        ],
        footer_note="Computer-generated salary slip.",
    )
    return Response(content=pdf, media_type="application/pdf", headers={"Content-Disposition": f"inline; filename=Payslip_{p.month}_{p.year}.pdf"})


# ==================== INVENTORY & ASSETS ====================

class AssetIn(BaseModel):
    asset_code: str
    name: str
    item_type: str = "Equipment"
    location: Optional[str] = None
    purchase_date: Optional[date] = None
    purchase_cost_inr: Decimal = Decimal("0.00")
    quantity: int = 1


class StationeryIn(BaseModel):
    name: str
    sku: str
    unit: str = "Packs"
    quantity_in_stock: int = 0
    reorder_level: int = 10
    unit_cost_inr: Decimal = Decimal("0.00")


class PurchaseIn(BaseModel):
    invoice_no: str
    vendor_name: str
    item_description: str
    quantity: int = 1
    total_cost_inr: Decimal
    purchase_date: date


class MaintenanceIn(BaseModel):
    asset_id: str
    maintenance_date: date
    issue_description: str
    vendor_or_technician: Optional[str] = None
    cost_inr: Decimal = Decimal("0.00")
    status: str = "completed"


@router.get("/inventory/overview")
def inventory_overview(ctx: AuthContext = Depends(require_permission("inventory.read")), db: Session = Depends(get_db)):
    assets = db.query(SchoolAsset).filter(SchoolAsset.school_id == ctx.school_id).all()
    stationery = db.query(StationeryItem).filter(StationeryItem.school_id == ctx.school_id).all()
    purchases = db.query(PurchaseRecord).filter(PurchaseRecord.school_id == ctx.school_id).order_by(PurchaseRecord.purchase_date.desc()).all()
    maint = db.query(MaintenanceRecord).filter(MaintenanceRecord.school_id == ctx.school_id).order_by(MaintenanceRecord.maintenance_date.desc()).all()
    a_map = {a.id: a.name for a in assets}
    return {
        "assets": [{"id": a.id, "asset_code": a.asset_code, "name": a.name, "item_type": a.item_type, "location": a.location, "quantity": a.quantity, "purchase_cost_inr": float(a.purchase_cost_inr), "condition_status": a.condition_status} for a in assets],
        "stationery": [{"id": s.id, "name": s.name, "sku": s.sku, "unit": s.unit, "quantity_in_stock": s.quantity_in_stock, "reorder_level": s.reorder_level, "unit_cost_inr": float(s.unit_cost_inr), "low_stock": s.quantity_in_stock <= s.reorder_level} for s in stationery],
        "purchases": [{"id": p.id, "invoice_no": p.invoice_no, "vendor_name": p.vendor_name, "item_description": p.item_description, "quantity": p.quantity, "total_cost_inr": float(p.total_cost_inr), "purchase_date": p.purchase_date.isoformat()} for p in purchases],
        "maintenance": [{"id": m.id, "asset_name": a_map.get(m.asset_id, ""), "maintenance_date": m.maintenance_date.isoformat(), "issue_description": m.issue_description, "vendor": m.vendor_or_technician, "cost_inr": float(m.cost_inr), "status": m.status} for m in maint],
    }


@router.post("/inventory/assets", status_code=201)
def create_asset(payload: AssetIn, ctx: AuthContext = Depends(require_permission("inventory.write")), db: Session = Depends(get_db)):
    a = SchoolAsset(school_id=ctx.school_id, **payload.model_dump())
    db.add(a)
    db.commit()
    return {"id": a.id}


@router.post("/inventory/stationery", status_code=201)
def create_stationery(payload: StationeryIn, ctx: AuthContext = Depends(require_permission("inventory.write")), db: Session = Depends(get_db)):
    s = StationeryItem(school_id=ctx.school_id, **payload.model_dump())
    db.add(s)
    db.commit()
    return {"id": s.id}


@router.post("/inventory/purchases", status_code=201)
def create_purchase(payload: PurchaseIn, ctx: AuthContext = Depends(require_permission("inventory.write")), db: Session = Depends(get_db)):
    p = PurchaseRecord(school_id=ctx.school_id, **payload.model_dump())
    db.add(p)
    db.commit()
    return {"id": p.id}


@router.post("/inventory/maintenance", status_code=201)
def create_maintenance(payload: MaintenanceIn, ctx: AuthContext = Depends(require_permission("inventory.write")), db: Session = Depends(get_db)):
    m = MaintenanceRecord(school_id=ctx.school_id, **payload.model_dump())
    db.add(m)
    db.commit()
    return {"id": m.id}
