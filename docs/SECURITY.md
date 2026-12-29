# Security Architecture — School ERP by GrowthNest

1. **Multi-Tenant Isolation (Defense in Depth):**
   - `school_id` submitted by clients is never trusted; it is resolved exclusively from the authenticated user's verified `UserSchoolMembership` in PostgreSQL.
   - SQLAlchemy ORM session listener (`_enforce_tenant_isolation`) automatically appends `school_id == current_school_id` to every tenant query.
   - PostgreSQL Row-Level Security policies (`app/core/rls.py`, Alembic revision `0002_pg_rls`) enforce `current_setting('app.current_school_id')` directly inside the database engine.
2. **Authentication & Session Hygiene:**
   - Passwords hashed with OWASP-recommended `scrypt` (`N=16384, r=8, p=1`) + unique 16-byte random salt.
   - Short-lived JWT access tokens + hashed, single-use rotating refresh tokens stored in `refresh_tokens`.
   - TOTP Two-Factor Authentication (`pyotp`) for privileged accounts.
   - Sliding-window login and API rate limiting (`429 Too Many Requests`).
3. **RBAC & Restricted Data:**
   - 10 canonical roles enforced on every FastAPI endpoint via `require_permission(...)`.
   - Student medical & special support records require explicit `students.medical.read/write` permissions and record every read/write in `audit_logs`.
   - Parent portal validates every `student_id` against `student_parents` before returning data, receipts, or report cards.
4. **Financial Integrity:**
   - Completed fee transactions are immutable and cannot be silently deleted.
   - Duplicate payment & receipt prevention via `UNIQUE(school_id, receipt_number)`, `UNIQUE(school_id, idempotency_key)`, and row-level locking (`SELECT ... FOR UPDATE`).
5. **Upload & Storage Safety:**
   - Strict MIME whitelist, magic-byte signature verification, file-size limits, randomized tenant-prefixed S3/storage keys (`schools/{school_id}/...`), and authenticated download enforcement.
