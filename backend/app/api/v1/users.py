"""
Dedicated School Admin User Management & School RBAC API (/api/v1/users).
Supports auto-generated Login IDs (ACC001, TCH001, PAR001, STU001, PRI001, STF001),
class/section assignments, parent-student linking, password resets with forced
first-login change, bulk CSV/Excel import, CSV/Excel export, and school-level RBAC config.
"""
import csv
import io
import json
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile
from openpyxl import load_workbook
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.core.database import get_db, utcnow
from app.core.formatting import format_date_in
from app.core.permissions import (
    ACCOUNTANT_BLOCKED_PERMISSIONS,
    BLOCKED_PORTAL_ROLES,
    FEE_AUTHORIZED_ROLES,
    FEE_PERMISSION_KEYS,
    PERMISSION_CATALOG,
    ROLE_ACCOUNTANT,
    ROLE_PARENT,
    ROLE_PLATFORM_SUPER_ADMIN,
    ROLE_SCHOOL_ADMIN,
    ROLE_TEACHER,
    SCHOOL_CUSTOMIZABLE_ROLES,
    SCHOOL_MANAGEABLE_ROLES,
    TEACHER_BLOCKED_PERMISSIONS,
    VALID_SCHOOL_PERMISSIONS,
    AuthContext,
    require_permission,
    resolve_role_permissions,
)
from app.core.security import hash_password
from app.models.academics import SchoolClass, Section
from app.models.core import (
    PasswordResetToken,
    RefreshToken,
    RolePermissionConfig,
    School,
    User,
    UserClassAssignment,
    UserSchoolMembership,
)
from app.models.operations import InAppNotification, StaffProfile
from app.models.students import Student, StudentParentLink
from app.services.account_service import (
    create_school_user_account,
    generate_temp_password,
    link_parent_to_student,
)
from app.services.excel_service import generate_excel_bytes

router = APIRouter(prefix="/users", tags=["School User Management & RBAC"])


class ClassSectionPair(BaseModel):
    class_id: str
    section_id: Optional[str] = None


class CreateUserIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=180)
    role: str
    email: Optional[EmailStr] = None  # optional!
    phone: Optional[str] = None
    password: Optional[str] = Field(default=None, min_length=8, max_length=128)
    class_assignments: List[ClassSectionPair] = []
    linked_student_ids: List[str] = []  # for parent role


class UpdateUserIn(BaseModel):
    full_name: Optional[str] = None
    email: Optional[EmailStr] = None
    phone: Optional[str] = None
    role: Optional[str] = None
    class_assignments: Optional[List[ClassSectionPair]] = None
    linked_student_ids: Optional[List[str]] = None


class UserStatusIn(BaseModel):
    is_active: bool


class SchoolRolePermUpdateIn(BaseModel):
    permissions: List[str]


def _sync_class_assignments(
    db: Session,
    school_id: str,
    user_id: str,
    assignments: List[ClassSectionPair],
) -> None:
    db.query(UserClassAssignment).filter(
        UserClassAssignment.school_id == school_id,
        UserClassAssignment.user_id == user_id,
    ).delete()
    seen = set()
    for pair in assignments:
        key = (pair.class_id, pair.section_id or "")
        if key in seen:
            continue
        seen.add(key)
        db.add(
            UserClassAssignment(
                school_id=school_id,
                user_id=user_id,
                class_id=pair.class_id,
                section_id=pair.section_id or None,
            )
        )


def _ensure_role_assignable(ctx: AuthContext, target_role: str) -> None:
    if target_role == ROLE_PLATFORM_SUPER_ADMIN or target_role not in SCHOOL_MANAGEABLE_ROLES:
        raise HTTPException(status_code=400, detail=f"Invalid or forbidden school role '{target_role}'")
    if target_role == ROLE_SCHOOL_ADMIN and ctx.role != ROLE_SCHOOL_ADMIN and not ctx.is_platform_admin:
        raise HTTPException(status_code=403, detail="Only a School Admin can assign the School Admin role")


