import json
from dataclasses import dataclass
from typing import Callable, Dict, List, Optional, Set

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.database import get_db, set_tenant_context
from app.core.security import decode_token

bearer_scheme = HTTPBearer(auto_error=False)

# ---- Canonical Roles ----
ROLE_PLATFORM_SUPER_ADMIN = "platform_super_admin"
ROLE_SCHOOL_ADMIN = "school_admin"
ROLE_PRINCIPAL = "principal"
ROLE_ACCOUNTANT = "accountant"
ROLE_TEACHER = "teacher"
ROLE_PARENT = "parent"
ROLE_STUDENT = "student"
ROLE_LIBRARIAN = "librarian"
ROLE_TRANSPORT_MANAGER = "transport_manager"
ROLE_HR_MANAGER = "hr_manager"
ROLE_OTHER_STAFF = "other_staff"

ALL_ROLES = [
    ROLE_PLATFORM_SUPER_ADMIN,
    ROLE_SCHOOL_ADMIN,
    ROLE_PRINCIPAL,
    ROLE_ACCOUNTANT,
    ROLE_TEACHER,
    ROLE_PARENT,
    ROLE_STUDENT,
    ROLE_LIBRARIAN,
    ROLE_TRANSPORT_MANAGER,
    ROLE_HR_MANAGER,
    ROLE_OTHER_STAFF,
]

SCHOOL_MANAGEABLE_ROLES = [
    ROLE_SCHOOL_ADMIN,
    ROLE_PRINCIPAL,
    ROLE_ACCOUNTANT,
    ROLE_TEACHER,
    ROLE_PARENT,
    ROLE_STUDENT,
    ROLE_LIBRARIAN,
    ROLE_TRANSPORT_MANAGER,
    ROLE_HR_MANAGER,
    ROLE_OTHER_STAFF,
]

SCHOOL_CUSTOMIZABLE_ROLES = [
    ROLE_PRINCIPAL,
    ROLE_ACCOUNTANT,
    ROLE_TEACHER,
    ROLE_PARENT,
    ROLE_STUDENT,
    ROLE_LIBRARIAN,
    ROLE_TRANSPORT_MANAGER,
    ROLE_HR_MANAGER,
    ROLE_OTHER_STAFF,
]

