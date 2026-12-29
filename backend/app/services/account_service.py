"""
Automatic ERP Login ID generation, secure temporary password issuance,
and multi-child parent account lookup/creation for School ERP by GrowthNest.
"""
import re
import secrets
import string
from typing import Optional, Tuple

from sqlalchemy.orm import Session

from app.core.database import utcnow
from app.core.permissions import (
    ROLE_ACCOUNTANT,
    ROLE_HR_MANAGER,
    ROLE_LIBRARIAN,
    ROLE_OTHER_STAFF,
    ROLE_PARENT,
    ROLE_PRINCIPAL,
    ROLE_SCHOOL_ADMIN,
    ROLE_STUDENT,
    ROLE_TEACHER,
    ROLE_TRANSPORT_MANAGER,
)
from app.core.security import hash_password
from app.models.core import School, User, UserSchoolMembership
from app.models.students import StudentParentLink

ROLE_LOGIN_PREFIX = {
    ROLE_PRINCIPAL: "PRI",
    ROLE_ACCOUNTANT: "ACC",
    ROLE_TEACHER: "TCH",
    ROLE_PARENT: "PAR",
    ROLE_STUDENT: "STU",
    ROLE_LIBRARIAN: "LIB",
    ROLE_TRANSPORT_MANAGER: "TRN",
    ROLE_HR_MANAGER: "HRM",
    ROLE_OTHER_STAFF: "STF",
}


def generate_temp_password(length: int = 10) -> str:
    """
    Generates a cryptographically strong, easy-to-communicate temporary password
    satisfying uppercase, lowercase, digit, and symbol rules.
    Never stored in plain text.
    """
    upper = "ABCDEFGHJKLMNPQRSTUVWXYZ"
    lower = "abcdefghijkmnopqrstuvwxyz"
    digits = "23456789"
    symbols = "@#$%!"
    pool = upper + lower + digits + symbols
    chars = [
        secrets.choice(upper),
        secrets.choice(lower),
        secrets.choice(digits),
        secrets.choice(symbols),
    ] + [secrets.choice(pool) for _ in range(max(4, length - 4))]
    secrets.SystemRandom().shuffle(chars)
    return "".join(chars)


def generate_school_login_id(db: Session, school: School, role: str) -> str:
    """
    Generates a unique internal ERP Login ID within the given school:
      - School Admin: admin@<schoolcode> (or admin2@<schoolcode>, ...)
      - Accountant: ACC001, ACC002, ...
      - Teacher: TCH001, TCH002, ...
      - Parent: PAR001, PAR002, ...
      - Student: STU001, STU002, ...
      - Principal: PRI001, ...
      - Other staff roles: LIB001, TRN001, HRM001, STF001, ...
    Guaranteed collision-free within the school.
    """
    existing_ids = {
        (row[0] or "").upper()
        for row in db.query(UserSchoolMembership.login_id)
        .filter(
            UserSchoolMembership.school_id == school.id,
            UserSchoolMembership.login_id.isnot(None),
        )
        .all()
    }

    if role == ROLE_SCHOOL_ADMIN:
        code_slug = re.sub(r"[^a-z0-9]", "", school.code.lower()) or "school"
        candidate = f"admin@{code_slug}"
        if candidate.upper() not in existing_ids:
            return candidate
        idx = 2
        while True:
            cand = f"admin{idx}@{code_slug}"
            if cand.upper() not in existing_ids:
                return cand
            idx += 1

    prefix = ROLE_LOGIN_PREFIX.get(role, "USR")
    pattern = re.compile(rf"^{prefix}(\d+)$")
    max_num = 0
    for lid in existing_ids:
        m = pattern.match(lid)
        if m:
            max_num = max(max_num, int(m.group(1)))

    seq = max_num + 1
    while True:
        cand = f"{prefix}{seq:03d}"
        if cand.upper() not in existing_ids:
            return cand
        seq += 1