def _serialize_school_users(
    db: Session,
    school_id: str,
    search: Optional[str] = None,
    role_filter: Optional[str] = None,
    status_filter: Optional[str] = None,
    class_id: Optional[str] = None,
) -> List[dict]:
    q = (
        db.query(UserSchoolMembership, User)
        .join(User, User.id == UserSchoolMembership.user_id)
        .filter(UserSchoolMembership.school_id == school_id)
    )
    if role_filter and role_filter != "all":
        q = q.filter(UserSchoolMembership.role == role_filter)
    if status_filter == "active":
        q = q.filter(UserSchoolMembership.is_active == True, User.is_active == True)  # noqa: E712
    elif status_filter == "inactive":
        q = q.filter((UserSchoolMembership.is_active == False) | (User.is_active == False))  # noqa: E712
    if search:
        like = f"%{search.strip()}%"
        q = q.filter(
            (User.full_name.ilike(like))
            | (User.email.ilike(like))
            | (User.phone.ilike(like))
            | (UserSchoolMembership.login_id.ilike(like))
        )

    rows = q.order_by(UserSchoolMembership.created_at.desc()).all()

    cls_map = {c.id: c.name for c in db.query(SchoolClass).filter(SchoolClass.school_id == school_id).all()}
    sec_map = {s.id: s.name for s in db.query(Section).filter(Section.school_id == school_id).all()}
    assigns = db.query(UserClassAssignment).filter(UserClassAssignment.school_id == school_id).all()
    assign_by_user = {}
    for a in assigns:
        assign_by_user.setdefault(a.user_id, []).append({
            "class_id": a.class_id,
            "class_name": cls_map.get(a.class_id, ""),
            "section_id": a.section_id,
            "section_name": sec_map.get(a.section_id, "All") if a.section_id else "All",
        })

    stu_map = {s.id: s for s in db.query(Student).filter(Student.school_id == school_id, Student.deleted_at.is_(None)).all()}
    parent_links = db.query(StudentParentLink).filter(StudentParentLink.school_id == school_id).all()
    children_by_parent = {}
    for lnk in parent_links:
        if lnk.student_id in stu_map:
            st = stu_map[lnk.student_id]
            children_by_parent.setdefault(lnk.parent_user_id, []).append({
                "student_id": st.id,
                "full_name": st.full_name,
                "admission_number": st.admission_number,
            })

    out = []
    for mem, u in rows:
        if mem.role in BLOCKED_PORTAL_ROLES:
            continue
        user_assigns = assign_by_user.get(u.id, [])
        if class_id and not any(a["class_id"] == class_id for a in user_assigns):
            continue
        out.append({
            "membership_id": mem.id,
            "user_id": u.id,
            "login_id": mem.login_id or u.email or u.username,
            "full_name": u.full_name,
            "email": u.email,
            "phone": u.phone,
            "role": mem.role,
            "is_active": bool(mem.is_active and u.is_active),
            "must_change_password": bool(u.must_change_password),
            "mfa_enabled": bool(u.mfa_enabled),
            "last_login_at": u.last_login_at.isoformat() if u.last_login_at else None,
            "last_login_display": format_date_in(u.last_login_at) if u.last_login_at else "Never",
            "assigned_classes": user_assigns,
            "linked_children": children_by_parent.get(u.id, []),
            "created_at": mem.created_at.isoformat(),
        })
    return out


@router.get("")
def list_users(
    search: Optional[str] = None,
    role: Optional[str] = None,
    status_filter: Optional[str] = Query(None, alias="status"),
    class_id: Optional[str] = None,
    ctx: AuthContext = Depends(require_permission("users.manage")),
    db: Session = Depends(get_db),
):
    items = _serialize_school_users(db, ctx.school_id, search, role, status_filter, class_id)
    role_counts = {}
    for it in items:
        role_counts[it["role"]] = role_counts.get(it["role"], 0) + 1
    return {
        "total": len(items),
        "active_count": sum(1 for i in items if i["is_active"]),
        "role_counts": role_counts,
        "items": items,
    }


