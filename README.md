# School ERP by GrowthNest — Multi-Tenant Indian School ERP SaaS

A commercial, multi-school ERP SaaS platform designed for Indian educational institutions (CBSE, ICSE, State Boards, and IB/Other). Built with **React + Vite + Tailwind CSS + Recharts** on the frontend and **Python + FastAPI + SQLAlchemy + Alembic + PostgreSQL (with Row-Level Security)** on the backend.

## Key Capabilities

- **Multi-School SaaS Architecture:** One central platform supporting unlimited independent schools with strict tenant isolation (server-derived `school_id` from verified JWT membership + SQLAlchemy ORM tenant enforcement + PostgreSQL Row-Level Security migration `0002_pg_rls`).
- **Platform Super Admin Console:** Onboard new schools, manage subscription plans, activate/suspend tenants, track storage usage, publish system-wide announcements, monitor platform health, and inspect audit logs.
- **Per-School White-Label Branding & Printable Fee Receipts:** Every onboarded school uploads its own **Logo**, **Authorized Signatory**, **Affiliation No.**, **UDISE Code**, **Address**, and **Receipt Prefix/Footer** in *School Settings*. Every Fee Receipt (browser Print & official PDF), Report Card, ID Card, Transfer Certificate, and Payslip dynamically renders that school's logo and details alongside the student's details and Indian Rupee (`₹`) breakdown.
- **16 Unified ERP Modules:** Main Dashboard (8 live KPI cards + 7 Recharts analytics), Admissions & Students (with bulk CSV import & history-preserving promotions), Academic Management (configurable boards), Attendance & Audited Corrections, Fees & Finance (idempotent collection, partial payments, concessions, immutable refunds, defaulters), Examinations & Rule-Driven Results, Teacher Management, Multi-Child Parent Portal, Student Portal, Timetable (teacher/room conflict prevention), Communication (honest SMS/Email/WhatsApp/UPI integration settings), Library, Transport, Staff/HR Payroll, Inventory & Assets, and Centralized Reports Hub (13 PDF/Excel/Print reports).
- **Enterprise Security:** Scrypt password hashing, rotating refresh tokens, TOTP Two-Factor Authentication (MFA), login & API rate limiting, 10-role backend RBAC enforcement, restricted medical records with audit logging, and private S3-compatible file storage with magic-byte validation.

---

## Quick Start (Local Development)

### 1. Backend (FastAPI)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
copy .env.example .env
.\.venv\Scripts\alembic upgrade head
$env:PYTHONPATH = "."
.\.venv\Scripts\python -m app.seed.demo_seed
.\.venv\Scripts\uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (React + Vite)

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

### 3. Production Deployment (PostgreSQL 16 + RLS + MinIO S3 + Docker)

```bash
cd infrastructure
docker compose up --build -d
```

When pointed at PostgreSQL (`postgresql+psycopg://...`), `alembic upgrade head` automatically enables and forces PostgreSQL Row-Level Security (`ENABLE ROW LEVEL SECURITY` / `FORCE ROW LEVEL SECURITY`) across every tenant-scoped table.

---

## Demo Accounts (Password: `Admin@123`)

| Role | Email | Scope |
|---|---|---|
| Platform Super Admin | `superadmin@growthnest.in` | SaaS Platform Control Plane |
| School Admin (School 1) | `admin@sunrise.edu.in` | Sunrise Public School (CBSE, Bengaluru) |
| Accountant (School 1) | `accountant@sunrise.edu.in` | Fees, Receipts & Financial Analytics |
| Teacher (School 1) | `teacher@sunrise.edu.in` | Assigned Classes, Attendance & Marks |
| Parent — 2 Children (School 1) | `parent@sunrise.edu.in` | Parent Portal (Aarav & Anika Deshmukh) |
| Student (School 1) | `student@sunrise.edu.in` | Student Portal (Aarav Deshmukh) |
| School Admin (School 2) | `admin@oxford.edu.in` | Oxford International School (ICSE, Pune) |

---

## Running Automated Tests

```powershell
cd backend
$env:PYTHONPATH = "."
.\.venv\Scripts\pytest -v
```