def create_school_user_account(
    db: Session,
    school: School,
    full_name: str,
    role: str,
    email: Optional[str] = None,
    phone: Optional[str] = None,
    raw_password: Optional[str] = None,
    force_password_change: bool = True,
    custom_login_id: Optional[str] = None,
) -> Tuple[User, UserSchoolMembership, str]:
    """
    Creates a User (without requiring a real Gmail/email address!) and a tenant-scoped
    UserSchoolMembership with an auto-generated unique login_id and hashed temporary password.
    Returns (user, membership, plaintext_temp_password_once).
    """
    clean_email = email.lower().strip() if email and email.strip() else None
    clean_phone = phone.strip() if phone and phone.strip() else None
    login_id = (custom_login_id or "").strip() or generate_school_login_id(db, school, role)

    # Ensure no collision on login_id inside this school
    if (
        db.query(UserSchoolMembership)
        .filter(
            UserSchoolMembership.school_id == school.id,
            UserSchoolMembership.login_id == login_id,
        )
        .first()
    ):
        login_id = generate_school_login_id(db, school, role)

    plain_pwd = raw_password if (raw_password and len(raw_password) >= 8) else generate_temp_password()
    username_global = f"{school.code.upper()}:{login_id.upper()}" if "@" not in login_id else login_id.lower()

    # Check if user with same optional email already exists
    user = None
    if clean_email:
        user = db.query(User).filter(User.email == clean_email).first()

    if not user:
        # Ensure global username uniqueness
        cand_uname = username_global
        suffix = 1
        while db.query(User).filter(User.username == cand_uname).first():
            suffix += 1
            cand_uname = f"{username_global}-{suffix}"

        user = User(
            email=clean_email,
            username=cand_uname,
            full_name=full_name.strip(),
            phone=clean_phone,
            password_hash=hash_password(plain_pwd),
            is_active=True,
            must_change_password=force_password_change,
            temp_password_issued_at=utcnow() if force_password_change else None,
        )
        db.add(user)
        db.flush()

    membership = (
        db.query(UserSchoolMembership)
        .filter(UserSchoolMembership.user_id == user.id, UserSchoolMembership.school_id == school.id)
        .first()
    )
    if not membership:
        membership = UserSchoolMembership(
            user_id=user.id,
            school_id=school.id,
            login_id=login_id,
            role=role,
            is_active=True,
            is_default=True,
        )
        db.add(membership)
        db.flush()

    return user, membership, plain_pwd


def find_or_create_parent_account(
    db: Session,
    school: School,
    parent_name: str,
    parent_phone: Optional[str] = None,
    parent_email: Optional[str] = None,
    existing_parent_user_id: Optional[str] = None,
) -> Tuple[User, UserSchoolMembership, Optional[str], bool]:
    """
    Reuses an existing Parent account within the SAME school if matched by
    existing_parent_user_id, phone, or email (preventing duplicate parent accounts
    for siblings!), otherwise auto-creates a new Parent account (PAR001, ...).
    Returns (user, membership, temp_password_or_None_if_reused, was_reused).
    """
    if existing_parent_user_id:
        row = (
            db.query(User, UserSchoolMembership)
            .join(UserSchoolMembership, UserSchoolMembership.user_id == User.id)
            .filter(
                User.id == existing_parent_user_id,
                UserSchoolMembership.school_id == school.id,
                UserSchoolMembership.role == ROLE_PARENT,
            )
            .first()
        )
        if row:
            return row[0], row[1], None, True

    clean_phone = parent_phone.strip() if parent_phone and parent_phone.strip() else None
    clean_email = parent_email.lower().strip() if parent_email and parent_email.strip() else None

    if clean_phone:
        row = (
            db.query(User, UserSchoolMembership)
            .join(UserSchoolMembership, UserSchoolMembership.user_id == User.id)
            .filter(
                UserSchoolMembership.school_id == school.id,
                UserSchoolMembership.role == ROLE_PARENT,
                User.phone == clean_phone,
            )
            .first()
        )
        if row:
            return row[0], row[1], None, True

    if clean_email:
        row = (
            db.query(User, UserSchoolMembership)
            .join(UserSchoolMembership, UserSchoolMembership.user_id == User.id)
            .filter(
                UserSchoolMembership.school_id == school.id,
                UserSchoolMembership.role == ROLE_PARENT,
                User.email == clean_email,
            )
            .first()
        )
        if row:
            return row[0], row[1], None, True

    # No existing parent matched in this school -> create fresh PARxxx account
    user, mem, temp_pwd = create_school_user_account(
        db=db,
        school=school,
        full_name=parent_name.strip(),
        role=ROLE_PARENT,
        email=clean_email,
        phone=clean_phone,
        force_password_change=True,
    )
    return user, mem, temp_pwd, False


def link_parent_to_student(
    db: Session,
    school_id: str,
    parent_user_id: str,
    student_id: str,
    relationship_type: str = "Parent",
    is_primary: bool = True,
) -> StudentParentLink:
    existing = (
        db.query(StudentParentLink)
        .filter(
            StudentParentLink.school_id == school_id,
            StudentParentLink.parent_user_id == parent_user_id,
            StudentParentLink.student_id == student_id,
        )
        .first()
    )
    if existing:
        return existing
    link = StudentParentLink(
        school_id=school_id,
        parent_user_id=parent_user_id,
        student_id=student_id,
        relationship_type=relationship_type,
        is_primary=is_primary,
    )
    db.add(link)
    db.flush()
    return link