@router.post("", status_code=201)
def create_user(
    payload: CreateUserIn,
    ctx: AuthContext = Depends(require_permission("users.manage")),
    db: Session = Depends(get_db),
):
    _ensure_role_assignable(ctx, payload.role)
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

    if payload.class_assignments:
        _sync_class_assignments(db, ctx.school_id, user.id, payload.class_assignments)

    # Auto-link a StaffProfile for internal staff roles (Teacher/Principal/Accountant) to prevent duplicate data entry
    if payload.role in ("teacher", "principal", "accountant"):
        existing_sp = db.query(StaffProfile).filter(
            StaffProfile.school_id == ctx.school_id, StaffProfile.user_id == user.id
        ).first()
        if not existing_sp:
            from datetime import date as _date
            emp_code = mem.login_id or f"EMP-{user.id[:6].upper()}"
            if db.query(StaffProfile).filter(StaffProfile.school_id == ctx.school_id, StaffProfile.employee_code == emp_code).first():
                emp_code = f"{emp_code}-{user.id[:3].upper()}"
            db.add(
                StaffProfile(
                    school_id=ctx.school_id,
                    user_id=user.id,
                    employee_code=emp_code,
                    full_name=payload.full_name.strip(),
                    email=payload.email or f"{(mem.login_id or 'staff').lower()}@{school.code.lower()}.local",
                    phone=payload.phone or "-",
                    joining_date=_date.today(),
                    is_teaching=(payload.role == "teacher"),
                    status="active",
                )
            )

    record_audit_log(
        db,
        action="users.account_created",
        entity_type="user",
        entity_id=user.id,
        details={"login_id": mem.login_id, "role": mem.role, "classes": len(payload.class_assignments)},
        ctx=ctx,
    )
    db.commit()
    return {
        "membership_id": mem.id,
        "user_id": user.id,
        "full_name": user.full_name,
        "login_id": mem.login_id,
        "school_code": school.code,
        "email": user.email,
        "phone": user.phone,
        "role": mem.role,
        "temporary_password": temp_pwd,
        "must_change_password": True,
    }


@router.put("/{membership_id}")
def update_user(
    membership_id: str,
    payload: UpdateUserIn,
    ctx: AuthContext = Depends(require_permission("users.manage")),
    db: Session = Depends(get_db),
):
    mem = (
        db.query(UserSchoolMembership)
        .filter(UserSchoolMembership.id == membership_id, UserSchoolMembership.school_id == ctx.school_id)
        .first()
    )
    if not mem:
        raise HTTPException(status_code=404, detail="User not found in this school")
    user = db.query(User).filter(User.id == mem.user_id).first()

    old_role = mem.role
    if payload.role and payload.role != mem.role:
        _ensure_role_assignable(ctx, payload.role)
        mem.role = payload.role
        record_audit_log(
            db,
            action="users.role_changed",
            entity_type="user",
            entity_id=user.id,
            details={"login_id": mem.login_id, "old_role": old_role, "new_role": payload.role},
            ctx=ctx,
        )

    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.email is not None:
        clean = payload.email.lower().strip() if payload.email else None
        if clean and clean != user.email:
            if db.query(User).filter(User.email == clean, User.id != user.id).first():
                raise HTTPException(status_code=409, detail="Email is already used by another account")
        user.email = clean
    if payload.phone is not None:
        user.phone = payload.phone.strip() or None

    if payload.class_assignments is not None:
        _sync_class_assignments(db, ctx.school_id, user.id, payload.class_assignments)

    if payload.linked_student_ids is not None and mem.role == ROLE_PARENT:
        db.query(StudentParentLink).filter(
            StudentParentLink.school_id == ctx.school_id,
            StudentParentLink.parent_user_id == user.id,
        ).delete()
        for sid in payload.linked_student_ids:
            st = db.query(Student).filter(Student.id == sid, Student.school_id == ctx.school_id).first()
            if st:
                link_parent_to_student(db, ctx.school_id, user.id, st.id)

    record_audit_log(
        db,
        action="users.updated",
        entity_type="user",
        entity_id=user.id,
        details={"login_id": mem.login_id},
        ctx=ctx,
    )
    db.commit()
    return {"membership_id": mem.id, "login_id": mem.login_id, "role": mem.role, "full_name": user.full_name}


