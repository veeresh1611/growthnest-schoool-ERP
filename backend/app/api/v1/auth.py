from datetime import timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, EmailStr, Field, model_validator
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.core.config import settings
from app.core.database import get_db, utcnow
from app.core.permissions import (
    ALL_ROLES,
    BLOCKED_PORTAL_ROLES,
    ROLE_PLATFORM_SUPER_ADMIN,
    AuthContext,
    get_current_context,
    require_permission,
)
from app.core.security import (
    create_access_token,
    create_mfa_challenge_token,
    decode_token,
    generate_refresh_token,
    generate_totp_secret,
    get_totp_provisioning_uri,
    hash_password,
    hash_token,
    login_rate_limiter,
    verify_password,
    verify_totp_code,
)
from app.models.academics import AcademicYear
from app.models.core import (
    PasswordResetToken,
    RefreshToken,
    School,
    SchoolSetting,
    User,
    UserSchoolMembership,
)
from app.services.account_service import create_school_user_account

router = APIRouter(prefix="/auth", tags=["Authentication & Sessions"])


class LoginRequest(BaseModel):
    identifier: Optional[str] = None  # Email, admin@schoolcode, or internal Login ID (ACC001/TCH001/PAR001/STU001)
    email: Optional[str] = None       # Backward-compatible alias for identifier
    password: str = Field(min_length=6, max_length=128)
    school_code: Optional[str] = None

    @model_validator(mode="after")
    def ensure_identifier(self):
        val = (self.identifier or self.email or "").strip()
        if not val:
            raise ValueError("Please enter your Login ID or Email address")
        self.identifier = val
        return self


class MfaVerifyRequest(BaseModel):
    challenge_token: str
    code: str = Field(min_length=6, max_length=8)


class RefreshRequest(BaseModel):
    refresh_token: Optional[str] = None


class SwitchSchoolRequest(BaseModel):
    school_id: str


class PasswordResetRequestIn(BaseModel):
    email: Optional[EmailStr] = None
    identifier: Optional[str] = None


class PasswordResetConfirmIn(BaseModel):
    token: str
    new_password: str = Field(min_length=8, max_length=128)


class ChangePasswordIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class MfaEnableConfirmIn(BaseModel):
    code: str = Field(min_length=6, max_length=8)


class CreateSchoolUserIn(BaseModel):
    email: Optional[EmailStr] = None
    full_name: str = Field(min_length=2, max_length=180)
    phone: Optional[str] = None
    password: Optional[str] = Field(default=None, min_length=8, max_length=128)
    role: str


def _issue_session_tokens(
    db: Session,
    user: User,
    role: str,
    school_id: Optional[str],
    request: Request,
    login_id: Optional[str] = None,
) -> dict:
    access_token = create_access_token(
        user_id=user.id,
        email=user.email or login_id or user.username or "",
        role=role,
        school_id=school_id,
        mfa_verified=True,
    )
    raw_refresh, hashed_refresh = generate_refresh_token()
    rt = RefreshToken(
        user_id=user.id,
        school_id=school_id,
        role=role,
        token_hash=hashed_refresh,
        expires_at=utcnow() + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent", "")[:250],
    )
    db.add(rt)
    user.last_login_at = utcnow()
    db.commit()
    return {
        "access_token": access_token,
        "refresh_token": raw_refresh,
        "token_type": "bearer",
        "expires_in_minutes": settings.ACCESS_TOKEN_EXPIRE_MINUTES,
        "role": role,
        "school_id": school_id,
        "login_id": login_id or user.username or user.email,
        "must_change_password": bool(user.must_change_password),
    }