# Complete catalog of assignable school-level permissions (grouped for UI & validation)
PERMISSION_CATALOG: List[Dict[str, str]] = [
    {"key": "dashboard.read", "module": "Dashboard", "label": "View School Dashboard"},
    {"key": "students.read", "module": "Students", "label": "View Students & Profiles"},
    {"key": "students.write", "module": "Students", "label": "Create & Edit Students"},
    {"key": "students.delete", "module": "Students", "label": "Archive / Delete Students"},
    {"key": "students.promote", "module": "Students", "label": "Promote Students Across Years"},
    {"key": "students.medical.read", "module": "Students", "label": "View Restricted Medical Records"},
    {"key": "students.medical.write", "module": "Students", "label": "Edit Restricted Medical Records"},
    {"key": "academics.read", "module": "Academics", "label": "View Classes, Subjects & Calendar"},
    {"key": "academics.write", "module": "Academics", "label": "Manage Classes, Subjects & Board Config"},
    {"key": "academics.homework.write", "module": "Academics", "label": "Assign Homework"},
    {"key": "academics.materials.write", "module": "Academics", "label": "Upload Study Materials"},
    {"key": "attendance.read", "module": "Attendance", "label": "View Attendance Reports"},
    {"key": "attendance.mark", "module": "Attendance", "label": "Mark Student & Staff Attendance"},
    {"key": "attendance.correct", "module": "Attendance", "label": "Correct Past Attendance (Audited)"},
    {"key": "attendance.leaves.apply", "module": "Attendance", "label": "Submit Leave Requests"},
    {"key": "attendance.leaves.approve", "module": "Attendance", "label": "Approve / Reject Leaves"},
    {"key": "fees.read", "module": "Fees & Finance", "label": "View Fees, Receipts & Defaulters"},
    {"key": "fees.write", "module": "Fees & Finance", "label": "Manage Fee Structures & Penalties"},
    {"key": "fees.collect", "module": "Fees & Finance", "label": "Collect Fee Payments & Print Receipts"},
    {"key": "fees.concession", "module": "Fees & Finance", "label": "Approve Fee Concessions / Scholarships"},
    {"key": "fees.refund", "module": "Fees & Finance", "label": "Process Fee Refunds & Reversals"},
    {"key": "exams.read", "module": "Examinations", "label": "View Exams & Results"},
    {"key": "exams.write", "module": "Examinations", "label": "Setup Exams, Schedules & Grading Rules"},
    {"key": "exams.marks.entry", "module": "Examinations", "label": "Enter Subject-wise Marks"},
    {"key": "exams.verify", "module": "Examinations", "label": "Verify Entered Marks"},
    {"key": "exams.publish", "module": "Examinations", "label": "Process & Publish Results"},
    {"key": "teachers.read", "module": "Teachers", "label": "View Teacher Directory"},
    {"key": "teachers.write", "module": "Teachers", "label": "Register & Edit Teachers"},
    {"key": "teachers.self", "module": "Teachers", "label": "Access Personal Teacher Workspace"},
    {"key": "timetable.read", "module": "Timetable", "label": "View Timetables"},
    {"key": "timetable.write", "module": "Timetable", "label": "Edit Timetables"},
    {"key": "communication.read", "module": "Communication", "label": "View Announcements & Circulars"},
    {"key": "communication.write", "module": "Communication", "label": "Publish Announcements & Send Notices"},
    {"key": "communication.settings", "module": "Communication", "label": "Configure SMS / Email / WhatsApp"},
    {"key": "library.read", "module": "Library", "label": "View Book Catalogue & Issues"},
    {"key": "library.write", "module": "Library", "label": "Manage Books, Issues & Returns"},
    {"key": "transport.read", "module": "Transport", "label": "View Fleet & Routes"},
    {"key": "transport.write", "module": "Transport", "label": "Manage Vehicles, Drivers & Routes"},
    {"key": "hr.read", "module": "Staff & HR", "label": "View Staff & Payslips"},
    {"key": "hr.write", "module": "Staff & HR", "label": "Manage Staff Profiles"},
    {"key": "hr.payroll", "module": "Staff & HR", "label": "Manage Salaries & Run Payroll"},
    {"key": "inventory.read", "module": "Inventory", "label": "View Assets & Stationery"},
    {"key": "inventory.write", "module": "Inventory", "label": "Manage Assets, Stock & Purchases"},
    {"key": "reports.read", "module": "Reports", "label": "View Centralized Reports"},
    {"key": "reports.export", "module": "Reports", "label": "Export PDF & Excel Reports"},
    {"key": "settings.read", "module": "Administration", "label": "View School Settings"},
    {"key": "settings.write", "module": "Administration", "label": "Edit School Profile, Logo & Config"},
    {"key": "users.manage", "module": "Administration", "label": "Manage School Users & Roles"},
    {"key": "audit.read", "module": "Administration", "label": "View School Audit Logs"},
    {"key": "portal.parent", "module": "Portals", "label": "Access Parent Portal (Linked Children)"},
    {"key": "portal.student", "module": "Portals", "label": "Access Student Portal (Own Profile)"},
]

VALID_SCHOOL_PERMISSIONS: Set[str] = {p["key"] for p in PERMISSION_CATALOG}