@router.patch("/{membership_id}/status")
def set_user_status(
    membership_id: str,
    payload: UserStatusIn,
    ctx: AuthContext = Depends(require_permission("users.manage")),
    db: Session = Depends(get_db),
):
    mem = (
        db.query(UserSchoolMembership)
        .filter(UserSchoolMembership.id == membership_id, UserSchoolMembership.school_id == ctx.school_id)
        .first()
    )
    if not mem:
        raise HTTPException(status_code=404, detail="User not found in this school")
    if mem.user_id == ctx.user_id and not payload.is_active:
        raise HTTPException(status_code=400, detail="You cannot deactivate your own active administrator account")

    mem.is_active = payload.is_active
    user = db.query(User).filter(User.id == mem.user_id).first()
    # If user only belongs to this school, mirror is_active on user as well
    other_active = (
        db.query(UserSchoolMembership)
        .filter(
            UserSchoolMembership.user_id == user.id,
            UserSchoolMembership.id != mem.id,
            UserSchoolMembership.is_active == True,  # noqa: E712
        )
        .count()
    )
    if not payload.is_active:
        db.query(RefreshToken).filter(
            RefreshToken.user_id == user.id,
            RefreshToken.school_id == ctx.school_id,
            RefreshToken.revoked_at.is_(None),
        ).update({"revoked_at": utcnow()})
        if other_active == 0:
            user.is_active = False
    else:
        user.is_active = True

    record_audit_log(
        db,
        action="users.status_changed",
        entity_type="user",
        entity_id=user.id,
        details={"login_id": mem.login_id, "is_active": payload.is_active},
        ctx=ctx,
    )
    db.commit()
    return {"membership_id": mem.id, "is_active": mem.is_active}


@router.delete("/{membership_id}")
def permanently_delete_user(
    membership_id: str,
    ctx: AuthContext = Depends(require_permission("users.manage")),
    db: Session = Depends(get_db),
):
    """Permanently deletes a user's school membership and account (if exclusive to this school)."""
    mem = (
        db.query(UserSchoolMembership)
        .filter(UserSchoolMembership.id == membership_id, UserSchoolMembership.school_id == ctx.school_id)
        .first()
    )
    if not mem:
        raise HTTPException(status_code=404, detail="User not found in this school")
    if mem.user_id == ctx.user_id:
        raise HTTPException(status_code=400, detail="You cannot permanently delete your own active account")
    user = db.query(User).filter(User.id == mem.user_id).first()
    if user and user.is_platform_super_admin:
        raise HTTPException(status_code=403, detail="Cannot delete a Platform Super Admin account")

    deleted_login_id = mem.login_id
    deleted_name = user.full_name if user else ""
    target_user_id = mem.user_id

    # Clean up school-scoped links & tokens
    db.query(UserClassAssignment).filter(
        UserClassAssignment.school_id == ctx.school_id,
        UserClassAssignment.user_id == target_user_id,
    ).delete(synchronize_session=False)
    db.query(StudentParentLink).filter(
        StudentParentLink.school_id == ctx.school_id,
        StudentParentLink.parent_user_id == target_user_id,
    ).delete(synchronize_session=False)
    db.query(InAppNotification).filter(
        InAppNotification.school_id == ctx.school_id,
        InAppNotification.user_id == target_user_id,
    ).delete(synchronize_session=False)
    db.query(Student).filter(
        Student.school_id == ctx.school_id,
        Student.user_id == target_user_id,
    ).update({"user_id": None}, synchronize_session=False)
    db.query(StaffProfile).filter(
        StaffProfile.school_id == ctx.school_id,
        StaffProfile.user_id == target_user_id,
    ).update({"user_id": None}, synchronize_session=False)
    db.query(RefreshToken).filter(
        RefreshToken.user_id == target_user_id,
        RefreshToken.school_id == ctx.school_id,
    ).delete(synchronize_session=False)

    db.delete(mem)
    db.flush()

    # If user has no remaining memberships in any other school, permanently delete the User row
    other_mems = db.query(UserSchoolMembership).filter(UserSchoolMembership.user_id == target_user_id).count()
    user_deleted = False
    if user and other_mems == 0:
        db.query(RefreshToken).filter(RefreshToken.user_id == target_user_id).delete(synchronize_session=False)
        db.query(PasswordResetToken).filter(PasswordResetToken.user_id == target_user_id).delete(synchronize_session=False)
        try:
            db.delete(user)
            db.flush()
            user_deleted = True
        except Exception:
            # If user is still referenced in historical audit/exam/leave FKs, anonymize & deactivate
            db.rollback()
            mem2 = db.query(UserSchoolMembership).filter(UserSchoolMembership.id == membership_id).first()
            if mem2:
                db.delete(mem2)
            u2 = db.query(User).filter(User.id == target_user_id).first()
            if u2:
                u2.is_active = False
                u2.email = None
                u2.username = f"deleted-{target_user_id[:8]}"
                u2.full_name = f"[Deleted] {deleted_name}"
                user_deleted = True

    record_audit_log(
        db,
        action="users.permanently_deleted",
        entity_type="user",
        entity_id=target_user_id,
        details={"login_id": deleted_login_id, "full_name": deleted_name, "user_removed": user_deleted},
        ctx=ctx,
    )
    db.commit()
    return {"deleted": True, "login_id": deleted_login_id, "user_removed": user_deleted}


