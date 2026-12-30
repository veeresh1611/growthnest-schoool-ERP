# School ERP by GrowthNest — Role & Permission Matrix

**Document Type:** Audited System Access Control Reference  
**Application Version:** Multi-Tenant School Administration ERP (Port `8001`)  
**Audit Basis:** Direct inspection of `backend/app/core/permissions.py`, `backend/app/services/teacher_scope.py`, `backend/app/api/v1/*.py`, and `frontend/src/components/layout/AppShell.jsx`  
**Important Note:** This document describes the **actual current implementation** in source code. No features are assumed or invented.

---

## 1. Active vs. Disabled / Legacy Roles

The application currently supports **one SaaS Platform Owner role** and **four primary internal School Administration roles**. Parent and Student portals are disabled at both the API router and authentication layer.

| Role Key | Display Name | Scope | Status in Current Code | Login ID Pattern |
|---|---|---|---|---|
| `platform_super_admin` | Platform Super Admin (SaaS Owner) | Global across all schools | **Active** | Email (`superadmin@growthnest.in`) |
| `school_admin` | School Administrator | Single school (`school_id`) | **Active** (Primary Role 1) | `admin@<schoolcode>` (e.g. `admin@sps`) |
| `principal` | Principal | Single school (`school_id`) | **Active** (Primary Role 2) | `PRI001`, `PRI002`, … |
| `teacher` | Teacher | Assigned classes & subjects only | **Active** (Primary Role 3) | `TCH001`, `TCH002`, … |
| `accountant` | Accountant | Single school finance & payroll | **Active** (Primary Role 4) | `ACC001`, `ACC002`, … |
| `parent` | Parent | Disabled | **Blocked (`403`)** at login & JWT middleware | Legacy (`PAR001`) — cannot sign in |
| `student` | Student | Disabled | **Blocked (`403`)** at login & JWT middleware | Legacy (`STU001`) — cannot sign in |
| `librarian`, `transport_manager` | Legacy Non-Core Roles | Removed from UI & permissions | **Deprecated** (empty permission set `set()`) | Legacy pre-seeded rows (`LIB001`, `TRN001`) |
| `hr_manager`, `other_staff` | Legacy Staff Roles | Hidden from User Creation dropdown | **Deprecated** (not in `SCHOOL_MANAGEABLE_ROLES`) | Legacy pre-seeded (`HRM001`) |

> **Owner Feedback Noted (`School Admin` + `Principal` Unification):** In the current codebase, `school_admin` and `principal` exist as **two separate roles** with separate dashboards and overlapping academic powers. Because you indicated that **School Admin and Principal are one role in your school**, Section 6 below documents the exact overlap and how merging them simplifies operations once you approve code changes.

---

## 2. Role Lifecycle & Governance Summary

