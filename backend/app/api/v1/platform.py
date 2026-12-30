import json
import re
from datetime import date, timedelta
from decimal import Decimal
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.core.config import settings
from app.core.database import get_db, utcnow
from app.core.permissions import (
    PERMISSION_CATALOG,
    ROLE_SCHOOL_ADMIN,
    SCHOOL_MANAGEABLE_ROLES,
    VALID_SCHOOL_PERMISSIONS,
    AuthContext,
    require_platform_admin,
    resolve_role_permissions,
)
from app.core.security import hash_password
from app.models.academics import AcademicYear, SchoolBoardConfig
from app.models.core import (
    AuditLog,
    PlatformAnnouncement,
    RefreshToken,
    RolePermissionConfig,
    School,
    SchoolSetting,
    SchoolSubscription,
    SubscriptionPlan,
    User,
    UserSchoolMembership,
)
from app.models.fees import FeePayment
from app.models.operations import StaffProfile
from app.models.students import Student
from app.services.account_service import create_school_user_account, generate_temp_password

router = APIRouter(prefix="/platform", tags=["Platform Super Admin"])


class OnboardSchoolIn(BaseModel):
    name: str = Field(min_length=3, max_length=200)
    code: str = Field(min_length=2, max_length=30)
    board_type: str = "CBSE"  # CBSE | ICSE | State Board | Other
    affiliation_no: Optional[str] = None
    udise_code: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[EmailStr] = None
    principal_name: Optional[str] = None
    academic_year_name: Optional[str] = None
    academic_year_start: Optional[date] = None
    academic_year_end: Optional[date] = None
    plan_id: Optional[str] = None
    billing_cycle: str = "annual"
    custom_price_inr: Optional[Decimal] = None
    subscription_status: str = "active"
    admin_full_name: str = Field(min_length=2, max_length=180)
    admin_email: Optional[EmailStr] = None  # optional real email! Login ID admin@<code> is always generated
    admin_password: Optional[str] = Field(default=None, min_length=8, max_length=128)
    admin_phone: Optional[str] = None


class SchoolStatusUpdateIn(BaseModel):
    status: str  # active | suspended | deactivated | trial
    reason: Optional[str] = None


class SubscriptionPlanIn(BaseModel):
    name: str
    code: str
    price_monthly_inr: Decimal = Decimal("0.00")
    price_annual_inr: Decimal = Decimal("0.00")
    max_students: int = 500
    max_staff: int = 100
    max_storage_gb: int = 10
    features_json: Optional[str] = None


class SubscriptionPlanUpdateIn(BaseModel):
    name: Optional[str] = None
    price_monthly_inr: Optional[Decimal] = None
    price_annual_inr: Optional[Decimal] = None
    max_students: Optional[int] = None
    max_staff: Optional[int] = None
    max_storage_gb: Optional[int] = None
    is_active: Optional[bool] = None


class AssignSubscriptionIn(BaseModel):
    plan_id: str
    billing_cycle: str = "annual"
    amount_inr: Decimal
    start_date: date
    end_date: date
    status: str = "active"