def _resolve_login_target(db: Session, identifier: str, school_code: Optional[str]):
    """
    Resolves an identifier (email, admin@schoolcode, or internal Login ID like TCH001/ACC001/PAR001/STU001)
    to (user, membership_or_None, school_or_None).
    """
    ident = identifier.strip()
    ident_lower = ident.lower()
    ident_upper = ident.upper()
    code_filter = school_code.strip().upper() if school_code and school_code.strip() else None

    # 1. Exact email or global username match
    user = (
        db.query(User)
        .filter((func.lower(User.email) == ident_lower) | (func.lower(User.username) == ident_lower))
        .first()
    )
    if user:
        if user.is_platform_super_admin and not code_filter:
            return user, None, None
        q = (
            db.query(UserSchoolMembership, School)
            .join(School, School.id == UserSchoolMembership.school_id)
            .filter(
                UserSchoolMembership.user_id == user.id,
                School.deleted_at.is_(None),
            )
        )
        if code_filter:
            q = q.filter(func.upper(School.code) == code_filter)
        rows = q.order_by(UserSchoolMembership.is_default.desc()).all()
        if rows:
            return user, rows[0][0], rows[0][1]
        if user.is_platform_super_admin:
            return user, None, None
        return user, None, None

    # 2. School-scoped internal Login ID lookup (e.g., admin@sps, ACC001, TCH001, PAR001, STU001)
    q = (
        db.query(User, UserSchoolMembership, School)
        .join(UserSchoolMembership, UserSchoolMembership.user_id == User.id)
        .join(School, School.id == UserSchoolMembership.school_id)
        .filter(
            func.upper(UserSchoolMembership.login_id) == ident_upper,
            School.deleted_at.is_(None),
        )
    )
    if code_filter:
        q = q.filter(func.upper(School.code) == code_filter)
    matches = q.all()
    if len(matches) == 1:
        return matches[0]
    if len(matches) > 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Multiple schools have this Login ID. Please also enter your School Code (e.g. SPS or OIS).",
        )

    return None, None, None


def _build_me_payload(db: Session, ctx: AuthContext) -> dict:
    user = db.query(User).filter(User.id == ctx.user_id).first()
    memberships = (
        db.query(UserSchoolMembership, School)
        .join(School, School.id == UserSchoolMembership.school_id)
        .filter(
            UserSchoolMembership.user_id == ctx.user_id,
            UserSchoolMembership.is_active == True,  # noqa: E712
            School.deleted_at.is_(None),
        )
        .all()
    )
    school_list = [
        {
            "school_id": sch.id,
            "code": sch.code,
            "name": sch.name,
            "board_type": sch.board_type,
            "logo_url": f"/api/v1/settings/public-logo/{sch.id}" if sch.logo_key else None,
            "role": mem.role,
            "login_id": mem.login_id,
            "status": sch.status,
        }
        for mem, sch in memberships
    ]

    active_school = None
    academic_years = []
    school_settings = None

    if ctx.school_id:
        sch = db.query(School).filter(School.id == ctx.school_id).first()
        if sch:
            active_school = {
                "id": sch.id,
                "code": sch.code,
                "slug": sch.slug,
                "name": sch.name,
                "tagline": sch.tagline,
                "board_type": sch.board_type,
                "affiliation_no": sch.affiliation_no,
                "udise_code": sch.udise_code,
                "address": sch.address,
                "city": sch.city,
                "state": sch.state,
                "pincode": sch.pincode,
                "phone": sch.phone,
                "email": sch.email,
                "website": sch.website,
                "principal_name": sch.principal_name,
                "logo_url": f"/api/v1/settings/public-logo/{sch.id}" if sch.logo_key else None,
                "signature_url": f"/api/v1/settings/public-signature/{sch.id}" if sch.signature_key else None,
                "status": sch.status,
            }
            years = (
                db.query(AcademicYear)
                .filter(AcademicYear.school_id == sch.id)
                .order_by(AcademicYear.start_date.desc())
                .all()
            )
            academic_years = [
                {
                    "id": y.id,
                    "name": y.name,
                    "start_date": y.start_date.isoformat(),
                    "end_date": y.end_date.isoformat(),
                    "is_current": y.is_current,
                    "status": y.status,
                }
                for y in years
            ]
            st = db.query(SchoolSetting).filter(SchoolSetting.school_id == sch.id).first()
            if st:
                school_settings = {
                    "receipt_prefix": st.receipt_prefix,
                    "currency_symbol": st.currency_symbol,
                    "date_format": st.date_format,
                    "student_portal_show_fees": st.student_portal_show_fees,
                    "min_attendance_percent": float(st.min_attendance_percent),
                }

    return {
        "user": {
            "id": user.id,
            "email": user.email,
            "login_id": ctx.login_id,
            "full_name": user.full_name,
            "phone": user.phone,
            "role": ctx.role,
            "is_platform_super_admin": user.is_platform_super_admin,
            "must_change_password": bool(user.must_change_password),
            "mfa_enabled": user.mfa_enabled,
        },
        "active_school": active_school,
        "school_settings": school_settings,
        "academic_years": academic_years,
        "memberships": school_list,
        "permissions": sorted(list(ctx.permissions)),
        "demo_mode": settings.DEMO_MODE,
        "app_name": settings.APP_NAME,
    }