# ---- Default Role -> Permission Matrix ----
ROLE_PERMISSIONS: Dict[str, Set[str]] = {
    ROLE_PLATFORM_SUPER_ADMIN: {"*", "platform.manage"},
    ROLE_SCHOOL_ADMIN: {
        "dashboard.read",
        "students.read", "students.write", "students.delete", "students.medical.read", "students.medical.write", "students.promote",
        "academics.read", "academics.write", "academics.homework.write", "academics.materials.write",
        "attendance.read", "attendance.mark", "attendance.correct", "attendance.leaves.approve",
        "fees.read", "fees.write", "fees.collect", "fees.refund", "fees.concession",
        "exams.read", "exams.write", "exams.marks.entry", "exams.verify", "exams.publish",
        "teachers.read", "teachers.write",
        "communication.read", "communication.write", "communication.settings",
        "timetable.read", "timetable.write",
        "library.read", "library.write",
        "transport.read", "transport.write",
        "hr.read", "hr.write", "hr.payroll",
        "inventory.read", "inventory.write",
        "reports.read", "reports.export",
        "settings.read", "settings.write",
        "users.manage", "audit.read",
    },
    ROLE_PRINCIPAL: {
        "dashboard.read",
        "students.read", "students.write", "students.medical.read", "students.promote",
        "academics.read", "academics.write",
        "attendance.read", "attendance.mark", "attendance.correct", "attendance.leaves.approve",
        "exams.read", "exams.write", "exams.verify", "exams.publish",
        "teachers.read", "teachers.write",
        "communication.read", "communication.write",
        "timetable.read", "timetable.write",
        "hr.read",
        "reports.read", "reports.export",
        "settings.read", "audit.read",
    },
    ROLE_ACCOUNTANT: {
        "dashboard.read",
        "students.read",
        "academics.read",
        "fees.read", "fees.write", "fees.collect", "fees.refund", "fees.concession",
        "hr.read", "hr.payroll",
        "reports.read", "reports.export",
        "settings.read",
    },
    ROLE_TEACHER: {
        "dashboard.read",
        "students.read",
        "academics.read",
        "attendance.read", "attendance.mark", "attendance.leaves.apply",
        "exams.read", "exams.marks.entry",
        "teachers.self",
        "timetable.read",
        "communication.read",
    },
    ROLE_PARENT: {
        "portal.parent",
        "communication.read",
        "attendance.leaves.apply",
    },
    ROLE_STUDENT: {
        "portal.student",
        "communication.read",
    },
    ROLE_LIBRARIAN: {
        "dashboard.read",
        "students.read",
        "library.read", "library.write",
        "reports.read",
        "communication.read",
    },
    ROLE_TRANSPORT_MANAGER: {
        "dashboard.read",
        "students.read",
        "transport.read", "transport.write",
        "reports.read",
        "communication.read",
    },
    ROLE_HR_MANAGER: {
        "dashboard.read",
        "teachers.read", "teachers.write",
        "attendance.read", "attendance.mark", "attendance.leaves.approve",
        "hr.read", "hr.write", "hr.payroll",
        "reports.read", "reports.export",
        "communication.read",
    },
    ROLE_OTHER_STAFF: {
        "dashboard.read",
        "attendance.leaves.apply",
        "communication.read",
    },
}

FEE_AUTHORIZED_ROLES = {ROLE_PLATFORM_SUPER_ADMIN, ROLE_SCHOOL_ADMIN, ROLE_ACCOUNTANT}
FEE_PERMISSION_KEYS = {"fees.read", "fees.write", "fees.collect", "fees.concession", "fees.refund"}


def resolve_role_permissions(db: Session, role: str, school_id: Optional[str]) -> Set[str]:
    """
    Computes effective permissions for a role:
    1. Start from canonical default ROLE_PERMISSIONS[role].
    2. Apply Platform Super Admin custom override (RolePermissionConfig where school_id IS NULL) if present.
    3. Apply School Admin custom override (RolePermissionConfig where school_id == school_id) if present
       for customizable non-admin roles (never allowing platform.manage or users.manage escalation).
    """
    if role == ROLE_PLATFORM_SUPER_ADMIN:
        return {"*", "platform.manage"}

    from app.models.core import RolePermissionConfig

    perms = set(ROLE_PERMISSIONS.get(role, set()))

    platform_cfg = (
        db.query(RolePermissionConfig)
        .filter(RolePermissionConfig.school_id.is_(None), RolePermissionConfig.role_name == role)
        .first()
    )
    if platform_cfg:
        try:
            loaded = set(json.loads(platform_cfg.permissions_json))
            perms = loaded & VALID_SCHOOL_PERMISSIONS
        except Exception:
            pass

    if school_id and role in SCHOOL_CUSTOMIZABLE_ROLES:
        school_cfg = (
            db.query(RolePermissionConfig)
            .filter(RolePermissionConfig.school_id == school_id, RolePermissionConfig.role_name == role)
            .first()
        )
        if school_cfg:
            try:
                loaded = set(json.loads(school_cfg.permissions_json))
                # Never allow school-level customization to grant admin user management to non-admins
                safe_allowed = VALID_SCHOOL_PERMISSIONS - {"users.manage", "settings.write"}
                perms = loaded & safe_allowed
            except Exception:
                pass

    # Strict Fee Visibility Policy: ONLY Super Admin, School Admin, and Accountant can see/manage fee details
    if role not in FEE_AUTHORIZED_ROLES:
        perms -= FEE_PERMISSION_KEYS

    return perms