| Governance Question | Platform Super Admin | School Admin | Principal | Teacher | Accountant |
|---|---|---|---|---|---|
| **1. Who creates the account?** | Seeded / DB bootstrap | Platform Super Admin (Onboarding Wizard) or another School Admin | School Admin (`Settings → User Accounts`) | School Admin (`Staff & HR → Register Teacher` or `Settings → User Accounts`) | School Admin (`Settings → User Accounts`) |
| **2. Who assigns/changes the role?** | Platform level only | Platform Super Admin / School Admin | School Admin (`PUT /api/v1/users/{id}`) | School Admin | School Admin |
| **3. Who can reset the password?** | Self (Forgot Password) | Platform Super Admin (`Reset Admin Credentials`) or Self | School Admin (`POST /api/v1/users/{id}/reset-password`) or Self | School Admin or Self | School Admin or Self |
| **4. Who can deactivate or permanently delete?** | N/A | Platform Super Admin (school suspend/delete) or another School Admin | School Admin (Deactivate or Permanent Delete) | School Admin (Deactivate or Permanent Delete) | School Admin (Deactivate or Permanent Delete) |
| **5. Which Dashboard is loaded?** | Platform Console (`/platform`) | **School Admin Dashboard** (Admissions, Staff, User Accounts, Audit Trail) | **Principal Dashboard** (Attendance, Syllabus, Exam Performance, Leave Approvals, Read-Only Financial Summary) | **Teacher Dashboard** (Today's Timetable, Assigned Classes/Subjects, Lesson Plans, Homework, Announcements) | **Accountant Dashboard** (Fee KPIs, Collection Charts, Expenses, Net Cashflow, Defaulters, Receipts) |
| **6. Sidebar Modules Accessible** | Platform Console (1) | All 9 sections | 9 sections (`Fees & Accounts` is Read-Only Summary; `Settings` hides User Accounts & Config Save) | 6 sections: Dashboard, Students, Academics, Attendance, Examinations, Reports | 5 sections: Dashboard, Students, Staff & HR, Fees & Accounts, Reports |
| **7. Record Scope** | All tenants (platform-wide) | Own school only (`school_id`) | Own school only (`school_id`) | **Strictly assigned classes, sections & subjects only** (`teacher_scope.py`) | Own school only (`school_id`) |
| **8. Actions Requiring Approval / Governance** | School onboarding & pricing changes logged to `audit_logs` | All destructive/user actions audited | Timetable formal approval (`Draft → Approved`); Leave requests decided by Principal/Admin; Exam results verified before publish | Leave requests require Principal/Admin approval; Exam marks require Principal/Admin verification & publishing | Refunds & expense cancellations are immutable/audited (no silent deletion of payments) |
| **9. Strictly Restricted Actions (Backend `403`)** | Cannot accidentally mix school data without switching context | Cannot access Platform Console or other schools' data | Cannot create/delete users, edit school settings, collect fees, apply concessions, issue refunds, or record expenses | Cannot see any fee/financial data, cannot allocate teachers, cannot edit classes/subjects/timetable, cannot view/mark unassigned classes or subjects | Cannot access Teacher Allocation, Academics setup, Timetable, Attendance, Examinations, User Management, or School Config |

---

## 3. Complete Permission Key Matrix (47 School Permissions)

All permissions below are defined in `PERMISSION_CATALOG` (`backend/app/core/permissions.py`). Platform Super Admin holds wildcard `*` + `platform.manage`.

> Legend: **YES** = Granted by default | **NO** = Denied (`403 Forbidden`) | **LOCKED** = Hard-blocked by backend guardrails even if a School Admin attempts custom role editing (`resolve_role_permissions`).

| Module | Permission Key | Description | School Admin | Principal | Teacher | Accountant |
|---|---|---|:---:|:---:|:---:|:---:|
| **Dashboard** | `dashboard.read` | View Role Dashboard | YES | YES | YES | YES |
| **Students** | `students.read` | View Students & Profiles | YES | YES | YES *(Scoped)* | YES |
| **Students** | `students.write` | Admit, Edit & Manage Students | YES | YES | NO | NO |
| **Students** | `students.delete` | Archive / Delete Students | YES | NO | NO | NO |
| **Students** | `students.promote` | Promote Students Across Years | YES | YES | NO | NO |
| **Students** | `students.medical.read` | View Restricted Medical Records | YES | YES | NO | NO |
| **Students** | `students.medical.write` | Edit Restricted Medical Records | YES | NO | NO | NO |
| **Academics** | `academics.read` | View Classes, Subjects, Syllabus & Calendar | YES | YES | YES *(Scoped)* | NO |
| **Academics** | `academics.write` | Manage Years, Classes, Subjects & Calendar | YES | YES | **LOCKED** | **LOCKED** |
| **Academics** | `academics.allocate` | Allocate Teachers to Classes/Subjects & Class Teachers | YES | YES | **LOCKED** | **LOCKED** |
| **Academics** | `academics.syllabus.write` | Manage Lesson Plans & Syllabus Progress | YES | YES | YES *(Scoped)* | **LOCKED** |
| **Academics** | `academics.homework.write` | Create & Manage Homework Assignments | YES | NO | YES *(Scoped)* | **LOCKED** |
| **Academics** | `timetable.read` | View Timetables | YES | YES | YES *(Own)* | **LOCKED** |
| **Academics** | `timetable.write` | Create & Edit Timetables, Periods & Rooms | YES | YES | **LOCKED** | **LOCKED** |
| **Academics** | `timetable.approve` | Approve Class Timetables (`Draft → Approved`) | YES | YES | **LOCKED** | **LOCKED** |
| **Attendance** | `attendance.read` | View Student & Staff Attendance | YES | YES | YES *(Scoped)* | NO |
| **Attendance** | `attendance.mark` | Mark Daily Attendance | YES | YES | YES *(Scoped)* | **LOCKED** |
| **Attendance** | `attendance.correct` | Correct Past Attendance (Audited) | YES | YES | NO | **LOCKED** |
| **Attendance** | `attendance.leaves.apply` | Submit Leave Requests | NO | NO | YES | NO |
| **Attendance** | `attendance.leaves.approve` | Approve / Reject Leave Requests | YES | YES | NO | **LOCKED** |
| **Fees & Accounts** | `fees.summary` | View Read-Only Financial Summary & Overview Charts | YES | YES | **LOCKED** | YES |
| **Fees & Accounts** | `fees.read` | View Detailed Student Fee Ledgers, Receipts & Defaulters | YES | **LOCKED** | **LOCKED** | YES |
| **Fees & Accounts** | `fees.write` | Manage Fee Categories, Structures & Late Fees | YES | **LOCKED** | **LOCKED** | YES |
| **Fees & Accounts** | `fees.collect` | Collect Fee Payments & Print Receipts | YES | **LOCKED** | **LOCKED** | YES |
| **Fees & Accounts** | `fees.concession` | Apply Fee Discounts & Concessions | YES | **LOCKED** | **LOCKED** | YES |
| **Fees & Accounts** | `fees.refund` | Process Fee Refunds & Reversals | YES | **LOCKED** | **LOCKED** | YES |
| **Fees & Accounts** | `fees.expenses` | Record & Manage School Expenses | YES | **LOCKED** | **LOCKED** | YES |
| **Examinations** | `exams.read` | View Exams, Schedules & Results | YES | YES | YES *(Scoped)* | **LOCKED** |
| **Examinations** | `exams.write` | Setup Examinations, Schedules & Grading Rules | YES | YES | NO | **LOCKED** |
| **Examinations** | `exams.marks.entry` | Enter Subject-wise Marks | YES | NO | YES *(Scoped)* | **LOCKED** |
| **Examinations** | `exams.verify` | Verify Entered Marks | YES | YES | NO | **LOCKED** |
| **Examinations** | `exams.publish` | Process & Publish Results / Report Cards | YES | YES | NO | **LOCKED** |
| **Staff & HR** | `teachers.read` | View Teacher & Staff Directory | YES | YES | NO | NO |
| **Staff & HR** | `teachers.write` | Register & Edit Teachers | YES | NO | NO | NO |
| **Staff & HR** | `teachers.self` | Access Personal Teacher Workspace | NO | NO | YES | NO |
| **Staff & HR** | `hr.read` | View Staff Profiles, Departments & Payslips | YES | YES | NO | YES |
| **Staff & HR** | `hr.write` | Manage Non-Teaching Staff Profiles | YES | NO | NO | NO |
| **Staff & HR** | `hr.payroll` | Manage Salaries & Run Payroll | YES | NO | NO | YES |
| **Settings** | `communication.read` | View School Announcements & Circulars | YES | YES | YES | YES |
| **Settings** | `communication.write` | Publish School Announcements & Circulars | YES | YES | NO | NO |
| **Settings** | `communication.settings` | Configure SMS / Email / WhatsApp Integrations | YES | NO | NO | NO |
| **Reports** | `reports.read` | View Role-Permitted Reports | YES | YES | YES | YES |
| **Reports** | `reports.export` | Export PDF & Excel Reports | YES | YES | NO | YES |
| **Settings** | `settings.read` | View School Profile & Configuration | YES | YES | NO | NO |
| **Settings** | `settings.write` | Edit School Profile, Logo & System Rules | YES | **LOCKED** | **LOCKED** | **LOCKED** |
| **Settings** | `users.manage` | Manage School User Accounts, Roles & Permissions | YES | **LOCKED** | **LOCKED** | **LOCKED** |
| **Settings** | `audit.read` | View System Audit Logs | YES | YES | NO | NO |

---

## 4. Backend-Enforced vs. Frontend-Only Restrictions (Audit Transparency)

A secure SaaS system must never rely on hiding UI buttons alone. Below is an honest audit distinguishing **hard backend enforcement** from **frontend-only restrictions** and **known backend permission gaps**.

### A. Strictly Backend-Enforced Controls (Verified via Automated Pytest Suite)
1. **Multi-Tenant Isolation:** Every request derives `ctx.school_id` exclusively from the signed JWT + active `UserSchoolMembership` in `get_current_context()`. Frontend-supplied `school_id` values are never trusted. PostgreSQL Row-Level Security (`app/core/rls.py`) adds a second DB-engine barrier when connected to PostgreSQL.
2. **Parent & Student Portal Cutoff:** `auth.py` and `get_current_context()` reject `parent` and `student` roles with `HTTP 403`; `portals.router` is unmounted (`HTTP 404`).
3. **Role Guardrails (`resolve_role_permissions`):** Hard-strips `FEE_PERMISSION_KEYS` from non-authorized roles, strips `TEACHER_BLOCKED_PERMISSIONS` from Teachers, strips `ACCOUNTANT_BLOCKED_PERMISSIONS` from Accountants, and blocks `users.manage` / `settings.write` escalation even via custom school RBAC overrides.
4. **Teacher Row-Level Scoping (`teacher_scope.py`):**
   - `GET /students` & `GET /students/{id}/profile` → filters/blocks to assigned `(class_id, section_id)`.
   - `GET /academics/classes`, `/subjects`, `/subject-allocations`, `/syllabi`, `/lesson-plans`, `/homework` → filters to assigned scope.
   - `POST/PUT/DELETE` on syllabi, lesson plans, homework → `assert_teacher_subject_access()` returns `403` on unassigned class/subject.
   - `GET /attendance/students` & `POST /attendance/students/mark` → `assert_teacher_class_access()` returns `403` on unassigned class/section.
   - `GET /exams/{id}/schedules`, `GET /exams/{id}/marks`, `POST /exams/{id}/marks/bulk` → `assert_teacher_subject_access()` returns `403` on unassigned class/subject.
   - `GET /timetable/entries` → filters to teacher's own `staff_id`.
5. **Financial Operations Isolation:** `GET /fees/payments`, `/fees/accounts`, `/fees/defaulters`, `/fees/expenses`, `POST /fees/collect`, `POST /fees/refunds`, `POST /fees/expenses` all return `403` for Principal and Teacher.
6. **Report Catalog & Export Filtering (`reports.py`):** `_is_report_allowed()` enforces backend `403` on detailed fee reports for Principal/Teacher, all finance reports for Teacher, and exam reports for Accountant.

### B. Frontend-Only Restrictions & Audited Gaps (Require Future Backend Hardening)
1. **Staff Attendance Marking (`POST /api/v1/attendance/staff/mark`):** Currently checks `require_permission("attendance.mark")`. Because Teachers hold `attendance.mark` for marking *student* attendance, the UI hides/discourages staff attendance for Teachers, **but the backend endpoint does not yet distinguish `attendance.staff.mark` from student `attendance.mark`**. *(Gap #3 — High Priority)*.
2. **Reports Export Permission (`reports.export`):** `ReportsPage.jsx` displays `Export Excel` and `Official PDF` buttons to all roles with `reports.read` (including Teachers), and `GET /reports/{report_type}?format=pdf|excel` checks `reports.read` rather than `reports.export`. *(Gap #9 — Medium Priority)*.
3. **Classrooms & Academic Years Read Endpoints:** `GET /academics/classes` and `GET /academics/years` use `require_school_context` (intentionally so Accountant can map fee structures to classes and Top-Bar Academic Year selector works for all roles).
4. **Deprecated Backend Endpoints Still Mounted:** `library`, `transport`, and `inventory` endpoints inside `operations.py` are hidden from the frontend sidebar/routes and unreachable by the 4 core roles (who lack those permissions), but still exist in the OpenAPI schema (`platform_super_admin` wildcard can still call them).

---

## 5. Customizing Role Permissions (School Admin)

School Admins can adjust non-locked permissions for **Principal**, **Teacher**, and **Accountant** inside **Settings → User Accounts & Roles → Roles & Permissions Matrix**:
- Stored in `role_permission_configs` (`school_id`, `role_name`, `permissions_json`).
- Every change is recorded in `audit_logs` (`users.role_permissions_updated`).
- Locked safety guardrails (`users.manage`, `settings.write`, Teacher fee access, Accountant exam/allocation access) **cannot** be bypassed from the UI or API.

---

## 6. Note on Merging `School Admin` and `Principal` Into One Role

In the current system:
- `school_admin` already possesses **100% of Principal's permissions** (`academics.allocate`, `timetable.approve`, `attendance.leaves.approve`, `exams.publish`, `communication.write`, `audit.read`) **plus** user management (`users.manage`), school configuration (`settings.write`), staff creation (`teachers.write`, `hr.write`), and full fee oversight.
- The only practical differences today are:
  1. `school_admin` sees the **School Admin Dashboard** (Admissions, Staff, User Accounts, Audit Logs) whereas `principal` sees the **Principal Dashboard** (Student/Teacher Attendance, Syllabus Completion, Pending Leave Approve/Reject buttons, Exam Performance, Read-Only Financial Summary).
  2. `principal` is blocked from `users.manage`, `settings.write`, and fee mutations (`fees.collect`/`fees.expenses`).
- **Recommendation (documented in Manual Section 12, Gap #1):** Unify into **3 primary school roles** — **Principal / School Admin** (combined unified executive dashboard + all administrative & academic powers), **Teacher**, and **Accountant** — once you confirm you want code changes applied.