@router.post("/login")
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    ip = request.client.host if request.client else "unknown"
    ident = payload.identifier.strip()
    rate_key = f"login:{ip}:{ident.lower()}"
    allowed, retry_after = login_rate_limiter.check_and_record(
        rate_key,
        max_requests=settings.LOGIN_RATE_LIMIT_MAX_ATTEMPTS,
        window_seconds=settings.LOGIN_RATE_LIMIT_WINDOW_SECONDS,
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many login attempts. Please try again in {retry_after} seconds.",
        )

    user, membership, school = _resolve_login_target(db, ident, payload.school_code)
    if not user or not verify_password(payload.password, user.password_hash):
        record_audit_log(
            db,
            action="auth.login_failed",
            entity_type="user",
            details={"identifier": ident},
            ip_address=ip,
            user_agent=request.headers.get("user-agent", "")[:250],
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Login ID / Email or password",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This user account has been deactivated. Contact your school administrator.",
        )

    role: str
    school_id: Optional[str] = None
    login_id: Optional[str] = None

    if user.is_platform_super_admin and not membership:
        role = ROLE_PLATFORM_SUPER_ADMIN
        login_id = user.email or user.username
    else:
        if not membership or not school:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="No active school membership found for this account",
            )
        if not membership.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your account for this school has been deactivated.",
            )
        if membership.role in BLOCKED_PORTAL_ROLES:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This School Administration ERP is exclusively for internal school administrators and staff. Parent and Student portals are disabled.",
            )
        if school.status != "active":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"School '{school.name}' is currently {school.status}. Contact GrowthNest support.",
            )
        role = membership.role
        school_id = school.id
        login_id = membership.login_id or user.email

    login_rate_limiter.reset(rate_key)

    if user.mfa_enabled and user.mfa_secret:
        challenge = create_mfa_challenge_token(user.id, user.email or login_id or "", school_id, role)
        return {
            "mfa_required": True,
            "challenge_token": challenge,
            "message": "Enter the 6-digit code from your authenticator app.",
        }

    tokens = _issue_session_tokens(db, user, role, school_id, request, login_id=login_id)
    record_audit_log(
        db,
        action="auth.login_success",
        entity_type="user",
        entity_id=user.id,
        school_id=school_id,
        user_id=user.id,
        details={"role": role, "login_id": login_id},
        ip_address=ip,
        user_agent=request.headers.get("user-agent", "")[:250],
    )
    db.commit()
    return {"mfa_required": False, **tokens}


@router.post("/mfa/verify")
def verify_mfa_login(payload: MfaVerifyRequest, request: Request, db: Session = Depends(get_db)):
    try:
        data = decode_token(payload.challenge_token)
    except Exception:
        raise HTTPException(status_code=401, detail="MFA challenge expired or invalid")

    if data.get("type") != "mfa_challenge":
        raise HTTPException(status_code=400, detail="Invalid challenge token type")

    user = db.query(User).filter(User.id == data["sub"], User.is_active == True).first()  # noqa: E712
    if not user or not user.mfa_secret:
        raise HTTPException(status_code=401, detail="User not configured for MFA")

    if not verify_totp_code(user.mfa_secret, payload.code):
        raise HTTPException(status_code=401, detail="Invalid authenticator code")

    tokens = _issue_session_tokens(db, user, data["role"], data.get("school_id"), request)
    record_audit_log(
        db,
        action="auth.mfa_login_success",
        entity_type="user",
        entity_id=user.id,
        school_id=data.get("school_id"),
        user_id=user.id,
    )
    db.commit()
    return {"mfa_required": False, **tokens}


@router.post("/mfa/setup")
def setup_mfa(ctx: AuthContext = Depends(get_current_context), db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == ctx.user_id).first()
    secret = generate_totp_secret()
    user.mfa_secret = secret
    user.mfa_enabled = False
    db.commit()
    return {
        "secret": secret,
        "provisioning_uri": get_totp_provisioning_uri(secret, user.email or ctx.login_id or user.full_name),
        "message": "Scan the URI in Google Authenticator / Authy and confirm with a 6-digit code.",
    }