@router.post("/{membership_id}/reset-password")
def reset_user_password(
    membership_id: str,
    ctx: AuthContext = Depends(require_permission("users.manage")),
    db: Session = Depends(get_db),
):
    mem = (
        db.query(UserSchoolMembership)
        .filter(UserSchoolMembership.id == membership_id, UserSchoolMembership.school_id == ctx.school_id)
        .first()
    )
    if not mem:
        raise HTTPException(status_code=404, detail="User not found in this school")
    user = db.query(User).filter(User.id == mem.user_id).first()
    school = db.query(School).filter(School.id == ctx.school_id).first()

    temp_pwd = generate_temp_password()
    user.password_hash = hash_password(temp_pwd)
    user.must_change_password = True
    user.temp_password_issued_at = utcnow()
    db.query(RefreshToken).filter(
        RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None)
    ).update({"revoked_at": utcnow()})

    record_audit_log(
        db,
        action="users.password_reset_by_admin",
        entity_type="user",
        entity_id=user.id,
        details={"login_id": mem.login_id},
        ctx=ctx,
    )
    db.commit()
    return {
        "full_name": user.full_name,
        "login_id": mem.login_id or user.email,
        "school_code": school.code,
        "role": mem.role,
        "temporary_password": temp_pwd,
        "must_change_password": True,
    }


@router.get("/bulk-template")
def download_bulk_user_template(ctx: AuthContext = Depends(require_permission("users.manage"))):
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["full_name", "role", "email", "phone", "class_name", "section_name"])
    w.writerow(["Deepak Sharma", "teacher", "deepak@school.in", "+91-9876543201", "Class 5", "A"])
    w.writerow(["Sunita Rao", "accountant", "", "+91-9876543202", "", ""])
    w.writerow(["Ramesh Gupta", "parent", "", "+91-9876543203", "", ""])
    return Response(
        content=buf.getvalue().encode("utf-8"),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=school_users_import_template.csv"},
    )


@router.post("/bulk-import")
async def bulk_import_users(
    file: UploadFile = File(...),
    ctx: AuthContext = Depends(require_permission("users.manage")),
    db: Session = Depends(get_db),
):
    raw = await file.read()
    filename = (file.filename or "").lower()
    rows_dicts: List[dict] = []

    if filename.endswith(".xlsx"):
        wb = load_workbook(io.BytesIO(raw), read_only=True)
        ws = wb.active
        it = ws.iter_rows(values_only=True)
        headers = [str(h or "").strip().lower() for h in next(it, [])]
        for r in it:
            rows_dicts.append({headers[i]: (str(r[i]).strip() if i < len(r) and r[i] is not None else "") for i in range(len(headers))})
    else:
        text = raw.decode("utf-8-sig", errors="replace")
        reader = csv.DictReader(io.StringIO(text))
        for r in reader:
            rows_dicts.append({(k or "").strip().lower(): (v or "").strip() for k, v in r.items()})

    school = db.query(School).filter(School.id == ctx.school_id).first()
    cls_map = {c.name.lower(): c.id for c in db.query(SchoolClass).filter(SchoolClass.school_id == ctx.school_id, SchoolClass.deleted_at.is_(None)).all()}
    sec_map = {(s.class_id, s.name.lower()): s.id for s in db.query(Section).filter(Section.school_id == ctx.school_id, Section.deleted_at.is_(None)).all()}

    created = []
    errors = []
    for idx, row in enumerate(rows_dicts, start=2):
        full_name = row.get("full_name", "")
        role = row.get("role", "").lower().replace(" ", "_")
        if not full_name or not role:
            errors.append(f"Row {idx}: missing full_name or role")
            continue
        if role not in SCHOOL_MANAGEABLE_ROLES or (role == ROLE_SCHOOL_ADMIN and ctx.role != ROLE_SCHOOL_ADMIN):
            errors.append(f"Row {idx}: invalid or unauthorized role '{role}'")
            continue
        email = row.get("email") or None
        phone = row.get("phone") or None
        try:
            user, mem, temp_pwd = create_school_user_account(
                db=db,
                school=school,
                full_name=full_name,
                role=role,
                email=email,
                phone=phone,
                force_password_change=True,
            )
            cname = row.get("class_name", "").lower()
            if cname and cname in cls_map:
                cid = cls_map[cname]
                sname = row.get("section_name", "").lower()
                sid = sec_map.get((cid, sname)) if sname else None
                _sync_class_assignments(db, ctx.school_id, user.id, [ClassSectionPair(class_id=cid, section_id=sid)])

            created.append({
                "full_name": user.full_name,
                "role": mem.role,
                "login_id": mem.login_id,
                "school_code": school.code,
                "email": user.email,
                "temporary_password": temp_pwd,
            })
        except Exception as exc:
            errors.append(f"Row {idx}: {str(exc)}")

    record_audit_log(
        db,
        action="users.bulk_imported",
        entity_type="user",
        details={"imported": len(created), "errors": len(errors)},
        ctx=ctx,
    )
    db.commit()
    return {"imported_count": len(created), "created_accounts": created, "errors": errors[:50]}


