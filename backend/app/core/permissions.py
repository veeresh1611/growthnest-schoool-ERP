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
    ROLE_TEACHER,
    ROLE_ACCOUNTANT,
]

SCHOOL_CUSTOMIZABLE_ROLES = [
    ROLE_PRINCIPAL,
    ROLE_TEACHER,
    ROLE_ACCOUNTANT,
]

BLOCKED_PORTAL_ROLES = {ROLE_PARENT, ROLE_STUDENT}

# Complete catalog of assignable school-level permissions (grouped for UI & validation)
PERMISSION_CATALOG: List[Dict[str, str]] = [
    {"key": "dashboard.read", "module": "Dashboard", "label": "View Role Dashboard"},
    {"key": "students.read", "module": "Students & Admissions", "label": "View Students & Profiles"},
    {"key": "students.write", "module": "Students & Admissions", "label": "Admit, Edit & Manage Students"},
    {"key": "students.delete", "module": "Students & Admissions", "label": "Archive / Delete Students"},
    {"key": "students.promote", "module": "Students & Admissions", "label": "Promote Students Across Years"},
    {"key": "students.medical.read", "module": "Students & Admissions", "label": "View Restricted Medical Records"},
    {"key": "students.medical.write", "module": "Students & Admissions", "label": "Edit Restricted Medical Records"},
    {"key": "academics.read", "module": "Academics", "label": "View Classes, Subjects, Syllabus & Calendar"},
    {"key": "academics.write", "module": "Academics", "label": "Manage Academic Years, Classes, Subjects & Calendar"},
    {"key": "academics.allocate", "module": "Academics", "label": "Allocate Teachers to Classes, Sections & Subjects"},
    {"key": "academics.syllabus.write", "module": "Academics", "label": "Manage Lesson Plans & Syllabus Progress"},
    {"key": "academics.homework.write", "module": "Academics", "label": "Create & Manage Homework Assignments"},
    {"key": "timetable.read", "module": "Academics", "label": "View Timetables"},
    {"key": "timetable.write", "module": "Academics", "label": "Create & Edit Timetables, Periods & Rooms"},
    {"key": "timetable.approve", "module": "Academics", "label": "Approve Class Timetables"},
    {"key": "attendance.read", "module": "Attendance", "label": "View Student & Staff Attendance"},
    {"key": "attendance.mark", "module": "Attendance", "label": "Mark Daily Attendance"},
    {"key": "attendance.correct", "module": "Attendance", "label": "Correct Past Attendance (Audited)"},
    {"key": "attendance.leaves.apply", "module": "Attendance", "label": "Submit Leave Requests"},
    {"key": "attendance.leaves.approve", "module": "Attendance", "label": "Approve / Reject Leave Requests"},
    {"key": "fees.summary", "module": "Fees & Accounts", "label": "View Read-Only Financial Summary & Overview Charts"},
    {"key": "fees.read", "module": "Fees & Accounts", "label": "View Detailed Student Fee Ledgers, Receipts & Defaulters"},
    {"key": "fees.write", "module": "Fees & Accounts", "label": "Manage Fee Categories, Structures & Late Fees"},
    {"key": "fees.collect", "module": "Fees & Accounts", "label": "Collect Fee Payments & Print Receipts"},
    {"key": "fees.concession", "module": "Fees & Accounts", "label": "Apply Fee Discounts & Concessions"},
    {"key": "fees.refund", "module": "Fees & Accounts", "label": "Process Fee Refunds & Reversals"},
    {"key": "fees.expenses", "module": "Fees & Accounts", "label": "Record & Manage School Expenses"},
    {"key": "exams.read", "module": "Examinations", "label": "View Exams, Schedules & Results"},
    {"key": "exams.write", "module": "Examinations", "label": "Setup Examinations, Schedules & Grading Rules"},
    {"key": "exams.marks.entry", "module": "Examinations", "label": "Enter Subject-wise Marks"},
    {"key": "exams.verify", "module": "Examinations", "label": "Verify Entered Marks"},
    {"key": "exams.publish", "module": "Examinations", "label": "Process & Publish Results / Report Cards"},
    {"key": "teachers.read", "module": "Staff & HR", "label": "View Teacher & Staff Directory"},
    {"key": "teachers.write", "module": "Staff & HR", "label": "Register & Edit Teachers / Staff"},
    {"key": "teachers.self", "module": "Staff & HR", "label": "Access Personal Teacher Workspace"},
    {"key": "hr.read", "module": "Staff & HR", "label": "View Staff Profiles, Departments & Payslips"},
    {"key": "hr.write", "module": "Staff & HR", "label": "Manage Staff Profiles, Departments & Designations"},
    {"key": "hr.payroll", "module": "Staff & HR", "label": "Manage Salaries & Run Payroll"},
    {"key": "communication.read", "module": "Settings", "label": "View School Announcements & Circulars"},
    {"key": "communication.write", "module": "Settings", "label": "Publish School Announcements & Circulars"},
    {"key": "communication.settings", "module": "Settings", "label": "Configure SMS / Email / WhatsApp Integrations"},
    {"key": "reports.read", "module": "Reports & Analytics", "label": "View Role-Permitted Reports"},
    {"key": "reports.export", "module": "Reports & Analytics", "label": "Export PDF & Excel Reports"},
    {"key": "settings.read", "module": "Settings", "label": "View School Profile & Configuration"},
    {"key": "settings.write", "module": "Settings", "label": "Edit School Profile, Logo & System Rules"},
    {"key": "users.manage", "module": "Settings", "label": "Manage School User Accounts, Roles & Permissions"},
    {"key": "audit.read", "module": "Settings", "label": "View System Audit Logs"},
]