@dataclass
class AuthContext:
    user_id: str
    email: Optional[str]
    login_id: Optional[str]
    full_name: str
    role: str
    school_id: Optional[str]
    school_name: Optional[str]
    is_platform_admin: bool
    must_change_password: bool
    permissions: Set[str]
    ip_address: Optional[str] = None
    user_agent: Optional[str] = None

    def has_permission(self, permission: str) -> bool:
        return "*" in self.permissions or permission in self.permissions


def get_current_context(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> AuthContext:
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )
    try:
        payload = decode_token(credentials.credentials)
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token",
        )

    if payload.get("type") != "access" or not payload.get("mfa_verified", False):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid session state or MFA verification pending",
        )

    from app.models.core import School, User, UserSchoolMembership

    user_id = payload.get("sub")
    token_role = payload.get("role")
    token_school_id = payload.get("school_id")

    user = db.query(User).filter(User.id == user_id, User.is_active == True).first()  # noqa: E712
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account is inactive or no longer exists",
        )

    is_platform_admin = bool(user.is_platform_super_admin and token_role == ROLE_PLATFORM_SUPER_ADMIN)
    school_id: Optional[str] = None
    school_name: Optional[str] = None
    login_id: Optional[str] = user.username
    effective_role = token_role

    if not is_platform_admin:
        if not token_school_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="No authorized school context in session",
            )
        membership = (
            db.query(UserSchoolMembership)
            .filter(
                UserSchoolMembership.user_id == user.id,
                UserSchoolMembership.school_id == token_school_id,
                UserSchoolMembership.is_active == True,  # noqa: E712
            )
            .first()
        )
        if not membership:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Unauthorized or deactivated school membership",
            )
        school = db.query(School).filter(School.id == membership.school_id).first()
        if not school or school.status != "active":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This school account is currently suspended or deactivated",
            )
        school_id = school.id
        school_name = school.name
        login_id = membership.login_id or user.username or user.email
        effective_role = membership.role

    # Apply strict tenant isolation on the DB session (ORM + PostgreSQL RLS)
    set_tenant_context(db, school_id=school_id, is_platform_admin=is_platform_admin)

    perms = resolve_role_permissions(db, effective_role, school_id)
    return AuthContext(
        user_id=user.id,
        email=user.email,
        login_id=login_id,
        full_name=user.full_name,
        role=effective_role,
        school_id=school_id,
        school_name=school_name,
        is_platform_admin=is_platform_admin,
        must_change_password=bool(user.must_change_password),
        permissions=perms,
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent", "")[:250],
    )


def require_platform_admin(ctx: AuthContext = Depends(get_current_context)) -> AuthContext:
    if not ctx.is_platform_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Platform Super Admin privileges required",
        )
    return ctx


def require_school_context(ctx: AuthContext = Depends(get_current_context)) -> AuthContext:
    if not ctx.school_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="School context required. Switch into a school workspace first.",
        )
    return ctx


def require_permission(permission: str) -> Callable:
    def _checker(ctx: AuthContext = Depends(require_school_context)) -> AuthContext:
        if not ctx.has_permission(permission):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Missing required permission: {permission}",
            )
        return ctx
    return _checker


def require_roles(*roles: str) -> Callable:
    allowed = set(roles)
    def _checker(ctx: AuthContext = Depends(get_current_context)) -> AuthContext:
        if ctx.role not in allowed and not ctx.is_platform_admin:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient role permissions for this operation",
            )
        return ctx
    return _checker