@router.get("/export")
def export_users(
    export_format: str = Query("excel", alias="format"),
    role: Optional[str] = None,
    status_filter: Optional[str] = Query(None, alias="status"),
    ctx: AuthContext = Depends(require_permission("users.manage")),
    db: Session = Depends(get_db),
):
    items = _serialize_school_users(db, ctx.school_id, None, role, status_filter, None)
    headers = ["Login ID", "Full Name", "Role", "Email", "Phone", "Status", "Assigned Classes", "Last Login"]
    rows = [
        [
            i["login_id"],
            i["full_name"],
            i["role"],
            i["email"] or "-",
            i["phone"] or "-",
            "Active" if i["is_active"] else "Inactive",
            ", ".join(f"{a['class_name']}-{a['section_name']}" for a in i["assigned_classes"]) or "-",
            i["last_login_display"],
        ]
        for i in items
    ]
    if export_format == "csv":
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(headers)
        w.writerows(rows)
        return Response(
            content=buf.getvalue().encode("utf-8"),
            media_type="text/csv",
            headers={"Content-Disposition": "attachment; filename=school_users.csv"},
        )
    xls = generate_excel_bytes("School Users", headers, rows)
    return Response(
        content=xls,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=school_users.xlsx"},
    )


@router.get("/roles-permissions")
def get_school_roles_permissions(
    ctx: AuthContext = Depends(require_permission("users.manage")),
    db: Session = Depends(get_db),
):
    roles = []
    for role in SCHOOL_MANAGEABLE_ROLES:
        perms = sorted(list(resolve_role_permissions(db, role, school_id=ctx.school_id)))
        roles.append({
            "role": role,
            "editable": role in SCHOOL_CUSTOMIZABLE_ROLES,
            "permissions": perms,
        })
    return {"catalog": PERMISSION_CATALOG, "roles": roles}


@router.put("/roles-permissions/{role_name}")
def update_school_role_permissions(
    role_name: str,
    payload: SchoolRolePermUpdateIn,
    ctx: AuthContext = Depends(require_permission("users.manage")),
    db: Session = Depends(get_db),
):
    if role_name not in SCHOOL_CUSTOMIZABLE_ROLES:
        raise HTTPException(
            status_code=403,
            detail=f"Role '{role_name}' cannot be customized at the school level.",
        )
    safe_allowed = VALID_SCHOOL_PERMISSIONS - {"users.manage", "settings.write"}
    if role_name not in FEE_AUTHORIZED_ROLES:
        safe_allowed -= FEE_PERMISSION_KEYS
    if role_name == ROLE_TEACHER:
        safe_allowed -= TEACHER_BLOCKED_PERMISSIONS
    if role_name == ROLE_ACCOUNTANT:
        safe_allowed -= ACCOUNTANT_BLOCKED_PERMISSIONS
    sanitized = sorted(list(set(payload.permissions) & safe_allowed))
    cfg = (
        db.query(RolePermissionConfig)
        .filter(RolePermissionConfig.school_id == ctx.school_id, RolePermissionConfig.role_name == role_name)
        .first()
    )
    if not cfg:
        cfg = RolePermissionConfig(
            school_id=ctx.school_id,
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
        action="rbac.school_role_permissions_updated",
        entity_type="role_permission_config",
        details={"role": role_name, "permissions_count": len(sanitized)},
        ctx=ctx,
    )
    db.commit()
    return {"role": role_name, "permissions": sanitized}