VALID_SCHOOL_PERMISSIONS: Set[str] = {p["key"] for p in PERMISSION_CATALOG}

# ---- Default Role -> Permission Matrix (4 Primary School Roles + Platform Super Admin) ----
ROLE_PERMISSIONS: Dict[str, Set[str]] = {
    ROLE_PLATFORM_SUPER_ADMIN: {"*", "platform.manage"},
    ROLE_SCHOOL_ADMIN: {
        "dashboard.read",
        "students.read", "students.write", "students.delete", "students.medical.read", "students.medical.write", "students.promote",
        "academics.read", "academics.write", "academics.allocate", "academics.syllabus.write", "academics.homework.write",
        "timetable.read", "timetable.write", "timetable.approve",
        "attendance.read", "attendance.mark", "attendance.correct", "attendance.leaves.approve",
        "fees.summary", "fees.read", "fees.write", "fees.collect", "fees.refund", "fees.concession", "fees.expenses",
        "exams.read", "exams.write", "exams.marks.entry", "exams.verify", "exams.publish",
        "teachers.read", "teachers.write",
        "hr.read", "hr.write", "hr.payroll",
        "communication.read", "communication.write", "communication.settings",
        "reports.read", "reports.export",
        "settings.read", "settings.write",
        "users.manage", "audit.read",
    },
    ROLE_PRINCIPAL: {
        "dashboard.read",
        "students.read", "students.write", "students.medical.read", "students.promote",
        "academics.read", "academics.write", "academics.allocate", "academics.syllabus.write",
        "timetable.read", "timetable.write", "timetable.approve",
        "attendance.read", "attendance.mark", "attendance.correct", "attendance.leaves.approve",
        "fees.summary",
        "exams.read", "exams.write", "exams.verify", "exams.publish",
        "teachers.read",
        "hr.read",
        "communication.read", "communication.write",
        "reports.read", "reports.export",
        "settings.read", "audit.read",
    },
    ROLE_TEACHER: {
        "dashboard.read",
        "students.read",
        "academics.read", "academics.syllabus.write", "academics.homework.write",
        "timetable.read",
        "attendance.read", "attendance.mark", "attendance.leaves.apply",
        "exams.read", "exams.marks.entry",
        "teachers.self",
        "communication.read",
        "reports.read",
    },
    ROLE_ACCOUNTANT: {
        "dashboard.read",
        "students.read",
        "fees.summary", "fees.read", "fees.write", "fees.collect", "fees.refund", "fees.concession", "fees.expenses",
        "hr.read", "hr.payroll",
        "communication.read",
        "reports.read", "reports.export",
    },
    ROLE_PARENT: set(),
    ROLE_STUDENT: set(),
    ROLE_LIBRARIAN: set(),
    ROLE_TRANSPORT_MANAGER: set(),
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
FEE_SUMMARY_ROLES = {ROLE_PLATFORM_SUPER_ADMIN, ROLE_SCHOOL_ADMIN, ROLE_PRINCIPAL, ROLE_ACCOUNTANT}
FEE_PERMISSION_KEYS = {"fees.read", "fees.write", "fees.collect", "fees.concession", "fees.refund", "fees.expenses"}
ACCOUNTANT_BLOCKED_PERMISSIONS = {
    "academics.allocate", "academics.write", "academics.syllabus.write", "academics.homework.write",
    "timetable.read", "timetable.write", "timetable.approve",
    "exams.read", "exams.write", "exams.marks.entry", "exams.verify", "exams.publish",
    "attendance.mark", "attendance.correct", "attendance.leaves.approve",
    "users.manage", "settings.write",
}
TEACHER_BLOCKED_PERMISSIONS = (
    FEE_PERMISSION_KEYS
    | {"fees.summary", "academics.allocate", "academics.write", "timetable.write", "timetable.approve", "users.manage", "settings.write"}
)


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

    # Strict Role Separation Guardrails
    if role in BLOCKED_PORTAL_ROLES:
        return set()
    if role not in FEE_AUTHORIZED_ROLES:
        perms -= FEE_PERMISSION_KEYS
    if role not in FEE_SUMMARY_ROLES:
        perms.discard("fees.summary")
    if role == ROLE_TEACHER:
        perms -= TEACHER_BLOCKED_PERMISSIONS
    if role == ROLE_ACCOUNTANT:
        perms -= ACCOUNTANT_BLOCKED_PERMISSIONS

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
        if membership.role in BLOCKED_PORTAL_ROLES:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This School Administration ERP is exclusively for internal school administration and staff.",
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
