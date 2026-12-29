from decimal import Decimal
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.core.database import get_db
from app.core.permissions import (
    ROLE_PERMISSIONS,
    AuthContext,
    require_permission,
    require_school_context,
)
from app.core.storage import storage_service
from app.models.core import AuditLog, School, SchoolSetting

router = APIRouter(prefix="/settings", tags=["School Settings & Branding"])


class SchoolProfileUpdateIn(BaseModel):
    name: Optional[str] = None
    tagline: Optional[str] = None
    board_type: Optional[str] = None
    affiliation_no: Optional[str] = None
    udise_code: Optional[str] = None
    registration_no: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    website: Optional[str] = None
    principal_name: Optional[str] = None


class SchoolSettingsUpdateIn(BaseModel):
    receipt_prefix: Optional[str] = None
    receipt_next_seq: Optional[int] = None
    receipt_footer: Optional[str] = None
    receipt_show_powered_by: Optional[bool] = None
    report_card_header: Optional[str] = None
    report_card_footer: Optional[str] = None
    academic_start_month: Optional[int] = None
    student_portal_show_fees: Optional[bool] = None
    late_fee_per_day: Optional[Decimal] = None
    min_attendance_percent: Optional[Decimal] = None
    late_cutoff_time: Optional[str] = None
    require_admin_mfa: Optional[bool] = None
    notify_parent_on_absence: Optional[bool] = None


@router.get("/school-profile")
def get_school_profile(
    ctx: AuthContext = Depends(require_school_context),
    db: Session = Depends(get_db),
):
    school = db.query(School).filter(School.id == ctx.school_id).first()
    st = db.query(SchoolSetting).filter(SchoolSetting.school_id == ctx.school_id).first()
    if not st:
        st = SchoolSetting(school_id=ctx.school_id)
        db.add(st)
        db.commit()
        db.refresh(st)
    return {
        "profile": {
            "id": school.id,
            "code": school.code,
            "name": school.name,
            "tagline": school.tagline,
            "board_type": school.board_type,
            "affiliation_no": school.affiliation_no,
            "udise_code": school.udise_code,
            "registration_no": school.registration_no,
            "address": school.address,
            "city": school.city,
            "state": school.state,
            "pincode": school.pincode,
            "phone": school.phone,
            "email": school.email,
            "website": school.website,
            "principal_name": school.principal_name,
            "logo_url": f"/api/v1/settings/public-logo/{school.id}" if school.logo_key else None,
            "signature_url": f"/api/v1/settings/public-signature/{school.id}" if school.signature_key else None,
            "storage_used_mb": round((school.storage_used_bytes or 0) / (1024 * 1024), 2),
        },
        "settings": {
            "receipt_prefix": st.receipt_prefix,
            "receipt_next_seq": st.receipt_next_seq,
            "receipt_footer": st.receipt_footer,
            "receipt_show_powered_by": st.receipt_show_powered_by,
            "report_card_header": st.report_card_header,
            "report_card_footer": st.report_card_footer,
            "academic_start_month": st.academic_start_month,
            "student_portal_show_fees": st.student_portal_show_fees,
            "late_fee_per_day": float(st.late_fee_per_day),
            "min_attendance_percent": float(st.min_attendance_percent),
            "late_cutoff_time": st.late_cutoff_time,
            "currency_symbol": st.currency_symbol,
            "date_format": st.date_format,
            "require_admin_mfa": st.require_admin_mfa,
            "notify_parent_on_absence": st.notify_parent_on_absence,
        },
    }


@router.put("/school-profile")
def update_school_profile(
    payload: SchoolProfileUpdateIn,
    ctx: AuthContext = Depends(require_permission("settings.write")),
    db: Session = Depends(get_db),
):
    school = db.query(School).filter(School.id == ctx.school_id).first()
    updates = payload.model_dump(exclude_unset=True)
    for k, v in updates.items():
        setattr(school, k, v)
    record_audit_log(
        db,
        action="settings.school_profile_updated",
        entity_type="school",
        entity_id=school.id,
        details=updates,
        ctx=ctx,
    )
    db.commit()
    return {"message": "School profile updated", "name": school.name}