@router.post("/mfa/enable")
def enable_mfa(
    payload: MfaEnableConfirmIn,
    ctx: AuthContext = Depends(get_current_context),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == ctx.user_id).first()
    if not user or not user.mfa_secret:
        raise HTTPException(status_code=400, detail="Run MFA setup first")
    if not verify_totp_code(user.mfa_secret, payload.code):
        raise HTTPException(status_code=400, detail="Invalid verification code")
    user.mfa_enabled = True
    record_audit_log(db, action="auth.mfa_enabled", entity_type="user", entity_id=user.id, ctx=ctx)
    db.commit()
    return {"mfa_enabled": True, "message": "Two-factor authentication enabled successfully."}


@router.post("/mfa/disable")
def disable_mfa(ctx: AuthContext = Depends(get_current_context), db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == ctx.user_id).first()
    user.mfa_enabled = False
    user.mfa_secret = None
    record_audit_log(db, action="auth.mfa_disabled", entity_type="user", entity_id=user.id, ctx=ctx)
    db.commit()
    return {"mfa_enabled": False}


@router.post("/refresh")
def refresh_session(payload: RefreshRequest, request: Request, db: Session = Depends(get_db)):
    if not payload.refresh_token:
        raise HTTPException(status_code=401, detail="Refresh token is required")
    hashed = hash_token(payload.refresh_token)
    rt = (
        db.query(RefreshToken)
        .filter(RefreshToken.token_hash == hashed, RefreshToken.revoked_at.is_(None))
        .first()
    )
    now = utcnow()
    if not rt or rt.expires_at.replace(tzinfo=timezone.utc) < now:
        raise HTTPException(status_code=401, detail="Refresh token expired or revoked")

    user = db.query(User).filter(User.id == rt.user_id, User.is_active == True).first()  # noqa: E712
    if not user:
        raise HTTPException(status_code=401, detail="User inactive")

    rt.revoked_at = now
    return _issue_session_tokens(db, user, rt.role, rt.school_id, request)


@router.post("/logout")
def logout(
    payload: Optional[RefreshRequest] = None,
    ctx: AuthContext = Depends(get_current_context),
    db: Session = Depends(get_db),
):
    now = utcnow()
    if payload and payload.refresh_token:
        rt = db.query(RefreshToken).filter(RefreshToken.token_hash == hash_token(payload.refresh_token)).first()
        if rt:
            rt.revoked_at = now
    else:
        db.query(RefreshToken).filter(
            RefreshToken.user_id == ctx.user_id, RefreshToken.revoked_at.is_(None)
        ).update({"revoked_at": now})
    record_audit_log(db, action="auth.logout", entity_type="user", entity_id=ctx.user_id, ctx=ctx)
    db.commit()
    return {"message": "Logged out securely"}


@router.get("/me")
def get_me(ctx: AuthContext = Depends(get_current_context), db: Session = Depends(get_db)):
    return _build_me_payload(db, ctx)


@router.post("/switch-school")
def switch_school(
    payload: SwitchSchoolRequest,
    request: Request,
    ctx: AuthContext = Depends(get_current_context),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == ctx.user_id).first()
    if payload.school_id == "platform":
        if not user.is_platform_super_admin:
            raise HTTPException(status_code=403, detail="Platform Super Admin access denied")
        return _issue_session_tokens(db, user, ROLE_PLATFORM_SUPER_ADMIN, None, request)

    membership = (
        db.query(UserSchoolMembership)
        .filter(
            UserSchoolMembership.user_id == user.id,
            UserSchoolMembership.school_id == payload.school_id,
            UserSchoolMembership.is_active == True,  # noqa: E712
        )
        .first()
    )
    if not membership:
        raise HTTPException(status_code=403, detail="You do not belong to the requested school")

    school = db.query(School).filter(School.id == payload.school_id, School.status == "active").first()
    if not school:
        raise HTTPException(status_code=403, detail="Requested school is inactive or suspended")

    return _issue_session_tokens(db, user, membership.role, school.id, request, login_id=membership.login_id)


