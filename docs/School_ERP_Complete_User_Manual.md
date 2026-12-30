# School ERP by GrowthNest — Complete User Manual, System Documentation & Workflow Guide

**Product:** School ERP by GrowthNest (Multi-Tenant School Administration ERP)  
**Environment Audited:** Live Application at `http://localhost:8001` (React + Vite + Tailwind CSS + Recharts frontend served alongside Python FastAPI + SQLAlchemy + Alembic backend)  
**Companion Document:** [School_ERP_Role_Permission_Matrix.md](./School_ERP_Role_Permission_Matrix.md)  
**Audit Policy:** Every feature, button, form field, API endpoint, database table, and limitation in this manual was verified directly from source code. No unimplemented functionality is portrayed as working.

---

## Table of Contents

1. [Introduction & System Architecture Overview](#1-introduction--system-architecture-overview)
2. [Complete Application Audit & Feature Status Inventory](#2-complete-application-audit--feature-status-inventory)
3. [User Roles & Responsibilities Summary](#3-user-roles--responsibilities-summary)
4. [Module-by-Module Complete Documentation (15-Point Format)](#4-module-by-module-complete-documentation)
   - [4.0 Platform Super Admin Console (SaaS Owner)](#40-platform-super-admin-console)
   - [4.1 Dashboard (4 Role-Specific Views)](#41-dashboard)
   - [4.2 Students & Admissions](#42-students--admissions)
   - [4.3 Staff & HR](#43-staff--hr)
   - [4.4 Academics (Teacher Allocation, Timetable, Syllabus, Lesson Plans, Homework)](#44-academics)
   - [4.5 Attendance](#45-attendance)
   - [4.6 Fees & Accounts (including School Expenses)](#46-fees--accounts)
   - [4.7 Examinations](#47-examinations)
   - [4.8 Reports & Analytics](#48-reports--analytics)
   - [4.9 Settings (Branding, Users, Roles, Announcements, MFA, Audit Trail)](#49-settings)
5. [Complete Chronological School Workflows (A–K)](#5-complete-chronological-school-workflows)
6. [End-to-End Workflow Diagrams (9 Flowcharts)](#6-end-to-end-workflow-diagrams)
7. [Dashboard Metrics & Chart Explanations](#7-dashboard-metrics--chart-explanations)
8. [Role-Wise Quick Start Guides](#8-role-wise-quick-start-guides)
9. [Troubleshooting & Common Error Resolutions](#9-troubleshooting--common-error-resolutions)
10. [System Gaps & Recommended Improvements](#10-system-gaps--recommended-improvements)
11. [Glossary of Terms](#11-glossary-of-terms)

---

## 1. Introduction & System Architecture Overview

**School ERP by GrowthNest** is a multi-school, multi-tenant **internal School Administration ERP** designed for Indian schools (CBSE, ICSE, State Boards, IB, and custom structures). It manages day-to-day internal operations across admissions, student records, teaching & non-teaching staff, teacher-to-subject allocation, timetables, attendance, fees, school expenses, examinations, reports, and system security.

> **Scope Clarification:** Parent Portals and Student Portals are **intentionally disabled** at both the frontend and backend authentication layers. Only authorized internal school employees and the Platform SaaS Owner can sign in.

### Technical Architecture (Audited)
- **Frontend Layer (`frontend/`):** React 18, Vite 5, Tailwind CSS, Recharts (data visualization), Lucide React icons, React Router v6. Built production static assets (`frontend/dist`) are served directly by FastAPI on port **`8001`**.
- **Backend Layer (`backend/`):** Python FastAPI exposing **158 API paths / 206 HTTP operations** under `/api/v1/*`, SQLAlchemy 2 ORM, Pydantic validation, PyJWT authentication, TOTP MFA (`pyotp`), ReportLab PDF generation (Fee Receipts, Report Cards, ID Cards, TCs, Payslips, Official Reports), and OpenPyXL Excel exports.
- **Database Layer:** **83 normalized SQLAlchemy tables** managed by 4 Alembic migrations (`8ebea0dcfe4e_initial_schema_and_rls`, `0002_postgresql_rls_policies`, `0003_onboarding_rbac_login_ids`, `0004_school_admin_erp`).
  - **Local Preview Engine:** SQLite (`backend/growthnest_dev.db`).
  - **Production Engine:** PostgreSQL 16 with automatic **Row-Level Security (RLS)** on every tenant-scoped table (`app/core/rls.py`).
- **Tenant Isolation Rule:** Every school record carries `school_id`. The backend **never trusts** a `school_id` sent by the browser; it derives the authorized school exclusively from the signed JWT and verified `UserSchoolMembership` database row.
- **File Storage:** Local private storage (`backend/storage/`) with magic-byte validation (`PNG/JPG/WEBP/PDF`) and S3-compatible configuration hooks (`app/core/storage.py`).
- **Demo Mode Banner:** When `DEMO_MODE=true` in `.env`, the top bar displays a **DEMO ENVIRONMENT** pill so users know pre-seeded sample schools (`SPS`, `OIS`) exist alongside real onboarded schools. **All charts and KPIs calculate live from real database rows—none are hardcoded in frontend JavaScript.**

---

## 2. Complete Application Audit & Feature Status Inventory

Every module and feature below was inspected in source code and classified honestly:

| Module | Feature / Sub-Module | Implementation Status | Verified Details |
|---|---|---|---|
| **Authentication** | Unified Login (Email or Internal Login ID + School Code) | **Fully Implemented & Working** | `admin@sps`, `PRI001`, `TCH001`, `ACC001`; rate-limited (`auth.py`). |
| **Authentication** | Forced First-Login Password Change | **Fully Implemented & Working** | Temporary passwords force immediate change before entering app. |
| **Authentication** | Forgot Password / Reset Token Flow | **Fully Implemented (Dev Token)** / **Requires External Config (Email)** | Token generation & confirmation work; outbound email requires SMTP/SES credentials. |
| **Authentication** | TOTP Multi-Factor Authentication (MFA) | **Fully Implemented & Working** | Setup secret, 6-digit TOTP verification & disable in `Settings → MFA & Security`. |
| **Authentication** | Parent & Student Portal Blocking | **Fully Implemented & Working** | Blocked at `auth.py`, `get_current_context()`, and unmounted `portals.router`. |
| **Platform SaaS** | School Onboarding Wizard (3-Step) | **Fully Implemented & Working** | Creates school, active academic year, subscription, and `admin@<code>` credentials. |
| **Platform SaaS** | Service Pricing Plans & Per-School Custom Pricing | **Fully Implemented & Working** | Create/edit monthly & annual `₹` plans; set custom negotiated `₹` per school. |
| **Platform SaaS** | School Activate / Suspend / Deactivate / Permanent Delete | **Fully Implemented & Working** | Cascading permanent deletion across all tenant tables + exclusive users. |
| **Dashboards** | 4 Dedicated Role Dashboards (`Admin`, `Principal`, `Teacher`, `Accountant`) | **Fully Implemented & Working** | Live DB queries via `/api/v1/dashboard/overview` with role-specific summaries. |
| **Students** | Student Directory, Search, Class Filter, Pagination | **Fully Implemented & Working** | Automatically teacher-scoped to assigned classes for `teacher` role. |
| **Students** | New Student Admission & Auto Fee Account Linking | **Partially Implemented (UI Cleanup Needed)** | Admission, enrollment & auto `StudentFeeAccount` work cleanly; modal still displays leftover Parent/Student portal checkboxes. |
| **Students** | 360° Student Profile, Medical (Restricted), Documents, ID Card PDF | **Fully Implemented & Working** | Role-gated Medical & Fee tabs; printable branded PDF ID card. |
| **Students** | Bulk CSV Import, Academic Promotion, Transfer Certificate PDF | **Fully Implemented & Working** | Promotion preserves all historical year enrollments intact. |
| **Staff & HR** | Unified Staff & Faculty Directory + Register Teacher / Staff | **Fully Implemented & Working** | Creates `StaffProfile` + optional internal `TCHxxx` Login ID in one step. |
| **Staff & HR** | Monthly Payroll Run & Branded PDF Payslips | **Partially Implemented** | Running payroll & downloading PDF payslips work; creating/editing Salary Structures & Departments lacks dedicated UI modals (backend APIs exist). |
| **Academics** | Dedicated Teacher Allocation & Class Teachers | **Fully Implemented & Working** | Prevents duplicate Class+Section+Subject allocation (`409`); Teacher Workload summary table; strictly Principal/Admin only. |
| **Academics** | Timetable Grid (Mon–Sat + Sun), Periods & Timings, Room Numbers, Principal Approval | **Fully Implemented & Working** | Teacher & classroom conflict checks (`409`), full-day custom times, CRUD for periods & rooms, `Draft/Approved` status. |
| **Academics** | Syllabus Progress Tracker & Lesson Plans | **Fully Implemented & Working** | Teacher-scoped CRUD; live Principal syllabus completion bar chart. |
| **Academics** | Homework & Assignments | **Fully Implemented & Working** | Teacher-scoped posting & listing (delete endpoint exists in backend; UI delete button pending). |
| **Academics** | Classes, Sections, Subjects, Board Config, Academic Calendar | **Partially Implemented** | Classes, Sections, Subjects, Calendar CRUD work; creating new Academic Years & editing Board Config lack UI forms (backend APIs exist). |
| **Attendance** | Student Daily Attendance Marking (Bulk & Per-Student) | **Fully Implemented & Working** | Teacher-scoped (`403` on unassigned class); triggers correction audit logs on status change. |
| **Attendance** | Staff / Teacher Daily Attendance | **Partially Implemented (Permission Gap)** | Works for Admin/Principal; backend `POST /attendance/staff/mark` checks `attendance.mark` which Teachers also hold. |
| **Attendance** | Leave Requests & Principal Approvals | **Partially Implemented** | Listing & Approve/Reject work (both on Principal Dashboard and Attendance page); **no UI form yet for Teachers to submit a leave request** (backend `POST /attendance/leaves` works). |
| **Attendance** | Attendance Corrections Audit & Graphical 30-Day Trend | **Fully Implemented & Working** | Logs old/new status & reason; stacked bar chart renders live DB data. |
| **Fees & Accounts** | Fee Analytics (6 KPI Cards + 5 Interactive Charts) | **Fully Implemented & Working** | 100% live DB calculations in `₹`; Principal gets Read-Only summary view. |
| **Fees & Accounts** | Fee Collection, Partial Payments, Printable Branded PDF Receipts | **Fully Implemented & Working** | Idempotency keys prevent duplicate payments; school logo/signature embedded on PDF/Print receipt. |
| **Fees & Accounts** | Concessions, Refunds/Reversals, Defaulters & Excel Export | **Fully Implemented & Working** | Immutable financial ledger (completed payments never silently deleted). |
| **Fees & Accounts** | Fee Categories & Late Fee Penalties | **Partially Implemented** | Backend APIs (`POST /fees/categories`, `POST /fees/penalties`) work; UI currently lacks standalone buttons to create new categories or manually post late penalties. |
| **Fees & Accounts** | School Expense Management & Net Cashflow | **Fully Implemented & Working** | Record/list/cancel operational expenses (`school_expenses`), category charts & net surplus. |
| **Examinations** | Exams, Marks Entry (Teacher-Scoped), Verification, Publishing, PDF Report Cards & Excel | **Partially Implemented** | Marks entry, verification, result processing, PDF report cards & Excel sheets work; UI lacks modals to add Subject Exam Schedules or custom Grading Scales (backend APIs exist). |
| **Reports Hub** | 13 Centralized Reports with Filters, PDF, Excel & Print | **Partially Implemented (UI Default Bug)** | Backend & exports work cleanly; `ReportsPage.jsx` defaults to `fee_collection` on mount causing an initial `403` toast for Teachers/Principals until another report is clicked. |
| **Settings** | School Profile, White-Label Logo & Signature Upload, Receipt Rules | **Fully Implemented & Working** | Immediately updates sidebar, receipts, report cards, TCs, and ID cards. |
| **Settings** | User Accounts (Auto Login IDs, Bulk Import, Reset Password, Deactivate, Permanent Delete) | **Fully Implemented & Working** | Supports 4 internal roles; permanent delete cleans up exclusive user rows. |
| **Settings** | Roles & Permissions Matrix (School-Level Customization) | **Fully Implemented & Working** | Customizes Principal/Teacher/Accountant within hard backend safety guardrails. |
| **Settings** | Announcements, Circulars & In-App Notifications | **Fully Implemented & Working** | Live in-app delivery + top-bar unread indicator. |
| **Settings** | External SMS / Email / WhatsApp / Online Payment Gateway | **Requires External Configuration** | Honest status (`not_configured`) until real provider API credentials are saved. |
| **Removed Modules** | Library, Transport, Inventory & Assets | **Not Implemented (Removed from UI)** | Removed from sidebar/routes per user direction; legacy DB tables & unused backend routes remain dormant. |

---

## 3. User Roles & Responsibilities Summary

*(See [School_ERP_Role_Permission_Matrix.md](./School_ERP_Role_Permission_Matrix.md) for the full 47-permission table and backend vs. frontend enforcement breakdown.)*

1. **Platform Super Admin (`superadmin@growthnest.in`):** The SaaS company owner (GrowthNest). Onboards new schools, sets pricing plans and custom per-school `₹` pricing, suspends/activates/permanently deletes schools, resets School Admin passwords, and broadcasts platform announcements.
2. **School Administrator (`admin@sps`):** Owns school-level configuration, white-label branding (logo & signature), academic structures (classes, sections, subjects), student admissions & promotions, staff registration, user account creation/deletion, role permissions, and full audit logs.
3. **Principal (`PRI001`):** Owns academic oversight — allocates teachers to classes/sections/subjects, assigns class teachers, creates and formally **approves** timetables, approves staff leave requests, monitors syllabus progress & attendance, conducts examinations & publishes report cards, and views a **read-only Financial Summary**.
4. **Teacher (`TCH001`):** Strictly scoped to their assigned classes and subjects. Views their timetable, assigned student list, marks daily student attendance, creates lesson plans, updates syllabus progress, assigns homework, enters subject examination marks, views announcements, and applies for leave. Cannot see any fee data or alter allocations.
5. **Accountant (`ACC001`):** Owns financial operations — fee structures, student fee ledgers, fee collection (full/partial), printable PDF receipts, concessions, refunds/reversals, defaulter follow-up, **School Expense Management**, Net Cashflow tracking, monthly payroll execution, and financial reports. Strictly blocked from Teacher Allocation, Academics, Attendance, and Examinations.

> **Important Note on Unifying School Admin & Principal:** You noted that in your school operations, **School Admin and Principal are the same person**. Currently the codebase keeps `school_admin` and `principal` as two separate accounts/dashboards. See **Section 10 (Gap #1)** for the exact recommended merge plan once you approve code updates.

---

## 4. Module-by-Module Complete Documentation

Every module below follows the standardized 15-point operational specification.

---

### 4.0 Platform Super Admin Console

1. **Feature Name:** Platform Super Admin Console (Multi-Tenant SaaS Management).
2. **Purpose:** Central SaaS owner workspace to onboard, price, monitor, suspend, or permanently delete client schools.
3. **Why Needed:** Enables GrowthNest to sell the same ERP platform to dozens/hundreds of independent Indian schools with complete data isolation.
4. **Responsible Role:** Platform Super Admin (`platform_super_admin`).
5. **Other Roles with Access:** None (strict `403` for all school roles).
6. **Prerequisites:** Sign in with `superadmin@growthnest.in` (no School Code required).
7. **Where to Find:** Automatically loads at `/platform` upon Platform Super Admin login.
8. **Step-by-Step Instructions:**
   - **Onboard New School:** Click **+ Onboard New School** → Step 1: Enter School Name, unique School Code (e.g. `GVS`), Board (CBSE/ICSE/State), City/State, Contact → Step 2: Select Academic Year (`2026-27`), Subscription Plan, Billing Cycle, and optional Custom Negotiated Price (`₹`) → Step 3: Enter School Admin Name (optional email/phone) → Submit → Copy the generated `admin@<code>` Login ID and Temporary Password.
   - **Manage Pricing Plans:** Open **Subscription Plans** tab → click **+ Create Pricing Plan** or **Edit Price** on any plan card → update monthly/annual `₹`, student/staff/storage limits → Save.
   - **Set Per-School Custom Pricing:** On **Schools** tab → click the **Tag** (`Set Custom Pricing / Plan`) icon → choose plan, billing cycle, custom `₹` amount, start/end dates → Save.
   - **Control School Status / Permanent Delete:** Click status buttons (Activate / Suspend / Deactivate), **Key** icon (Reset Admin Password), **Activity** icon (inspect usage), or red **Trash** icon (Permanently Delete School & all its tenant records/users after typing/confirming).
9. **Required Input Fields:** School Name, School Code, Board Type, Admin Full Name; for pricing: Plan Name, Code, Monthly/Annual `₹`, Max Students/Staff/Storage.
10. **What Happens After Saving:** Creates `schools`, `school_settings`, `academic_years`, `school_subscriptions`, `users`, and `user_school_memberships` atomically; logs action in `audit_logs`.
11. **Where Saved Info Appears:** **Schools** table, **Subscription Plans** cards, **Platform Audit Logs** tab, and Login authentication lookup.
12. **Other Modules Using This Data:** Every school module uses `school_id`, `school_settings`, and active `academic_years`.
13. **Approval Process:** Direct Super Admin execution; irreversible deletions require modal confirmation.
14. **Possible Errors & Resolutions:** `409 School code already exists` → pick a unique 2–8 character code; `400 Cannot delete plan in use` → move active schools to another plan first.
15. **Available Reports & Outputs:** Platform KPIs (Registered Schools, Platform Students/Teachers, Annual SaaS Revenue `₹`, Storage Used), School Activity Modal, Platform Audit Log table.

![Platform Super Admin Console](./screenshots/02_platform_super_admin.png)
*Figure 1: Platform Super Admin Console — SaaS Owner KPIs & Editable Subscription Pricing Plans (`/platform`).*

---

### 4.1 Dashboard

1. **Feature Name:** Role-Specific Operational Dashboards (School Admin, Principal, Teacher, Accountant).
2. **Purpose:** Gives each employee an immediate, clutter-free operational view tailored solely to their responsibilities.
3. **Why Needed:** Prevents information overload and protects sensitive financial/administrative data from unauthorized roles.
4. **Responsible Role:** Each signed-in user sees their own role dashboard.
5. **Other Roles with Access:** All 4 internal school roles (`dashboard.read`).
6. **Prerequisites:** Active user account assigned to an active school.
7. **Where to Find:** Sidebar → **1. Dashboard** (`/dashboard`), default landing page after login.
8. **Step-by-Step Instructions:**
   - Review top KPI cards (click any KPI card to jump straight into its module).
   - Use the top-bar **Academic Year** selector (`AY 2026-27`) to recalculate dashboard metrics for a specific year.
   - **School Admin:** Check Admission Trends, Class Strength, User Account Status by Role, Recent Admissions, and Recent System Activity; use quick buttons (`Admit Student`, `Staff & HR`, `User Accounts`, `School Settings`, `Reports`).
   - **Principal:** Monitor Student & Teacher Attendance, Syllabus Progress %, Pending Leaves (click **Approve** or **Reject** right inside the dashboard widget!), Exam Performance, Upcoming Exams, and Read-Only Financial Overview.
   - **Teacher:** Check **Today's Timetable** (toggle **View Full Week**), verify **My Assigned Classes & Subjects**, review Recent Lesson Plans/Homework/Announcements, and click **Mark Attendance** or **Enter Marks**.
   - **Accountant:** Monitor Expected/Collected/Outstanding Fees, Today's Collection, Total Expenses, Net Cashflow, switch Monthly Collection between `Apr–Mar` and `Jan–Dec`, and inspect Recent Fee Transactions & Priority Defaulters.
9. **Required Input Fields:** Optional Academic Year dropdown and Monthly Collection period toggle (`Apr–Mar` / `Jan–Dec`).
10. **What Happens After Saving:** Clicking **Approve/Reject** on a Principal Dashboard leave item updates `leave_requests` and logs to `audit_logs` immediately.
11. **Where Saved Info Appears:** Leave status updates across Attendance → Leave Requests and the Teacher's Dashboard.
12. **Other Modules Using This Data:** Aggregates live data from Students, Staff, Attendance, Academics (Syllabus/Timetable/Homework/Lesson Plans), Fees, Expenses, Exams, Announcements, and Audit Logs.
13. **Approval Process:** Principal/Admin approve pending leaves directly from the dashboard.
14. **Possible Errors & Resolutions:** Empty chart states appear cleanly if no attendance/marks/expenses have been recorded yet in the selected academic year.
15. **Available Reports & Outputs:** Live interactive Recharts visualizations with hover tooltips and drill-down navigation.

![School Admin Dashboard](./screenshots/03_school_admin_dashboard.png)
*Figure 2: School Admin Dashboard showing the clean 9-section sidebar, 4 core KPIs, Admission Trends, Class Strength, and User Account Status (`/dashboard`).*

![Principal Dashboard](./screenshots/04_principal_dashboard.png)
*Figure 3: Principal Dashboard showing Academic Oversight KPIs, Read-Only Financial Summary strip, Attendance Analytics, and Syllabus Completion charts (`/dashboard`).*

---

### 4.2 Students & Admissions

1. **Feature Name:** Students & Admissions Management (Directory, New Admission, 360° Profile, Bulk CSV Import, Academic Promotion, Transfer Certificates).
2. **Purpose:** Central lifecycle management of every student from admission to promotion, document storage, ID card printing, and withdrawal/TC issuance.
3. **Why Needed:** Serves as the single source of truth for student rosters used by Attendance, Fees, Examinations, and Reports.
4. **Responsible Role:** School Admin (Full CRUD, Delete, Medical Edit) & Principal (Admit, Edit, Promote, Medical Read).
5. **Other Roles with Access:** Teacher (`students.read` — strictly filtered to students in assigned classes/sections); Accountant (`students.read` — read-only lookup).
6. **Prerequisites:** At least one active Academic Year, Class, and Section must exist in **Academics**.
7. **Where to Find:** Sidebar → **2. Students & Admissions** (`/students`) and Student 360° Profile (`/students/:studentId`).
8. **Step-by-Step Instructions:**
   - **Admit a Student:** Click **+ Admit Student** → fill Admission No, Name, DOB, Gender, Class, Section, Roll No, Father/Guardian Name & Phone, Admission Date, Address → click **Complete Admission**.
   - **View 360° Student Profile:** Click any student row in **Student Directory** → switch across Personal & Family, Academic History, Attendance, Fees & Receipts *(Admin/Accountant only)*, Exams, Documents *(upload certificates/photos)*, and Medical *(Restricted — Admin/Principal only)*. Click **Print ID Card** for an official PDF ID card.
   - **Bulk CSV Import:** Open **Bulk CSV / Excel Import** tab → click **Download CSV Template** → populate rows → click **Upload Completed CSV**.
   - **Promote Students:** Open **Student Promotion** tab → choose From Year, To Year, Target Class & Section → check students → click **Promote Selected Student(s)**.
   - **Issue Transfer Certificate (TC):** Open **Transfer Certificates** tab → click **+ Issue TC** → pick student, TC No, date, leaving reason → print official PDF TC.
9. **Required Input Fields:** Admission Number (unique per school), First Name, Date of Birth, Gender, Admission Date, Class, Section.
10. **What Happens After Saving:** Creates `students` + `student_enrollments` records; **automatically creates a `student_fee_accounts` record** if an active `FeeStructure` exists for that class & academic year; records audit trail.
11. **Where Saved Info Appears:** Student Directory, Class Attendance Roster, Fee Ledger (if structure exists), Exam Marks Roster, Student Strength Report, and Dashboard KPIs.
12. **Other Modules Using This Data:** Attendance, Fees & Accounts, Examinations, Reports & Analytics, Global Search.
13. **Approval Process:** No multi-step approval; admissions, medical updates, promotions, and TCs are audit-logged.
14. **Possible Errors & Resolutions:** `409 Duplicate admission number` → use a unique admission number; `403 Access denied` (for Teacher) → teacher is not allocated to that student's class/section.
15. **Available Reports & Outputs:** Printable PDF Student ID Card, Printable PDF Transfer Certificate, Student Strength / Admission / Class-Wise Student / Parent Contact reports (PDF & Excel).

---

### 4.3 Staff & HR

1. **Feature Name:** Staff & HR Management (Unified Faculty/Employee Directory, Registration & Payroll).
2. **Purpose:** Manages all teaching and non-teaching employees, provisions internal ERP login credentials automatically, and processes monthly payroll with branded PDF payslips.
3. **Why Needed:** Connects employee records directly to Teacher Allocation, Timetable, Staff Attendance, and Payroll without double entry.
4. **Responsible Role:** School Admin (Register Teachers & Non-Teaching Staff, Run Payroll); Accountant (View Staff & Run Payroll / Download Payslips).
5. **Other Roles with Access:** Principal (`teachers.read`, `hr.read` — read-only directory). Teachers are blocked.
6. **Prerequisites:** Active school account; Salary Structures populated for staff included in Payroll.
7. **Where to Find:** Sidebar → **3. Staff & HR** (`/staff`).
8. **Step-by-Step Instructions:**
   - **Filter Directory:** Use **All Staff / Teaching Faculty / Non-Teaching** filter pills and search box (searches name, employee code, subject, department).
   - **Register Teacher:** Click **Register Teacher** → enter Employee Code, Full Name, Email, Phone, Qualification, Subject Specialization, Joining Date, Experience → keep *"Auto-generate internal Teacher ERP Login ID"* checked → click **Register Teacher** → copy the generated `TCHxxx` Login ID and Temporary Password.
   - **Add Non-Teaching Staff:** Click **Add Non-Teaching Staff** → enter Employee Code, Name, Email, Phone, Joining Date → Save.
   - **Run Monthly Payroll:** Click **Run Payroll** → select Month (1–12) & Year → click **Generate Payslips** → switch to **Payroll & Payslips** tab → click **PDF** beside any payslip to download.
9. **Required Input Fields:** Employee Code (unique per school), Full Name, Email, Phone, Joining Date.
10. **What Happens After Saving:** Creates `staff_profiles` row; if `create_login=true`, also creates `users` + `user_school_memberships` with auto-generated `TCHxxx` Login ID and temporary password; payroll creates `payroll_runs` + `payslips`.
11. **Where Saved Info Appears:** Staff Directory, **Academics → Teacher Allocation** dropdown, **Timetable** teacher selector, **Attendance → Staff Attendance**, **Settings → User Accounts**, and Dashboard Staff KPI.
12. **Other Modules Using This Data:** Academics (Teacher Allocation & Timetable), Attendance, Settings (User Accounts), Reports (Teacher Report).
13. **Approval Process:** Direct Admin/Accountant execution; payroll runs enforce uniqueness per `(school_id, month, year)` to prevent double payout.
14. **Possible Errors & Resolutions:** `409 Employee code already exists` → enter a unique code; `409 Payroll already run for this month` → view existing payslips under the Payroll tab.
15. **Available Reports & Outputs:** Branded PDF Payslips per employee, Teacher & Faculty Report (PDF/Excel).

![Staff & HR Management](./screenshots/07_staff_hr.png)
*Figure 4: Unified Staff & HR Management showing Teaching & Non-Teaching directory, net monthly salaries, and Payroll actions (`/staff`).*

---

### 4.4 Academics

1. **Feature Name:** Academic Management Hub (Teacher Allocation, Timetable & Rooms, Syllabus & Lesson Plans, Homework, Classes & Sections, Subjects, Academic Calendar).
2. **Purpose:** Central academic engine controlling class structure, teacher-to-subject assignments, period schedules, classroom allocation, syllabus completion, lesson plans, and homework.
3. **Why Needed:** Establishes the exact ownership graph connecting Classes, Sections, Subjects, and Teachers that drives Teacher scoping, Attendance, Timetables, and Exams.
4. **Responsible Role:** Principal & School Admin (Setup, Teacher Allocation, Timetable Creation & Approval); Teachers (Lesson Plans, Syllabus Progress, Homework for assigned subjects).
5. **Other Roles with Access:** Accountant is strictly **blocked (`403`)** from Academics operations.
6. **Prerequisites:** Classes, Sections, Subjects, and Teachers created before allocating teachers or building timetables.
7. **Where to Find:** Sidebar → **4. Academics** (`/academics`).
8. **Step-by-Step Instructions:**
   - **Tab 1 — Teacher Allocation (`?tab=allocation`):**
     - Select Class, Section, Subject, Teacher, and Periods/Week → click **Allocate Teacher** (repeat for multiple classes/subjects per teacher).
     - On the right card (**Assign Class Teacher**), pick Class, Section, and homeroom Class Teacher → click **Save Class Teacher**.
     - Filter active allocations by Class or Teacher, delete invalid rows with the Trash icon, and monitor **Teacher Workload Summary** at the bottom.
     - *(Teachers see only their own read-only allocations.)*
   - **Tab 2 — Timetable & Rooms (`?tab=timetable`):**
     - **Weekly Timetable Grid:** Select Class & Section → optionally toggle **Include Sunday** (Mon–Sat shown by default) → click any empty cell or **+ Assign Slot** to schedule Subject, Teacher, and Room Number. Principal/Admin click **Approve Timetable** to lock status from `Draft` to `Approved`.
     - **Periods & Timings:** Click **+ Add Period / Break**, **Edit**, or **Delete** to customize start/end times (24-hour time picker, e.g., `08:30` to `15:30` or any afternoon slots).
     - **Room Numbers:** Click **+ Add Room Number**, **Edit**, or **Delete** to manage room numbers, buildings, floors, room types, and capacities.
   - **Tab 3 — Syllabus & Lesson Plans (`?tab=syllabus`):** Click **+ Syllabus Topic** or use the quick `50%` / `100%` update buttons to record chapter progress. Click **+ Lesson Plan** to record lesson date, objectives, and teaching method, and **Cycle Status** (`Planned → In Progress → Completed`).
   - **Tab 4 — Homework (`?tab=homework`):** Click **+ Assign Homework** → select assigned Class, Section, Subject, Title, Instructions, Assigned Date, Due Date → **Post Homework**.
   - **Tab 5 & 6 — Classes & Sections / Subjects:** Click **+ Class**, **+ Section**, or **+ Subject** in the top-right header to configure academic structures and default max/pass marks.
   - **Tab 7 — Academic Calendar:** Click **+ Calendar Event** to add holidays, exams, sports days, or school events.
9. **Required Input Fields:** Allocation: Class, Section, Subject, Teacher; Timetable Slot: Day, Period, Subject, Teacher; Lesson Plan: Class, Subject, Date, Title; Homework: Class, Subject, Title, Assigned/Due Dates.
10. **What Happens After Saving:** Writes to `class_subject_allocations`, `class_teachers`, `timetable_entries`, `timetable_approvals`, `period_configs`, `classrooms`, `syllabi`, `lesson_plans`, `homework_assignments`, and `academic_calendar_events`.
11. **Where Saved Info Appears:** Immediately unlocks assigned classes/students/subjects for that Teacher across Students, Attendance, Exams, and Teacher Dashboard; updates Principal Dashboard Syllabus Progress chart and Approved Timetable count.
12. **Other Modules Using This Data:** Students (enrollments & teacher filtering), Attendance (class/section permissions), Examinations (subject marks entry scoping), Dashboard (Teacher Timetable & Principal Syllabus chart).
13. **Approval Process:** Class-section timetables have explicit **Principal Approval** (`POST /api/v1/timetable/approvals`, logged to `audit_logs`).
14. **Possible Errors & Resolutions:**
    - `409 Duplicate allocation` → that class+section+subject already has a teacher; delete or edit the existing row.
    - `409 Timetable Conflict: teacher already assigned` → same teacher is busy in another class at that day/period.
    - `409 Timetable Conflict: classroom already occupied` → pick another Room Number.
    - `403 Access denied` (Teacher) → teacher attempted to post a lesson plan/homework for an unassigned class or subject.
15. **Available Reports & Outputs:** Teacher Workload Summary table, Weekly Timetable Grid, Principal Syllabus Completion chart.

![Dedicated Teacher Allocation](./screenshots/05_teacher_allocation.png)
*Figure 5: Dedicated Teacher Allocation screen in Academics showing Class + Section + Subject → Teacher allocation, Class Teacher assignment, and filterable allocation table (`/academics?tab=allocation`).*

![Teacher Timetable & Rooms](./screenshots/06_teacher_timetable.png)
*Figure 6: Teacher Workspace showing role-filtered 6-item sidebar and Weekly Timetable Grid with periods extending to afternoon slots (14:45), Sunday toggle, Periods & Timings, and Room Numbers tabs (`/academics?tab=timetable`).*

---

### 4.5 Attendance

1. **Feature Name:** Attendance & Leave Management (Student Daily Attendance, Staff Attendance, Leave Approvals, Corrections Audit, Graphical Reports).
2. **Purpose:** Records daily presence/absence for students and staff, tracks leave approvals, maintains an immutable correction trail, and visualizes 30-day attendance trends.
3. **Why Needed:** Ensures daily student accountability, flags chronically low-attendance students, and feeds Principal oversight metrics.
4. **Responsible Role:** Teachers mark daily attendance for their assigned classes; Principal & School Admin mark/monitor all classes, mark staff attendance, approve/reject leaves, and review audited corrections.
5. **Other Roles with Access:** Accountant is strictly blocked (`403`).
6. **Prerequisites:** Students enrolled in Class/Section; Teachers allocated to classes before marking.
7. **Where to Find:** Sidebar → **5. Attendance** (`/attendance`).
8. **Step-by-Step Instructions:**
   - **Student Daily Attendance:** Select Class, Section, and Date → click **Mark All Present** for speed → toggle individual students to `Absent`, `Late`, `Half Day`, or `On Leave` with optional remarks → click **Save Attendance**.
   - **Teacher & Staff Attendance:** Switch to **Teacher & Staff Attendance** tab → select Date → choose status per staff member → click **Save**.
   - **Leave Requests & Approvals:** Switch to **Leave Requests & Approvals** tab → Principal/Admin click green **Check** (Approve) or red **X** (Reject) on pending requests.
   - **Attendance Corrections Audit:** View every historical status change (`old_status → new_status`, date, reason).
   - **Graphical Attendance Reports:** View stacked Daily Attendance Trend (Last 14 Days) bar chart.
9. **Required Input Fields:** Class, Section, Attendance Date, and status per student (`present | absent | late | half_day | on_leave`).
10. **What Happens After Saving:** Upserts `student_attendance` rows; if an already-saved student status is changed, automatically writes an `attendance_correction_logs` entry; records audit log.
11. **Where Saved Info Appears:** Student 360° Profile Attendance tab, Principal Dashboard Attendance KPIs & 30-Day Doughnut, Low-Attendance Students widget, and Attendance Report.
12. **Other Modules Using This Data:** Students Profile, Principal Dashboard, Reports Hub.
13. **Approval Process:** Leave requests require Principal/Admin approval (`POST /attendance/leaves/{id}/decision`). Attendance status edits are automatically logged to `attendance_correction_logs`.
14. **Possible Errors & Resolutions:** `403 Access denied: you are not assigned to this class/section` → Principal must allocate the teacher to that class first; **Note:** See Gap #2 regarding the missing UI form for Teachers to submit new leave requests from `/attendance`.
15. **Available Reports & Outputs:** 14-Day Stacked Daily Trend Chart, Attendance Corrections Audit table, Centralized Attendance Report (PDF/Excel).

---

### 4.6 Fees & Accounts

1. **Feature Name:** Fees & Accounts Management (Analytics, Fee Ledger & Collection, Receipts, Defaulters, Structures, Refunds, School Expenses).
2. **Purpose:** End-to-end school financial accounting in Indian Rupees (`₹`): class fee plans, full/partial collection, white-label printable PDF receipts, concessions, refunds, defaulter tracking, and operational expense management.
3. **Why Needed:** Eliminates calculation errors, prevents duplicate payments/receipts, enforces immutable financial auditability, and tracks true Net Cashflow.
4. **Responsible Role:** Accountant & School Admin (Full operational access).
5. **Other Roles with Access:** Principal (`fees.summary` — **Read-Only Financial Summary Overview** showing KPIs & charts only, with zero collection/edit/expense buttons); Teacher is strictly **blocked (`403`)**.
6. **Prerequisites:** Classes & Academic Year configured; Fee Categories & Class Fee Structures created before collecting fees.
7. **Where to Find:** Sidebar → **6. Fees & Accounts** (`/fees`).
8. **Step-by-Step Instructions:**
   - **Analytics Tab:** Inspect 6 summary cards + 5 interactive charts (Collection vs Outstanding Doughnut, Monthly Collection Apr–Mar / Jan–Dec, Class-wise Collection, Monthly Collection vs Outstanding Trend, Payment Mode Distribution).
   - **Create Fee Structure:** Click **+ New Fee Structure** → pick Class, Name, Category, Annual Fee (`₹`), Due Date → **Create & Assign** (auto-creates/syncs `StudentFeeAccount` rows for enrolled students in that class).
   - **Collect Fee Payment:** Open **Fee Ledger** tab → click **Collect** on a student → enter Amount (supports full or partial payment), Payment Mode (`UPI`, `Cash`, `Bank Transfer`, `Online`, `Cheque`), Date, UTR/Transaction Ref, Remarks → click **Record Payment & Print Receipt** → branded school receipt modal opens immediately for **Print** or **Download Official PDF**.
   - **Apply Concession:** On **Fee Ledger**, click **Concession** (`%`) → choose type (Scholarship / Merit / Sibling / Staff Ward / Financial Aid), Amount (`₹`), and Reason → Save.
   - **Process Refund / Reversal:** Open **Receipts** tab → click **Refund** on a payment → enter Refund Amount, Mode, Ref, and mandatory Audit Reason → **Confirm Refund** (never deletes original transaction).
   - **Manage Defaulters:** Open **Defaulters** tab → filter overdue students → click **Export Defaulters Excel** for follow-up.
   - **Record School Expenses:** Open **Expenses** tab (or click **Record Expense** in header) → enter Date, Category (`Utilities`, `Maintenance`, `Stationery`, `Salaries`, `Events`, `Infrastructure`, `Other`), Title, Vendor, Amount (`₹`), Mode, Voucher/Ref No → **Save Expense**. Cancel erroneous expenses via Trash icon (soft-cancels with audit log).
9. **Required Input Fields:** Payment: Account ID, Amount (`> 0`), Payment Mode, Date; Expense: Date, Category, Title, Amount (`> 0`), Mode; Refund: Payment ID, Amount, Reason.
10. **What Happens After Saving:** Atomically updates `student_fee_accounts` balance & status (`unpaid | partial | paid | overdue`), inserts immutable `fee_payments` row with unique sequential `receipt_number` + `idempotency_key`, writes `audit_logs`, and refreshes all charts/dashboards immediately.
11. **Where Saved Info Appears:** Payment History & Receipts, Student 360° Profile *(Admin/Accountant only)*, Accountant Dashboard, Principal Read-Only Financial Summary, and Financial Reports.
12. **Other Modules Using This Data:** Dashboard Analytics, Student Profile, Reports Hub, Global Search (Receipt lookup for Admin/Accountant).
13. **Approval Process:** Completed payments cannot be deleted — only reversed via audited `FeeRefund` entries. Expenses cancel via audited soft-status change (`cancelled`).
14. **Possible Errors & Resolutions:** `400 Payment exceeds outstanding balance` → collect only up to remaining balance; `403 Missing required permission` → Principal/Teacher attempted operational fee endpoint.
15. **Available Reports & Outputs:** White-Label Branded PDF & Printable Fee Receipts (with School Logo, Signature & Amount in Indian Words), Fee Defaulters Excel Export, Fee Collection / Outstanding / Defaulters / Financial Summary PDF & Excel Reports.

![Accountant Fees & Expenses](./screenshots/08_accountant_fees_expenses.png)
*Figure 7: Accountant Workspace — Fees & Accounts Management with 6 KPI cards, 7 financial tabs including Expenses, and live analytics (`/fees`).*

![Principal Read-Only Financial Summary](./screenshots/09_principal_readonly_finance.png)
*Figure 8: Principal Workspace — Read-Only Financial Summary Overview showing Collection vs Outstanding, Monthly Collection, Class-wise Collection, and Payment Modes without transaction buttons (`/fees`).*

---

### 4.7 Examinations

1. **Feature Name:** Examination & Result Management (Exams, Schedules, Subject-wise Marks Entry, Verification, Grading Rules & Branded Report Cards).
2. **Purpose:** Conducts unit tests, midterms, half-yearly, and annual exams using configurable board grading scales and generates official school-branded PDF Report Cards and Excel Result Sheets.
3. **Why Needed:** Ensures rule-based pass/fail calculations (never hardcoded to one board) and keeps marks entry strictly scoped to subject teachers.
4. **Responsible Role:** Principal & School Admin (Create Exams, Verify Marks, Process & Publish Results); Teachers (Enter Subject-wise Marks for assigned subjects only).
5. **Other Roles with Access:** Accountant is strictly **blocked (`403`)**.
6. **Prerequisites:** Exam Types, Grading Scales, Subjects, and Class Enrollments configured; Teachers allocated to Class+Subject.
7. **Where to Find:** Sidebar → **7. Examinations** (`/exams`).
8. **Step-by-Step Instructions:**
   - **Create Exam:** Click **+ Create Exam** → enter Name (e.g. `Annual Exam 2026-27`), select Exam Type, Grading Scale, Start & End Dates → **Create Exam**.
   - **Enter Subject Marks (Teacher / Admin):** Switch to **Subject-wise Marks Entry** tab → select Class & Subject schedule from dropdown → type marks obtained (or check `Absent`) → click **Save Marks**.
   - **Verify & Publish Results (Principal / Admin):** Select the exam in the top dropdown → click **Verify & Process Results** → backend verifies all entered marks, computes total marks, percentage, board grade, class rank, and pass/fail status according to the exam's configured Grading Scale, and publishes results.
   - **Download Report Cards & Class Sheet:** Open **Results & Report Cards** tab → click **PDF Card** beside any student for an official school-branded Report Card PDF, or **Export Excel Sheet** for the entire class result ledger.
   - **Inspect Grading Rules:** Open **Grading Rules** tab to view configured grade bands (e.g., CBSE A1–E, ICSE Grade 1–9) and minimum passing percentages.
9. **Required Input Fields:** Exam Name, Exam Type, Grading Scale, Start/End Dates; Marks: Marks Obtained (`0` to `max_marks`) or `Absent`.
10. **What Happens After Saving:** Saves `exam_marks` (`draft` → `verified`), computes `exam_results`, updates examination status to `published`, and writes audit entries.
11. **Where Saved Info Appears:** Class Result Sheet, Student 360° Profile Exams tab, Principal Dashboard Exam Performance chart, and Examination Reports.
12. **Other Modules Using This Data:** Student Profile, Principal Dashboard, Reports Hub.
13. **Approval Process:** Marks entered by Teachers (`draft`) require Principal/Admin **Verify & Process Results** (`exams.verify` + `exams.publish`) before appearing as published results.
14. **Possible Errors & Resolutions:** `400 Marks must be between 0 and max_marks` → check maximum marks; `403 Access denied` (Teacher) → teacher is not allocated to that class+subject; **Note:** See Gap #5 regarding adding Subject Exam Schedules via UI.
15. **Available Reports & Outputs:** Individual School-Branded PDF Report Cards, Class Result Sheet Excel Export, Examination Result & Student Performance Reports.

---

### 4.8 Reports & Analytics

1. **Feature Name:** Centralized Reports & Analytics Hub.
2. **Purpose:** Unified printable, PDF, and Excel reporting center across all permitted school datasets.
3. **Why Needed:** Enables management, compliance, parent-meeting, and audit reporting from live database records in one place.
4. **Responsible Role:** School Admin, Principal, Accountant, Teacher (each sees only role-permitted reports).
5. **Other Roles with Access:** All 4 internal roles (`reports.read`), dynamically filtered by `_is_report_allowed()`.
6. **Prerequisites:** Transactional data recorded in the underlying modules.
7. **Where to Find:** Sidebar → **8. Reports & Analytics** (`/reports`).
8. **Step-by-Step Instructions:**
   - Choose a report from the **Available Reports** left panel (13 reports total: Student Strength, Admissions, Class-wise Students, Attendance, Fee Collection, Outstanding Fees, Fee Defaulters, Examinations, Student Performance, Teachers, Parent Contacts, Financial Summary, Daily Activity).
   - Set optional filters (**Class**, **Date From**, **Date To**, **Search**) and click **Apply Filters**.
   - Click **Print**, **Export Excel**, or **Official PDF** (generates branded PDF with school header).
9. **Required Input Fields:** Selected report type (filters are optional).
10. **What Happens After Saving:** Read-only reporting queries; generates live JSON table, `.xlsx`, or `.pdf` stream directly from DB.
11. **Where Saved Info Appears:** Displayed on screen or downloaded to your computer.
12. **Other Modules Using This Data:** Reads across Students, Attendance, Fees, Examinations, Staff, and Audit Logs.
13. **Approval Process:** None (role-restricted read/export).
14. **Possible Errors & Resolutions:** **Known Audit Bug (Gap #4):** Opening `/reports` as a Teacher or Principal initially requests `fee_collection` by default and shows a `403` toast — click any permitted report in the left list (e.g. `Attendance Report` or `Financial Summary Report`) to load immediately.
15. **Available Reports & Outputs:** 13 live reports in interactive table, Print layout, Excel (`.xlsx`), and Official School-Branded PDF.

---

### 4.9 Settings

1. **Feature Name:** School Settings, White-Label Branding, User Accounts, RBAC, Announcements, MFA & Audit Trail.
2. **Purpose:** Central administrative control panel for school identity, policies, internal staff logins, role permissions, school-wide notices, 2FA security, and full activity logs.
3. **Why Needed:** Consolidates all school configuration and governance controls into one clean sidebar item instead of cluttering the navigation.
4. **Responsible Role:** School Admin (Full access to all 6 tabs).
5. **Other Roles with Access:** Principal (`settings.read`, `communication.write`, `audit.read` — views profile/rules, publishes announcements/circulars, views audit trail; **blocked** from User Accounts and saving school config). Teachers & Accountants do not see Settings in sidebar.
6. **Prerequisites:** School Admin login (`admin@<code>`).
7. **Where to Find:** Sidebar → **9. Settings** (`/settings`).
8. **Step-by-Step Instructions:**
   - **Tab 1 — School Profile & Branding:** Upload official **School Logo** and **Authorized Signature** (`PNG/JPG/WEBP`, max 2 MB); edit School Name, Registration/Affiliation No, Board, Address, Phone, Email, Website → **Save School Profile**.
   - **Tab 2 — Academic & Receipt Rules:** Configure Receipt Prefix (e.g. `SPS/26-27/`), Receipt Footer note, Report Card Header, Academic Start Month (`4` = April), Late Fee per Day (`₹`), Min Attendance Threshold (`75%`) → **Save Rules**.
   - **Tab 3 — User Accounts & Roles (`?tab=users`):**
     - Click **+ Add User** → enter Full Name, Role (`Principal`, `Teacher`, `Accountant`, `School Admin`), optional Email/Phone → system auto-generates unique internal Login ID (`PRI001`, `TCH001`, `ACC001`) + Temporary Password (and auto-creates linked `StaffProfile` for Teachers/Principals/Accountants!).
     - Row actions: **Edit**, **Reset Password** (issues fresh temporary password with forced change), **Deactivate/Activate**, or red **Trash** (**Permanently Delete Account**).
     - Sub-tab **Bulk Import (Excel/CSV) & Export:** Upload staff spreadsheet or export user directory.
     - Sub-tab **Roles & Permissions Matrix:** Toggle permitted capabilities for Principal, Teacher, or Accountant and click **Save Permissions** (hard safety locks cannot be overridden).
   - **Tab 4 — Announcements & Circulars (`?tab=communication`):** Publish school announcements (instant in-app notifications), issue numbered official circulars, view notification history, and configure SMS/Email/WhatsApp/UPI provider credentials (honest `not_configured` status until live keys are added).
   - **Tab 5 — MFA & Security:** Click **Set Up Authenticator App (TOTP)** → add secret to Google Authenticator/Authy → enter 6-digit code → **Verify & Enable MFA**.
   - **Tab 6 — Audit Trail:** Inspect timestamped immutable logs of logins, user creation/deletion, fee transactions, refunds, expenses, attendance corrections, and timetable approvals.
9. **Required Input Fields:** Profile: School Name; User Creation: Full Name & Role; Announcement: Title & Content.
10. **What Happens After Saving:** Persists to `schools`, `school_settings`, `users`, `user_school_memberships`, `staff_profiles`, `role_permission_configs`, `announcements`, `circulars`, and `audit_logs`.
11. **Where Saved Info Appears:** Uploaded Logo & Signature appear immediately in the sidebar header and on every newly printed Fee Receipt, Report Card, ID Card, Payslip, and Official Report PDF.
12. **Other Modules Using This Data:** Every module reads school branding, settings rules, user credentials, and role permissions.
13. **Approval Process:** School Admin governance; permanent user deletions require explicit confirmation dialog.
14. **Possible Errors & Resolutions:** `400 Invalid image magic bytes` → upload a real PNG/JPG/WEBP file under 2 MB; `403 Cannot delete own account` → another admin must remove your account.
15. **Available Reports & Outputs:** School Users Excel/CSV Export, Audit Trail Table, Notification History Log.

![Settings & User Management](./screenshots/10_settings_users_rbac.png)
*Figure 9: Unified Settings screen displaying the 6 configuration tabs and embedded User Management & Access Control with auto Login IDs (`TCH001–TCH005`) and Permanent Delete actions (`/settings?tab=users`).*

---

## 5. Complete Chronological School Workflows

### A. Initial School Setup
1. **Platform Super Admin** opens `/platform` → runs the **3-Step School Onboarding Wizard** → enters school info, pricing plan, and School Admin name → receives `admin@<code>` + temporary password.
2. **School Admin** logs in at `/login` → forced to set a permanent password → opens **Settings → School Profile & Branding** → uploads official School Logo & Principal/Accountant Signature and updates Receipt Prefix & Rules.
3. **School Admin** opens **Academics** → creates **Classes** (e.g., Class 1–10), **Sections** (A, B), and **Subjects** (Mathematics, Science, English, etc.).
4. **School Admin** opens **Staff & HR** (or **Settings → User Accounts**) → registers Principal (`PRI001`), Teachers (`TCH001`…), and Accountant (`ACC001`) → shares auto-generated Login IDs and temporary passwords securely.

### B. Student Admission Workflow
1. **School Admin** (or Principal) ensures Academic Year, Class, Section, and (optionally) Class Fee Structure exist.
2. Opens **Students & Admissions → + Admit Student** → fills student & guardian details, selects Class, Section, Roll No, Admission Date → submits.
3. **System automatically:** creates `students` record, creates `student_enrollments` record for the active academic year, and if an active `FeeStructure` exists for that class, automatically initializes `student_fee_accounts` with `balance_amount = total_fee`.
4. Student immediately appears in the **Class Attendance Roster** (for allocated teachers), **Fee Ledger** (for Accountant), and **Exam Marks Roster**.

### C. Staff & Teacher Registration Workflow
1. **School Admin** opens **Staff & HR → Register Teacher** (or **Settings → User Accounts → Add User** with role `Teacher`).
2. System creates BOTH `staff_profiles` (`is_teaching=True`) AND `users` + `user_school_memberships` with an auto-generated Login ID (`TCH001`, `TCH002`, …) and temporary password (`must_change_password=True`).
3. Teacher receives `ROLE_TEACHER` permissions automatically (scoped strictly to future allocations).
4. On first login, Teacher enters Login ID + School Code + Temporary Password and sets their permanent password.

### D. Teacher Allocation Workflow (Verified Step-by-Step Support)
| Step | Action | Supported in Current App? |
|---|---|---|
| 1. Admin creates Classes & Sections | `Academics → + Class / + Section` | **YES — Fully Working** |
| 2. Admin creates Subjects | `Academics → + Subject` | **YES — Fully Working** |
| 3. Principal selects Academic Year | Top-bar `AY 2026-27` dropdown | **YES — Fully Working** |
| 4. Principal selects Class & Section | `Academics → Teacher Allocation` form | **YES — Fully Working** |
| 5. Principal selects Subject | Subject dropdown in Allocation form | **YES — Fully Working** |
| 6. Principal assigns Teacher to Subject | Click **Allocate Teacher** (`409` duplicate protection) | **YES — Fully Working** |
| 7. Principal assigns Class Teacher | **Assign Class Teacher** card on same tab | **YES — Fully Working** |
| 8. Teacher logs in | `/login` with `TCH001` + School Code | **YES — Fully Working** |
| 9. Teacher views assigned classes & subjects | `Teacher Dashboard` & `Academics → My Allocations` (read-only) | **YES — Fully Working** |
| 10. Principal monitors assignments | Filterable Allocations Table + **Teacher Workload Summary** | **YES — Fully Working** |

### E. Timetable Workflow
1. **Principal / School Admin** opens **Academics → Timetable & Rooms**.
2. Configures **Periods & Timings** (any 24h start/end times + Short/Lunch Breaks) and **Room Numbers** (room code, building, floor, capacity).
3. On **Weekly Timetable Grid** (Mon–Sat, optional Sunday toggle), selects Class & Section and assigns Subject + Teacher + Room per slot.
4. Backend automatically checks **Teacher conflict** (`409`), **Classroom conflict** (`409`), and **Class-Section slot duplicate** (`409`).
5. **Principal** clicks **Approve Timetable** → transitions status from `Draft` to `Approved` with audit log.
6. Assigned **Teachers** immediately see those slots on **Teacher Dashboard → Today's Timetable** and **Academics → Timetable & Rooms**.

### F. Teacher Daily Workflow
1. **Login** with `TCHxxx` + School Code → opens **Teacher Dashboard**.
2. **Check Today's Timetable** (period start/end times, class, section, subject) & **School Announcements**.
3. **Mark Daily Attendance** (`Attendance → Student Daily Attendance` — only assigned classes appear in dropdown; `Mark All Present` + toggle absentees → `Save`).
4. **Update Lesson Plans & Syllabus Progress** (`Academics → Syllabus & Lesson Plans` — create daily lesson plan, mark status `Completed`, bump chapter `%` to `50%` or `100%`).
5. **Post Homework** (`Academics → Homework → + Assign Homework` for assigned class & subject).
6. **Enter Examination Marks** during exam periods (`Examinations → Subject-wise Marks Entry` — only assigned schedules appear).
7. **Review Assigned Students** (`Students & Admissions` — view student roster and 360° profile attendance/exam history; fees hidden).
8. **Leave Requests:** View status on Teacher Dashboard / Attendance page *(Note: submitting a new leave request via UI awaits the Leave Application form — see Gap #2)*.

### G. Student Attendance Workflow
1. **Teacher** marks daily attendance for an assigned Class & Section (`POST /attendance/students/mark`).
2. System saves rows in `student_attendance` tagged with `marked_by_id`.
3. If an already-marked attendance record is modified later, the backend automatically inserts an immutable `attendance_correction_logs` record capturing `old_status`, `new_status`, `reason`, and `corrected_by_id`.
4. **Principal** monitors school-wide daily attendance %, absent count, 30-day doughnut analytics, low-attendance students (`< 75%`), and the **Attendance Corrections Audit** tab.

### H. Accountant & Fees Workflow
1. **Fee Categories & Structures:** Accountant reviews categories (`Tuition`, `Admission`, `Exam`, `Other`) and creates class-wise **Fee Structures** (`Fees & Accounts → + New Fee Structure`), automatically initializing student fee accounts.
2. **Collect Payment (Full or Partial):** On **Fee Ledger**, click **Collect**, enter full or partial `₹` amount, payment mode (`UPI/Cash/Bank/Online/Cheque`), and UTR reference → backend recalculates `balance_amount`, updates status (`partial` or `paid`), assigns sequential `receipt_number`, and opens the branded printable **PDF Receipt**.
3. **Discounts / Concessions:** Click **Concession** (`%`) on a student's fee account → deducts concession from net payable and recalculates balance.
4. **Refunds / Reversals:** On **Receipts**, click **Refund** → records an immutable `fee_refunds` entry and adjusts the account balance without deleting the original receipt.
5. **Defaulters & Financial Reports:** Export overdue students from **Defaulters** (`Excel`) and generate **Daily/Monthly Collection**, **Outstanding**, and **Financial Summary** reports from **Reports & Analytics**.
6. **Expense Management:** On **Fees & Accounts → Expenses**, log operational expenses (`Utilities`, `Maintenance`, `Salaries`, etc.) → Accountant Dashboard updates **Total Expenses** and **Net Cashflow (`Collected - Expenses`)** live.
7. **Permissions:** Accountant & School Admin perform transactions; Principal views read-only summary; Teacher sees zero fee data.

### I. Examination Workflow
1. **Principal / School Admin** creates Examination (`Examinations → + Create Exam`) selecting Exam Type and Board Grading Scale.
2. Exam Schedules link Class + Subject + Date + Max/Pass Marks *(seeded/API; see Gap #5 for adding schedule UI modal)*.
3. **Teachers** open **Examinations → Subject-wise Marks Entry**, choose their assigned schedule, enter marks (or mark `Absent`), and click **Save Marks** (stored as `draft`).
4. **Principal / School Admin** click **Verify & Process Results** → marks are verified, totals/percentages/grades/ranks/pass-fail are computed strictly from the school's configured Grading Scale, and results are published.
5. Download individual **School-Branded PDF Report Cards** or the **Class Excel Result Sheet**.

### J. Principal's Daily, Weekly & Monthly Checklist
- **Daily:** Review Principal Dashboard (Student Attendance %, Absent Students, Teacher Attendance), approve/reject Pending Leave Requests, review Announcements.
- **Weekly:** Inspect Syllabus Completion by Subject chart, review Teacher Allocation & Timetable Approvals (`Approved / Total Sections`), check Attendance Corrections Audit log, follow up on Low-Attendance Students.
- **Monthly:** Review Read-Only Financial Overview (Collection % vs Outstanding), review Exam Performance across classes/subjects, verify & publish Examination Results, export Academic/Attendance Reports.

### K. School Admin's Daily, Weekly & Monthly Checklist
- **Daily:** Admit new students, provision or reset staff accounts (`Settings → User Accounts`), monitor Recent System Activity audit log.
- **Weekly:** Review User Account Status by Role (check pending first-login password resets), manage Staff & HR directory, verify Backup/Audit Trail.
- **Monthly:** Coordinate Monthly Payroll run (`Staff & HR → Run Payroll`), review School-wide Reports, update Academic Calendar/Circulars, verify School Profile/Receipt settings and MFA compliance.

---

## 6. End-to-End Workflow Diagrams

### Diagram 1: Initial School Setup
```mermaid
flowchart LR
    SA["Platform Super Admin"] -->|Onboard School + Pricing| DB1["School + Active AY + admin@code"]
    DB1 -->|First Login + Reset Pwd| ADM["School Admin"]
    ADM -->|Upload Logo & Signature| CFG["School Profile & Receipt Rules"]
    ADM -->|Create Structure| ACA["Classes, Sections & Subjects"]
    ADM -->|Register Staff| USR["Principal (PRI001), Teachers (TCH001), Accountant (ACC001)"]
```

### Diagram 2: Student Admission
```mermaid
flowchart LR
    ADM["School Admin / Principal"] -->|Admit Student Form| STU["students + student_enrollments"]
    STU -->|Active Fee Structure Exists?| CHK{Check Fee Structure}
    CHK -->|Yes| FEE["Auto-Create student_fee_accounts"]
    CHK -->|No| MAN["Assign Later via Fees Module"]
    STU --> ATT["Appears in Class Attendance Roster"]
    STU --> EXM["Appears in Exam Marks Roster"]
```

### Diagram 3: Teacher Registration
```mermaid
flowchart LR
    ADM["School Admin"] -->|Staff & HR: Register Teacher| SP["Create staff_profiles (is_teaching=true)"]
    SP -->|Auto-Login Checked| ACC["Create users + membership (TCHxxx + Temp Pwd)"]
    ACC -->|Share Credentials| TCH["Teacher First Login"]
    TCH -->|Mandatory Password Gate| ACT["Active Teacher Account (Scoped RBAC)"]
```

### Diagram 4: Teacher & Subject Allocation
```mermaid
flowchart LR
    ADM["School Admin"] -->|Creates| CS["Classes, Sections, Subjects & Teachers"]
    CS --> PRI["Principal"]
    PRI -->|Academics: Teacher Allocation| VAL{Duplicate Class+Sec+Sub?}
    VAL -->|Yes| ERR["409 Conflict Blocked"]
    VAL -->|No| SAV["Save class_subject_allocations + class_teachers"]
    SAV -->|Updates teacher_scope.py| TCH["Teacher Sees Assigned Classes, Students & Subjects Only"]
```

### Diagram 5: Timetable Creation & Approval
```mermaid
flowchart LR
    PRI["Principal / Admin"] -->|Configure| PR["Periods (24h) & Room Numbers"]
    PR -->|Assign Slot| CHK{Teacher or Room Clash?}
    CHK -->|Yes| ERR["409 Conflict Blocked"]
    CHK -->|No| ENT["Save timetable_entries (Draft)"]
    ENT -->|Principal Reviews| APP["Approve Timetable (timetable_approvals = approved)"]
    APP --> TCH["Live on Teacher Dashboard (Today's Timetable)"]
```

### Diagram 6: Daily Attendance
```mermaid
flowchart LR
    TCH["Teacher (Assigned Class)"] -->|Select Class, Section, Date| CHK{teacher_scope Allowed?}
    CHK -->|No| DEN["403 Forbidden"]
    CHK -->|Yes| MRK["Mark Present/Absent/Late/Half-Day/Leave"]
    MRK -->|Status Changed?| COR["Write attendance_correction_logs"]
    MRK --> SAV["Save student_attendance + audit_logs"]
    SAV --> PRI["Principal Dashboard KPIs & 30-Day Analytics"]
```

### Diagram 7: Fee Collection & School Expenses
```mermaid
flowchart LR
    ACC["Accountant / Admin"] -->|Fee Ledger: Collect| PAY["Atomic Transaction: fee_payments + Unique Receipt No"]
    PAY --> BAL["Recalculate student_fee_accounts Balance & Status"]
    PAY --> PDF["Generate White-Label Branded PDF Receipt"]
    ACC -->|Expenses Tab: Record| EXP["Save school_expenses + audit_logs"]
    BAL & EXP --> DASH["Live Accountant Cashflow & Principal Read-Only Summary"]
```

### Diagram 8: Examination & Result Processing
```mermaid
flowchart LR
    PRI["Principal / Admin"] -->|Create Exam + Grading Scale| EXM["examinations + exam_schedules"]
    EXM --> TCH["Teacher (Assigned Subject)"]
    TCH -->|Save Marks| MRK["exam_marks (status=draft)"]
    MRK --> VER["Principal: Verify & Process Results"]
    VER -->|Apply School Grading Rules| RES["exam_results (%, Grade, Rank, Pass/Fail)"]
    RES --> OUT["Branded PDF Report Cards + Excel Result Sheet"]
```

### Diagram 9: Principal Oversight & Monitoring
```mermaid
flowchart TD
    PRI["Principal Dashboard"] --> ATT["Daily Student & Teacher Attendance + Corrections Audit"]
    PRI --> LV["Pending Leave Requests -> Inline Approve / Reject"]
    PRI --> ACA["Teacher Allocation + Timetable Approval + Syllabus % Chart"]
    PRI --> EXM["Exam Schedules + Verify/Publish + Performance Chart"]
    PRI --> FIN["Read-Only Financial Summary (Collected vs Outstanding)"]
```

---

## 7. Dashboard Metrics & Chart Explanations

All metrics and charts below calculate **100% from live database records** (`backend/app/api/v1/dashboard.py` & `fees.py`). They refresh every time the dashboard loads, the Academic Year changes, or after relevant transactions.

### KPI Cards by Role
| Role | Card Name | Source Table(s) | Formula / Calculation | Actionable Decision |
|---|---|---|---|---|
| **School Admin** | Total Active Students | `students` | Count where `status='active'` and not soft-deleted | Track enrollment targets & capacity |
| **School Admin** | Total Staff & Faculty | `staff_profiles` | Total active staff split by `is_teaching` | Verify staffing ratios |
| **School Admin** | Classes & Sections | `classes`, `sections` | Active classes / active sections count | Ensure all grades have sections |
| **School Admin** | Internal User Accounts | `user_school_memberships`, `users` | Active internal accounts; flags inactive & pending password resets | Follow up with staff who haven't completed first login |
| **Principal** | Student Attendance | `student_attendance` | `(present + late + half_day) / marked_today * 100` (falls back to latest marked date if today is unmarked) | Investigate sudden attendance drops |
| **Principal** | Teacher Attendance | `staff_attendance` | Present teaching staff / total teachers | Arrange substitute teachers |
| **Principal** | Syllabus Progress | `syllabi` | Average `completion_percent` across all syllabus topics | Coach lagging subjects before exams |
| **Principal** | Pending Leaves | `leave_requests` | Count where `status='pending'` | Approve/reject leaves promptly |
| **Principal / Accountant** | Expected / Collected / Outstanding Fees | `student_fee_accounts` | Expected = `total_fee - concession + late_fee`; Collected = `paid - refunded`; Outstanding = `balance_amount` | Track collection health & overdue follow-up |
| **Accountant** | Today's Collection | `fee_payments` | Sum of non-refunded `amount` where `payment_date == today` | Daily cash/UPI reconciliation |
| **Accountant** | Total Expenses & Net Cashflow | `school_expenses`, `student_fee_accounts` | Sum of non-cancelled expenses; Net Cashflow = `Collected - Total Expenses` | Monitor school operating surplus/deficit |
| **Teacher** | Today's Periods / Assigned Subjects / Assigned Students | `timetable_entries`, `class_subject_allocations`, `student_enrollments` | Filtered strictly by teacher's `staff_id` & `teacher_scope` | Plan daily classes & attendance |

### Chart Explanations
1. **Monthly Admission Trends (Line Chart — School Admin):** X-axis = Months (`Apr`–`Mar`); Y-axis = Student admission count from `students.admission_date`. Identifies peak admission months.
2. **Student Strength by Class (Vertical Bar Chart — School Admin):** X-axis = Class Name; Y-axis = Enrolled student count for active Academic Year. Highlights crowded vs under-enrolled grades.
3. **Attendance Analytics — 30 Days (Doughnut Chart — Principal):** Segments = `Present`, `Absent`, `Late`, `On Leave` over the trailing 30 days. Hover tooltips show exact record counts.
4. **Syllabus Completion by Subject (Bar Chart — Principal):** X-axis = Subject Name; Y-axis = `0–100%` average topic completion from `syllabi`. Pinpoints syllabus bottlenecks.
5. **Academic Performance by Class & Subject (Grouped Bar Chart — Principal):** X-axis = Class Name; Grouped bars = Top 5 subjects' average marks (`0–100`) from `exam_marks`. Compares subject mastery across grades.
6. **Fee Collection vs Outstanding (Doughnut Chart — Accountant & Principal Read-Only):** Segments = `Collected (₹)` vs `Outstanding (₹)` with overall collection `%` centered.
7. **Monthly Fee Collection (Grouped Bar Chart — Accountant & Principal Read-Only):** X-axis = Months (`Apr–Mar` or `Jan–Dec`); Green bar = Actual Collected (`₹`), Grey bar = Monthly Average Target (`Expected / 12`).
8. **Payment Mode Distribution (Pie Chart — Accountant):** Segments = `Cash`, `UPI`, `Bank Transfer`, `Online Gateway`, `Cheque` from `fee_payments.payment_mode`. Helps reconcile bank deposits vs cash box.
9. **Expenses by Category (Bar Chart — Accountant):** X-axis = Expense category (`Utilities`, `Maintenance`, `Salaries`, etc.); Y-axis = Spend in `₹` from `school_expenses`.

> **Demo vs. Real Data Clarification:** When `DEMO_MODE=true`, Sunrise Public School (`SPS`) and Oxford International School (`OIS`) contain realistic pre-seeded transactions in the database so you can test every chart immediately. Any newly onboarded school (such as `ADR` or `GVS`) starts with `0` real records and displays clean empty states until you enter data.

---

## 8. Role-Wise Quick Start Guides

### Quick Start: School Admin (`admin@sps`)
1. Log in at `/login` with `admin@<code>` + Password + School Code (change temporary password if prompted).
2. Open **Settings → School Profile & Branding** → upload School Logo & Signature and save address/affiliation details.
3. Open **Settings → Academic & Receipt Rules** → verify Receipt Prefix, Late Fee/day, and Min Attendance `%`.
4. Open **Academics** → verify Classes, Sections, and Subjects.
5. Open **Staff & HR** → register Teachers & Staff (note generated `TCHxxx` Login IDs).
6. Open **Settings → User Accounts & Roles** → create Principal (`PRI001`) and Accountant (`ACC001`) accounts and review role permissions.
7. Open **Students & Admissions** → admit students individually or via **Bulk CSV Import**.
8. Open **Settings → MFA & Security** → enable TOTP 2FA on your admin account.

### Quick Start: Principal (`PRI001`)
1. Log in with `PRI001` + Password + School Code `SPS`.
2. Open **Academics → Teacher Allocation** → assign every Class + Section + Subject to a Teacher and designate Class Teachers.
3. Open **Academics → Timetable & Rooms** → set school **Periods & Timings** and **Room Numbers** → fill class slots → click **Approve Timetable**.
4. Open **Academics → Academic Calendar** → add school holidays and key events.
5. Check **Principal Dashboard** every morning to monitor attendance, syllabus completion, and approve/reject pending leave requests.
6. During exams, open **Examinations** to create exams, monitor marks entry, click **Verify & Process Results**, and print Report Cards.

### Quick Start: Teacher (`TCH001`)
1. Log in with `TCH001` + Password + School Code `SPS`.
2. Check **Teacher Dashboard** for **Today's Timetable**, assigned classes/subjects, and school announcements.
3. Open **Attendance → Student Daily Attendance** → pick your assigned class/section → click **Mark All Present**, mark absentees, and click **Save Attendance**.
4. Open **Academics → Syllabus & Lesson Plans** → add lesson plans and update topic completion (`50%` / `100%`).
5. Open **Academics → Homework** → post assignments for your assigned classes.
6. During examinations, open **Examinations → Subject-wise Marks Entry** → enter subject marks and click **Save Marks**.

### Quick Start: Accountant (`ACC001`)
1. Log in with `ACC001` + Password + School Code `SPS`.
2. Open **Fees & Accounts → Structures** → create active Class Fee Structures for the current Academic Year.
3. Open **Fees & Accounts → Fee Ledger** → collect full or partial payments via Cash/UPI/Bank/Cheque and print branded PDF receipts immediately.
4. Apply approved **Concessions** on the Fee Ledger and process any **Refunds** from the Receipts tab (always with an audit reason).
5. Open **Fees & Accounts → Expenses** → log daily/monthly school expenses to maintain live **Net Cashflow**.
6. At month-end, open **Staff & HR → Run Payroll** to generate staff payslips and export Financial Reports from **Reports & Analytics**.

---

## 9. Troubleshooting & Common Error Resolutions

| Symptom / Error Message | Root Cause | Resolution |
|---|---|---|
| `401 Invalid Login ID / Email or password` | Wrong password, typo in Login ID, or permanently deleted account | Verify Login ID & School Code; ask School Admin to **Reset Password** in `Settings → User Accounts`. |
| `400 Multiple schools have this Login ID` | Short ID like `TCH001` exists in more than one school | Enter your **School Code** (e.g. `SPS` or `OIS`) in the third login field. |
| `403 This School Administration ERP is exclusively for internal staff` | Attempted sign-in with a legacy Parent (`PAR001`) or Student (`STU001`) account | Parent and Student portals are disabled by design. Use an internal staff account. |
| `403 Access denied: you are not assigned to this class/section` | Teacher attempted to view/mark attendance, students, or marks for an unassigned class | Principal/Admin must assign the teacher under **Academics → Teacher Allocation**. |
| `409 Duplicate allocation` | Subject already assigned for that Class + Section + Academic Year | Locate the existing row in **Teacher Allocation**, remove it, and assign the new teacher. |
| `409 Timetable Conflict: teacher/classroom already occupied` | Same teacher or room booked in two classes during the same day & period | Pick a different period, teacher, or room number. |
| `403` toast on opening **Reports & Analytics** as Teacher/Principal | Known UI default bug (`selectedReport` starts at `fee_collection`) | Click any permitted report in the left sidebar of Reports Hub (see Gap #4). |
| SMS / Email / WhatsApp shows `not_configured` | No live third-party provider credentials saved yet | Configure real provider API keys under **Settings → Announcements & Circulars → Integrations**. |

---

## 10. System Gaps & Recommended Improvements

> **Audit Policy:** No changes were made to the live application during this documentation pass. All gaps below were discovered directly by inspecting the actual source code and testing every role.

| # | Gap / Issue Found in Current Code | Why It Matters | Affected Role(s) | Recommended Implementation | Priority |
|---|---|---|---|---|---|
| **1** | **School Admin & Principal are Two Separate Roles (`school_admin` vs `principal`)** | User confirmed *"school admin and principal both are one"*. Maintaining two separate logins splits user setup and academic oversight unnecessarily and causes redundant dashboards. | School Admin, Principal | Merge into a single unified **Principal / School Admin** role with one consolidated Executive Dashboard combining admissions/users/audit + attendance/syllabus/leave approvals/financial summary, leaving 3 clean school roles: **Principal (Admin)**, **Teacher**, **Accountant**. | **Critical** |
| **2** | **Missing "+ Apply for Leave" UI Form on Attendance Page** | Backend `POST /api/v1/attendance/leaves` works and auto-links teacher `staff_id`, but `/attendance → Leave Requests` has no UI button/modal for Teachers to submit leave requests. | Teacher | Add a **+ Submit Leave Request** modal on `AttendancePage.jsx` (and quick button on `TeacherDashboard`) visible when `hasPermission('attendance.leaves.apply')`. | **High** |
| **3** | **Staff Attendance Backend Endpoint Shares `attendance.mark` with Student Attendance** | Teachers hold `attendance.mark` for marking student attendance, so `POST /api/v1/attendance/staff/mark` is technically callable by Teachers and the Staff Attendance tab appears in Teacher UI. | Teacher, Principal, Admin | Create a separate `attendance.staff.mark` permission granted only to Principal/Admin, enforce it on `/attendance/staff/*`, and hide the Staff Attendance tab from Teachers. | **High** |
| **4** | **`ReportsPage.jsx` Defaults to `fee_collection` Before Loading Role Catalog** | Causes an immediate `403` error toast whenever a Teacher or Principal opens **Reports & Analytics** before clicking a permitted report. | Teacher, Principal | Wait for `/reports/catalog` response and initialize `selectedReport` to `cat[0]?.id` instead of hardcoding `'fee_collection'`. | **High** |
| **5** | **Exams UI Missing "+ Add Subject Schedule" & "+ Add Grading Scale" Modals** | Backend `POST /exams/{id}/schedules` and `POST /exams/grading-scales` work, but Admins/Principals cannot schedule individual subject exam dates or create custom board grading scales from the browser UI. | Principal, School Admin | Add **+ Add Subject Schedule** modal in `ExamsPage → Exam Schedule` and **+ New Grading Scale** modal in `Grading Rules`. | **High** |
| **6** | **Student Admission Modal Still Shows Parent/Student Portal Account Checkboxes** | Parent & Student portals are disabled (`403`), yet `StudentsPage.jsx` (lines 452–477) still displays checkboxes to generate `STUxxx` and `PARxxx` portal logins. | School Admin, Principal | Remove the Portal Login ID generation panel from `StudentsPage.jsx` and set `create_student_account=False` / `create_parent_account=False` by default on backend. | **Medium** |
| **7** | **Missing UI Modals for Academic Year Creation, Fee Categories & Late Fee Penalties** | Backend APIs (`POST /academics/years`, `POST /fees/categories`, `POST /fees/penalties`) are implemented, but lack UI creation modals for next-year rollover and custom fee heads. | School Admin, Accountant | Add **+ New Academic Year** in `Academics`, and **+ Fee Category** / **Apply Late Penalty** buttons in `Fees & Accounts`. | **Medium** |
| **8** | **Staff & HR Missing Salary Structure & Department Management UI** | `StaffHRPage.jsx` runs monthly payroll, but configuring each employee's Basic/HRA/DA/PF/TDS salary breakdown requires backend API calls. | School Admin, Accountant | Add an inline **Configure Salary** modal on each Staff Directory row connected to `POST /hr/salary-structures`. | **Medium** |
| **9** | **Reports Export Endpoints Check `reports.read` Instead of `reports.export`** | Teachers lack `reports.export` in `permissions.py`, yet can still download PDF/Excel from `ReportsPage.jsx`. | Teacher | Enforce `reports.export` on `format=pdf|excel` in `reports.py` and hide export buttons when `hasPermission('reports.export')` is false. | **Medium** |
| **10** | **Leftover Legacy UI Labels & Seeded Non-Core Accounts** | `UserManagementPage` cards still show `Parents: 0` / `Students: 0`; `CommunicationPage` audience dropdown still includes `Parents`/`Students`; `growthnest_dev.db` retains pre-seeded `LIB001`/`TRN001`/`HRM001` rows; dormant `library`/`transport`/`inventory` API routes remain mounted in `operations.py`. | School Admin | Remove legacy counters/audience options, prune unused demo roles, and unmount deprecated `library`/`transport`/`inventory` routes. | **Low** |
| **11** | **Homework & Lesson Plan Delete UI Buttons** | Backend `DELETE /academics/homework/{id}` and `DELETE /academics/lesson-plans/{id}` exist, but UI tables currently omit a Delete icon. | Teacher, Principal | Add delete action icons with confirmation on Homework & Lesson Plans tables. | **Low** |
| **12** | **External SMS / Email / WhatsApp / Online Payment Gateways** | Currently report honest `not_configured` status because no live provider API credentials exist. | School Admin, Accountant | Connect real MSG91/Twilio, SMTP/AWS SES, Meta WhatsApp Cloud API, and Razorpay/Cashfree credentials when going live in production. | **External Config** |

---

## 11. Glossary of Terms

- **Academic Year (AY):** School session period (standard Indian cycle: **April 1 – March 31**, e.g., `2026-27`).
- **Audit Log (`audit_logs`):** Immutable security & compliance trail recording who did what, when, and from which IP address.
- **Class Teacher:** Designated homeroom teacher assigned to a specific Class + Section (`class_teachers`).
- **Idempotency Key:** Unique request identifier preventing accidental duplicate fee payments or duplicate receipts on double-click or network retries.
- **Internal Login ID:** Auto-generated school-scoped username (`admin@sps`, `PRI001`, `TCH001`, `ACC001`) eliminating the need for staff Gmail accounts.
- **Multi-Tenancy & `school_id`:** Architecture enabling one software deployment to host multiple independent schools with strict tenant-level isolation.
- **Net Cashflow:** Real-time financial health indicator calculated as `Total Fees Collected − Total Operational Expenses`.
- **RBAC (Role-Based Access Control):** Security system enforcing module & action permissions on the backend API based on the user's verified role.
- **Row-Level Security (RLS):** PostgreSQL database-engine policy guaranteeing queries can never read or mutate another school's rows.
- **Teacher Allocation (`class_subject_allocations`):** Explicit mapping of `(Academic Year, Class, Section, Subject) → Teacher` that controls both workload and strict backend Teacher data scoping.
- **TOTP MFA:** Time-based One-Time Password two-factor authentication using standard authenticator apps (Google Authenticator / Authy).
- **White-Label Branding:** Customizing the ERP with each client school's own logo, signature, name, affiliation, and letterhead across every generated PDF document.