@router.put("/configuration")
def update_school_settings(
    payload: SchoolSettingsUpdateIn,
    ctx: AuthContext = Depends(require_permission("settings.write")),
    db: Session = Depends(get_db),
):
    st = db.query(SchoolSetting).filter(SchoolSetting.school_id == ctx.school_id).first()
    if not st:
        st = SchoolSetting(school_id=ctx.school_id)
        db.add(st)
    updates = payload.model_dump(exclude_unset=True)
    for k, v in updates.items():
        setattr(st, k, v)
    record_audit_log(
        db,
        action="settings.configuration_updated",
        entity_type="school_setting",
        entity_id=st.id,
        details=updates,
        ctx=ctx,
    )
    db.commit()
    return {"message": "School configuration saved"}


@router.post("/school-logo")
async def upload_school_logo(
    file: UploadFile = File(...),
    ctx: AuthContext = Depends(require_permission("settings.write")),
    db: Session = Depends(get_db),
):
    key, size_bytes, _ = await storage_service.save_upload(
        file, school_id=ctx.school_id, category="branding", images_only=True
    )
    school = db.query(School).filter(School.id == ctx.school_id).first()
    school.logo_key = key
    school.storage_used_bytes = (school.storage_used_bytes or 0) + size_bytes
    record_audit_log(db, action="settings.logo_uploaded", entity_type="school", entity_id=school.id, ctx=ctx)
    db.commit()
    return {
        "message": "School logo uploaded successfully",
        "logo_url": f"/api/v1/settings/public-logo/{school.id}",
    }


@router.post("/principal-signature")
async def upload_principal_signature(
    file: UploadFile = File(...),
    ctx: AuthContext = Depends(require_permission("settings.write")),
    db: Session = Depends(get_db),
):
    key, size_bytes, _ = await storage_service.save_upload(
        file, school_id=ctx.school_id, category="branding", images_only=True
    )
    school = db.query(School).filter(School.id == ctx.school_id).first()
    school.signature_key = key
    school.storage_used_bytes = (school.storage_used_bytes or 0) + size_bytes
    record_audit_log(db, action="settings.signature_uploaded", entity_type="school", entity_id=school.id, ctx=ctx)
    db.commit()
    return {
        "message": "Authorized signature uploaded successfully",
        "signature_url": f"/api/v1/settings/public-signature/{school.id}",
    }


@router.get("/public-logo/{school_id}")
def get_school_logo(school_id: str, db: Session = Depends(get_db)):
    school = db.query(School).filter(School.id == school_id, School.deleted_at.is_(None)).first()
    if not school or not school.logo_key:
        raise HTTPException(status_code=404, detail="School logo not uploaded")
    data, content_type = storage_service.read_bytes(school.logo_key, expected_school_id=school.id)
    return Response(content=data, media_type=content_type, headers={"Cache-Control": "public, max-age=300"})


@router.get("/public-signature/{school_id}")
def get_school_signature(school_id: str, db: Session = Depends(get_db)):
    school = db.query(School).filter(School.id == school_id, School.deleted_at.is_(None)).first()
    if not school or not school.signature_key:
        raise HTTPException(status_code=404, detail="Signature not uploaded")
    data, content_type = storage_service.read_bytes(school.signature_key, expected_school_id=school.id)
    return Response(content=data, media_type=content_type, headers={"Cache-Control": "public, max-age=300"})


@router.get("/files/{file_key:path}")
def download_private_file(
    file_key: str,
    ctx: AuthContext = Depends(require_school_context),
):
    data, content_type = storage_service.read_bytes(file_key, expected_school_id=ctx.school_id)
    return Response(content=data, media_type=content_type)


@router.get("/roles-matrix")
def get_roles_matrix(ctx: AuthContext = Depends(require_permission("settings.read"))):
    return {role: sorted(list(perms)) for role, perms in ROLE_PERMISSIONS.items() if role != "platform_super_admin"}


@router.get("/audit-logs")
def get_school_audit_logs(
    limit: int = 100,
    ctx: AuthContext = Depends(require_permission("audit.read")),
    db: Session = Depends(get_db),
):
    logs = (
        db.query(AuditLog)
        .filter(AuditLog.school_id == ctx.school_id)
        .order_by(AuditLog.created_at.desc())
        .limit(min(limit, 300))
        .all()
    )
    return [
        {
            "id": l.id,
            "user_id": l.user_id,
            "action": l.action,
            "entity_type": l.entity_type,
            "entity_id": l.entity_id,
            "details": l.details,
            "ip_address": l.ip_address,
            "created_at": l.created_at.isoformat(),
        }
        for l in logs
    ]