@router.post("/password-reset/request")
def request_password_reset(payload: PasswordResetRequestIn, db: Session = Depends(get_db)):
    ident = (payload.identifier or payload.email or "").strip()
    user, _, _ = _resolve_login_target(db, ident, None) if ident else (None, None, None)
    reset_token_preview = None
    if user:
        raw, hashed = generate_refresh_token()
        pr = PasswordResetToken(
            user_id=user.id,
            token_hash=hashed,
            expires_at=utcnow() + timedelta(hours=1),
        )
        db.add(pr)
        record_audit_log(db, action="auth.password_reset_requested", entity_type="user", entity_id=user.id)
        db.commit()
        if settings.APP_ENV == "development":
            reset_token_preview = raw
    return {
        "message": "If an account exists with this Login ID or email, password reset instructions have been generated.",
        "dev_reset_token": reset_token_preview,
        "email_provider_note": "Configure SMTP/Email provider in Communication Integrations to send live emails.",
    }


@router.post("/password-reset/confirm")
def confirm_password_reset(payload: PasswordResetConfirmIn, db: Session = Depends(get_db)):
    hashed = hash_token(payload.token)
    pr = (
        db.query(PasswordResetToken)
        .filter(PasswordResetToken.token_hash == hashed, PasswordResetToken.used_at.is_(None))
        .first()
    )
    now = utcnow()
    if not pr or pr.expires_at.replace(tzinfo=timezone.utc) < now:
        raise HTTPException(status_code=400, detail="Reset token is invalid or expired")

    user = db.query(User).filter(User.id == pr.user_id).first()
    user.password_hash = hash_password(payload.new_password)
    user.must_change_password = False
    pr.used_at = now
    db.query(RefreshToken).filter(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None)).update(
        {"revoked_at": now}
    )
    record_audit_log(db, action="auth.password_reset_completed", entity_type="user", entity_id=user.id)
    db.commit()
    return {"message": "Password updated successfully. Please sign in with your new password."}


@router.post("/change-password")
def change_password(
    payload: ChangePasswordIn,
    ctx: AuthContext = Depends(get_current_context),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == ctx.user_id).first()
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    if payload.current_password == payload.new_password:
        raise HTTPException(status_code=400, detail="New password must be different from temporary/current password")
    user.password_hash = hash_password(payload.new_password)
    user.must_change_password = False
    user.temp_password_issued_at = None
    record_audit_log(db, action="auth.password_changed", entity_type="user", entity_id=user.id, ctx=ctx)
    db.commit()
    return {"message": "Password changed successfully", "must_change_password": False}


# Backward-compatible school-users endpoints (enhanced version also lives at /api/v1/users)
@router.get("/school-users")
def list_school_users(
    ctx: AuthContext = Depends(require_permission("users.manage")),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(UserSchoolMembership, User)
        .join(User, User.id == UserSchoolMembership.user_id)
        .filter(UserSchoolMembership.school_id == ctx.school_id)
        .order_by(User.full_name.asc())
        .all()
    )
    return [
        {
            "membership_id": mem.id,
            "user_id": u.id,
            "login_id": mem.login_id or u.email,
            "full_name": u.full_name,
            "email": u.email,
            "phone": u.phone,
            "role": mem.role,
            "is_active": mem.is_active and u.is_active,
            "must_change_password": bool(u.must_change_password),
            "mfa_enabled": u.mfa_enabled,
            "last_login_at": u.last_login_at.isoformat() if u.last_login_at else None,
        }
        for mem, u in rows
    ]


@router.post("/school-users", status_code=201)
def create_school_user(
    payload: CreateSchoolUserIn,
    ctx: AuthContext = Depends(require_permission("users.manage")),
    db: Session = Depends(get_db),
):
    if payload.role not in ALL_ROLES or payload.role == ROLE_PLATFORM_SUPER_ADMIN:
        raise HTTPException(status_code=400, detail="Invalid school role")
    school = db.query(School).filter(School.id == ctx.school_id).first()
    user, mem, temp_pwd = create_school_user_account(
        db=db,
        school=school,
        full_name=payload.full_name,
        role=payload.role,
        email=payload.email,
        phone=payload.phone,
        raw_password=payload.password,
        force_password_change=True,
    )
    record_audit_log(
        db,
        action="users.created",
        entity_type="user_school_membership",
        entity_id=user.id,
        details={"login_id": mem.login_id, "role": payload.role},
        ctx=ctx,
    )
    db.commit()
    return {
        "user_id": user.id,
        "membership_id": mem.id,
        "login_id": mem.login_id,
        "email": user.email,
        "role": mem.role,
        "full_name": user.full_name,
        "temporary_password": temp_pwd,
        "must_change_password": True,
    }