class PlatformAnnouncementIn(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    body: str = Field(min_length=3)
    severity: str = "info"


class PlatformRolePermissionsUpdateIn(BaseModel):
    permissions: List[str]


@router.get("/overview")
def platform_overview(
    ctx: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    total_schools = db.query(func.count(School.id)).filter(School.deleted_at.is_(None)).scalar() or 0
    active_schools = (
        db.query(func.count(School.id))
        .filter(School.deleted_at.is_(None), School.status == "active")
        .scalar()
        or 0
    )
    inactive_schools = total_schools - active_schools
    total_students = (
        db.query(func.count(Student.id)).filter(Student.deleted_at.is_(None)).scalar() or 0
    )
    total_teachers = (
        db.query(func.count(StaffProfile.id))
        .filter(StaffProfile.deleted_at.is_(None), StaffProfile.is_teaching == True)  # noqa: E712
        .scalar()
        or 0
    )
    total_users = db.query(func.count(UserSchoolMembership.id)).scalar() or 0
    total_storage_bytes = (
        db.query(func.coalesce(func.sum(School.storage_used_bytes), 0))
        .filter(School.deleted_at.is_(None))
        .scalar()
        or 0
    )
    active_subs_revenue = (
        db.query(func.coalesce(func.sum(SchoolSubscription.amount_inr), 0))
        .filter(SchoolSubscription.status == "active")
        .scalar()
        or Decimal("0.00")
    )

    schools = db.query(School).filter(School.deleted_at.is_(None)).order_by(School.created_at.desc()).all()
    school_breakdown = []
    for s in schools:
        stu_cnt = db.query(func.count(Student.id)).filter(Student.school_id == s.id, Student.deleted_at.is_(None)).scalar() or 0
        tch_cnt = db.query(func.count(StaffProfile.id)).filter(StaffProfile.school_id == s.id, StaffProfile.is_teaching == True, StaffProfile.deleted_at.is_(None)).scalar() or 0  # noqa: E712
        usr_cnt = db.query(func.count(UserSchoolMembership.id)).filter(UserSchoolMembership.school_id == s.id, UserSchoolMembership.is_active == True).scalar() or 0  # noqa: E712
        admin_row = (
            db.query(UserSchoolMembership, User)
            .join(User, User.id == UserSchoolMembership.user_id)
            .filter(UserSchoolMembership.school_id == s.id, UserSchoolMembership.role == ROLE_SCHOOL_ADMIN)
            .first()
        )
        sub = (
            db.query(SchoolSubscription, SubscriptionPlan)
            .join(SubscriptionPlan, SubscriptionPlan.id == SchoolSubscription.plan_id)
            .filter(SchoolSubscription.school_id == s.id)
            .order_by(SchoolSubscription.end_date.desc())
            .first()
        )
        school_breakdown.append({
            "id": s.id,
            "code": s.code,
            "name": s.name,
            "board_type": s.board_type,
            "city": s.city,
            "state": s.state,
            "status": s.status,
            "students_count": stu_cnt,
            "teachers_count": tch_cnt,
            "users_count": usr_cnt,
            "admin_login_id": admin_row[0].login_id if admin_row else None,
            "admin_email": admin_row[1].email if admin_row else None,
            "admin_name": admin_row[1].full_name if admin_row else None,
            "storage_used_mb": round((s.storage_used_bytes or 0) / (1024 * 1024), 2),
            "plan_id": sub[1].id if sub else None,
            "plan_name": sub[1].name if sub else "Unassigned",
            "subscription_amount_inr": float(sub[0].amount_inr) if sub else 0.0,
            "billing_cycle": sub[0].billing_cycle if sub else "annual",
            "subscription_status": sub[0].status if sub else "none",
            "subscription_end": sub[0].end_date.isoformat() if sub else None,
            "logo_url": f"/api/v1/settings/public-logo/{s.id}" if s.logo_key else None,
        })

    return {
        "kpis": {
            "total_schools": total_schools,
            "active_schools": active_schools,
            "inactive_schools": inactive_schools,
            "total_students": total_students,
            "total_teachers": total_teachers,
            "total_users": total_users,
            "total_storage_mb": round(total_storage_bytes / (1024 * 1024), 2),
            "annual_subscription_value_inr": float(active_subs_revenue),
        },
        "schools": school_breakdown,
        "health": {
            "status": "healthy",
            "database_engine": "PostgreSQL (RLS Ready)" if settings.is_postgres else "SQLite Dev Preview (PostgreSQL RLS Ready)",
            "storage_backend": settings.STORAGE_BACKEND.upper(),
            "environment": settings.APP_ENV,
            "demo_mode": settings.DEMO_MODE,
        },
    }


@router.get("/schools")
def list_schools(
    search: Optional[str] = Query(None),
    status_filter: Optional[str] = Query(None),
    ctx: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    q = db.query(School).filter(School.deleted_at.is_(None))
    if search:
        like = f"%{search.strip()}%"
        q = q.filter((School.name.ilike(like)) | (School.code.ilike(like)) | (School.city.ilike(like)))
    if status_filter:
        q = q.filter(School.status == status_filter)
    schools = q.order_by(School.created_at.desc()).all()
    return [
        {
            "id": s.id,
            "code": s.code,
            "slug": s.slug,
            "name": s.name,
            "board_type": s.board_type,
            "affiliation_no": s.affiliation_no,
            "city": s.city,
            "state": s.state,
            "phone": s.phone,
            "email": s.email,
            "status": s.status,
            "storage_used_mb": round((s.storage_used_bytes or 0) / (1024 * 1024), 2),
            "logo_url": f"/api/v1/settings/public-logo/{s.id}" if s.logo_key else None,
            "created_at": s.created_at.isoformat(),
        }
        for s in schools
    ]


@router.post("/schools", status_code=201)
def onboard_school(
    payload: OnboardSchoolIn,
    ctx: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    code = re.sub(r"[^A-Z0-9]", "", payload.code.strip().upper())
    if len(code) < 2:
        raise HTTPException(status_code=400, detail="School code must have at least 2 alphanumeric characters")
    slug = re.sub(r"[^a-z0-9]+", "-", payload.name.lower()).strip("-")
    if db.query(School).filter((School.code == code) | (School.slug == slug)).first():
        raise HTTPException(status_code=409, detail="School code or name slug already exists")

    school = School(
        code=code,
        slug=slug,
        name=payload.name.strip(),
        board_type=payload.board_type,
        affiliation_no=payload.affiliation_no,
        udise_code=payload.udise_code,
        address=payload.address,
        city=payload.city,
        state=payload.state,
        pincode=payload.pincode,
        phone=payload.phone,
        email=payload.email,
        principal_name=payload.principal_name,
        status="active",
    )
    db.add(school)
    db.flush()

    today = date.today()
    ay_start_year = today.year if today.month >= 4 else today.year - 1
    ay_name = (payload.academic_year_name or "").strip() or f"{ay_start_year}-{str(ay_start_year + 1)[-2:]}"
    ay_start = payload.academic_year_start or date(ay_start_year, 4, 1)
    ay_end = payload.academic_year_end or date(ay_start_year + 1, 3, 31)

    db.add(SchoolSetting(school_id=school.id, receipt_prefix=f"{code}/{ay_name}/", receipt_next_seq=1001))

    ay = AcademicYear(
        school_id=school.id,
        name=ay_name,
        start_date=ay_start,
        end_date=ay_end,
        is_current=True,
        status="active",
    )
    db.add(ay)
    db.flush()

    db.add(
        SchoolBoardConfig(
            school_id=school.id,
            academic_year_id=ay.id,
            board_name=payload.board_type,
            affiliation_code=payload.affiliation_no,
        )
    )

    # Auto-generate School Admin Login ID (admin@<schoolcode>) & secure temp password
    admin_user, admin_mem, temp_pwd = create_school_user_account(
        db=db,
        school=school,
        full_name=payload.admin_full_name,
        role=ROLE_SCHOOL_ADMIN,
        email=payload.admin_email,
        phone=payload.admin_phone,
        raw_password=payload.admin_password,
        force_password_change=True,
    )

    plan_name = "Unassigned"
    if payload.plan_id:
        plan = db.query(SubscriptionPlan).filter(SubscriptionPlan.id == payload.plan_id).first()
        if plan:
            plan_name = plan.name
            default_amt = plan.price_monthly_inr if payload.billing_cycle == "monthly" else plan.price_annual_inr
            amt = payload.custom_price_inr if payload.custom_price_inr is not None else default_amt
            db.add(
                SchoolSubscription(
                    school_id=school.id,
                    plan_id=plan.id,
                    status=payload.subscription_status,
                    billing_cycle=payload.billing_cycle,
                    amount_inr=amt,
                    start_date=today,
                    end_date=today + timedelta(days=30 if payload.billing_cycle == "monthly" else 365),
                )
            )

    record_audit_log(
        db,
        action="platform.school_onboarded",
        entity_type="school",
        entity_id=school.id,
        details={
            "code": school.code,
            "name": school.name,
            "admin_login_id": admin_mem.login_id,
            "admin_email": admin_user.email,
            "plan": plan_name,
        },
        ctx=ctx,
    )
    db.commit()
    return {
        "id": school.id,
        "code": school.code,
        "name": school.name,
        "academic_year": ay_name,
        "plan_name": plan_name,
        "admin_credentials": {
            "user_id": admin_user.id,
            "full_name": admin_user.full_name,
            "login_id": admin_mem.login_id,
            "email": admin_user.email,
            "school_code": school.code,
            "temporary_password": temp_pwd,
            "must_change_password": True,
        },
    }


@router.patch("/schools/{school_id}/status")
def update_school_status(
    school_id: str,
    payload: SchoolStatusUpdateIn,
    ctx: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    if payload.status not in {"active", "suspended", "deactivated", "trial"}:
        raise HTTPException(status_code=400, detail="Status must be active, suspended, deactivated, or trial")
    school = db.query(School).filter(School.id == school_id, School.deleted_at.is_(None)).first()
    if not school:
        raise HTTPException(status_code=404, detail="School not found")
    old_status = school.status
    school.status = payload.status
    if payload.status in {"suspended", "deactivated"}:
        db.query(RefreshToken).filter(
            RefreshToken.school_id == school.id, RefreshToken.revoked_at.is_(None)
        ).update({"revoked_at": utcnow()})
    record_audit_log(
        db,
        action="platform.school_status_changed",
        entity_type="school",
        entity_id=school.id,
        details={"old_status": old_status, "new_status": payload.status, "reason": payload.reason},
        ctx=ctx,
    )
    db.commit()
    return {"id": school.id, "status": school.status}


@router.post("/schools/{school_id}/reset-admin-credentials")
def reset_school_admin_credentials(
    school_id: str,
    ctx: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    school = db.query(School).filter(School.id == school_id, School.deleted_at.is_(None)).first()
    if not school:
        raise HTTPException(status_code=404, detail="School not found")
    row = (
        db.query(UserSchoolMembership, User)
        .join(User, User.id == UserSchoolMembership.user_id)
        .filter(
            UserSchoolMembership.school_id == school.id,
            UserSchoolMembership.role == ROLE_SCHOOL_ADMIN,
        )
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="No School Administrator found for this school")
    mem, admin_user = row
    temp_pwd = generate_temp_password()
    admin_user.password_hash = hash_password(temp_pwd)
    admin_user.must_change_password = True
    admin_user.temp_password_issued_at = utcnow()
    admin_user.is_active = True
    mem.is_active = True

    db.query(RefreshToken).filter(
        RefreshToken.user_id == admin_user.id, RefreshToken.revoked_at.is_(None)
    ).update({"revoked_at": utcnow()})

    record_audit_log(
        db,
        action="platform.school_admin_credentials_reset",
        entity_type="user",
        entity_id=admin_user.id,
        school_id=school.id,
        details={"school_code": school.code, "login_id": mem.login_id},
        ctx=ctx,
    )
    db.commit()
    return {
        "school_name": school.name,
        "school_code": school.code,
        "admin_name": admin_user.full_name,
        "login_id": mem.login_id or admin_user.email,
        "email": admin_user.email,
        "temporary_password": temp_pwd,
        "must_change_password": True,
    }


@router.get("/schools/{school_id}/activity")
def get_school_activity(
    school_id: str,
    ctx: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    school = db.query(School).filter(School.id == school_id, School.deleted_at.is_(None)).first()
    if not school:
        raise HTTPException(status_code=404, detail="School not found")

    role_rows = (
        db.query(UserSchoolMembership.role, func.count(UserSchoolMembership.id))
        .filter(UserSchoolMembership.school_id == school.id)
        .group_by(UserSchoolMembership.role)
        .all()
    )
    users_by_role = {r: cnt for r, cnt in role_rows}
    students_count = db.query(func.count(Student.id)).filter(Student.school_id == school.id, Student.deleted_at.is_(None)).scalar() or 0
    fee_collected = (
        db.query(func.coalesce(func.sum(FeePayment.amount), 0))
        .filter(FeePayment.school_id == school.id, FeePayment.status != "refunded")
        .scalar()
        or Decimal("0.00")
    )
    recent_logs = (
        db.query(AuditLog)
        .filter(AuditLog.school_id == school.id)
        .order_by(AuditLog.created_at.desc())
        .limit(30)
        .all()
    )
    return {
        "school": {
            "id": school.id,
            "code": school.code,
            "name": school.name,
            "board_type": school.board_type,
            "status": school.status,
            "storage_used_mb": round((school.storage_used_bytes or 0) / (1024 * 1024), 2),
        },
        "usage": {
            "total_users": sum(users_by_role.values()),
            "users_by_role": users_by_role,
            "students_count": students_count,
            "total_fees_collected_inr": float(fee_collected),
        },
        "recent_activity": [
            {
                "id": l.id,
                "action": l.action,
                "entity_type": l.entity_type,
                "details": l.details,
                "created_at": l.created_at.isoformat(),
            }
            for l in recent_logs
        ],
    }


@router.get("/roles-permissions")
def get_platform_roles_permissions(
    ctx: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    roles_data = []
    for role in SCHOOL_MANAGEABLE_ROLES:
        perms = sorted(list(resolve_role_permissions(db, role, school_id=None)))
        roles_data.append({"role": role, "permissions": perms})
    return {"catalog": PERMISSION_CATALOG, "roles": roles_data}


@router.put("/roles-permissions/{role_name}")
def update_platform_role_permissions(
    role_name: str,
    payload: PlatformRolePermissionsUpdateIn,
    ctx: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    if role_name not in SCHOOL_MANAGEABLE_ROLES:
        raise HTTPException(status_code=400, detail=f"Cannot modify role '{role_name}'")
    sanitized = sorted(list(set(payload.permissions) & VALID_SCHOOL_PERMISSIONS))
    cfg = (
        db.query(RolePermissionConfig)
        .filter(RolePermissionConfig.school_id.is_(None), RolePermissionConfig.role_name == role_name)
        .first()
    )
    if not cfg:
        cfg = RolePermissionConfig(
            school_id=None,
            role_name=role_name,
            permissions_json=json.dumps(sanitized),
            updated_by_id=ctx.user_id,
        )
        db.add(cfg)
    else:
        cfg.permissions_json = json.dumps(sanitized)
        cfg.updated_by_id = ctx.user_id
    record_audit_log(
        db,
        action="platform.role_permissions_updated",
        entity_type="role_permission_config",
        details={"role": role_name, "permissions_count": len(sanitized)},
        ctx=ctx,
    )
    db.commit()
    return {"role": role_name, "permissions": sanitized}


@router.get("/plans")
def list_plans(
    ctx: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    plans = db.query(SubscriptionPlan).order_by(SubscriptionPlan.price_annual_inr.asc()).all()
    return [
        {
            "id": p.id,
            "name": p.name,
            "code": p.code,
            "price_monthly_inr": float(p.price_monthly_inr),
            "price_annual_inr": float(p.price_annual_inr),
            "max_students": p.max_students,
            "max_staff": p.max_staff,
            "max_storage_gb": p.max_storage_gb,
            "is_active": p.is_active,
        }
        for p in plans
    ]


@router.post("/plans", status_code=201)
def create_plan(
    payload: SubscriptionPlanIn,
    ctx: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    plan = SubscriptionPlan(**payload.model_dump())
    db.add(plan)
    record_audit_log(db, action="platform.plan_created", entity_type="subscription_plan", details={"name": payload.name}, ctx=ctx)
    db.commit()
    return {"id": plan.id, "name": plan.name, "code": plan.code}


@router.put("/plans/{plan_id}")
def update_plan(
    plan_id: str,
    payload: SubscriptionPlanUpdateIn,
    ctx: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    plan = db.query(SubscriptionPlan).filter(SubscriptionPlan.id == plan_id).first()
    if not plan:
        raise HTTPException(status_code=404, detail="Subscription plan not found")
    updates = payload.model_dump(exclude_unset=True)
    for k, v in updates.items():
        setattr(plan, k, v)
    record_audit_log(
        db,
        action="platform.plan_updated",
        entity_type="subscription_plan",
        entity_id=plan.id,
        details=updates,
        ctx=ctx,
    )
    db.commit()
    return {
        "id": plan.id,
        "name": plan.name,
        "price_monthly_inr": float(plan.price_monthly_inr),
        "price_annual_inr": float(plan.price_annual_inr),
        "max_students": plan.max_students,
        "max_staff": plan.max_staff,
        "max_storage_gb": plan.max_storage_gb,
        "is_active": plan.is_active,
    }


@router.delete("/plans/{plan_id}")
def delete_plan(
    plan_id: str,
    ctx: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    plan = db.query(SubscriptionPlan).filter(SubscriptionPlan.id == plan_id).first()
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")
    in_use = db.query(SchoolSubscription).filter(SchoolSubscription.plan_id == plan_id).count()
    if in_use > 0:
        raise HTTPException(status_code=409, detail="Cannot delete a plan currently assigned to one or more schools")
    db.delete(plan)
    record_audit_log(db, action="platform.plan_deleted", entity_type="subscription_plan", entity_id=plan_id, ctx=ctx)
    db.commit()
    return {"deleted": True}


@router.delete("/schools/{school_id}")
def permanently_delete_school(
    school_id: str,
    ctx: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    """Permanently deletes a school, all tenant-scoped records, and users exclusive to that school."""
    school = db.query(School).filter(School.id == school_id).first()
    if not school:
        raise HTTPException(status_code=404, detail="School not found")
    school_name = school.name
    school_code = school.code

    from sqlalchemy import text
    from app.core.database import Base

    # Collect users who belong ONLY to this school so we can permanently delete them too
    member_user_ids = [
        r[0]
        for r in db.query(UserSchoolMembership.user_id)
        .filter(UserSchoolMembership.school_id == school_id)
        .all()
    ]
    exclusive_user_ids = []
    for uid in member_user_ids:
        u = db.query(User).filter(User.id == uid).first()
        if not u or u.is_platform_super_admin:
            continue
        other_mems = (
            db.query(UserSchoolMembership)
            .filter(UserSchoolMembership.user_id == uid, UserSchoolMembership.school_id != school_id)
            .count()
        )
        if other_mems == 0:
            exclusive_user_ids.append(uid)

    # Delete all tables containing school_id in reverse FK dependency order
    for table in reversed(Base.metadata.sorted_tables):
        if table.name == "schools":
            continue
        if "school_id" in table.c and table.name != "audit_logs":
            db.execute(table.delete().where(table.c.school_id == school_id))

    # Delete tokens and exclusive user rows
    if exclusive_user_ids:
        db.query(RefreshToken).filter(RefreshToken.user_id.in_(exclusive_user_ids)).delete(synchronize_session=False)
        from app.models.core import PasswordResetToken
        db.query(PasswordResetToken).filter(PasswordResetToken.user_id.in_(exclusive_user_ids)).delete(synchronize_session=False)
        db.query(User).filter(User.id.in_(exclusive_user_ids)).delete(synchronize_session=False)

    db.delete(school)
    record_audit_log(
        db,
        action="platform.school_permanently_deleted",
        entity_type="school",
        entity_id=school_id,
        details={"code": school_code, "name": school_name, "deleted_users": len(exclusive_user_ids)},
        ctx=ctx,
    )
    db.commit()
    return {"deleted": True, "school_code": school_code, "deleted_users": len(exclusive_user_ids)}


@router.post("/schools/{school_id}/subscription", status_code=201)
def assign_subscription(
    school_id: str,
    payload: AssignSubscriptionIn,
    ctx: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    school = db.query(School).filter(School.id == school_id).first()
    if not school:
        raise HTTPException(status_code=404, detail="School not found")
    sub = SchoolSubscription(school_id=school_id, **payload.model_dump())
    db.add(sub)
    record_audit_log(
        db,
        action="platform.subscription_assigned",
        entity_type="school_subscription",
        entity_id=school_id,
        details={"plan_id": payload.plan_id, "amount_inr": str(payload.amount_inr)},
        ctx=ctx,
    )
    db.commit()
    return {"id": sub.id, "school_id": school_id, "status": sub.status}


@router.get("/announcements")
def list_platform_announcements(
    ctx: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    rows = db.query(PlatformAnnouncement).order_by(PlatformAnnouncement.created_at.desc()).limit(50).all()
    return [
        {
            "id": a.id,
            "title": a.title,
            "body": a.body,
            "severity": a.severity,
            "is_active": a.is_active,
            "created_at": a.created_at.isoformat(),
        }
        for a in rows
    ]


@router.post("/announcements", status_code=201)
def create_platform_announcement(
    payload: PlatformAnnouncementIn,
    ctx: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    ann = PlatformAnnouncement(
        title=payload.title,
        body=payload.body,
        severity=payload.severity,
        created_by_id=ctx.user_id,
    )
    db.add(ann)
    record_audit_log(db, action="platform.announcement_created", entity_type="platform_announcement", details={"title": payload.title}, ctx=ctx)
    db.commit()
    return {"id": ann.id, "title": ann.title}


@router.get("/audit-logs")
def platform_audit_logs(
    limit: int = Query(100, le=500),
    ctx: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    logs = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit).all()
    return [
        {
            "id": l.id,
            "school_id": l.school_id,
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
