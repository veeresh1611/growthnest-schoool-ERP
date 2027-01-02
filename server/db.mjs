import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export const VALID_MODULES = [
  "students",
  "staff",
  "academics",
  "attendance",
  "fees",
  "exams",
  "notices",
];

export function createDb(dbPath = process.env.DB_PATH || path.resolve("data/school-erp.db")) {
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");

  db.exec(`
    CREATE TABLE IF NOT EXISTS plans (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      price REAL NOT NULL CHECK (price >= 0),
      billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly', 'yearly')),
      student_limit INTEGER NOT NULL CHECK (student_limit > 0),
      enabled_modules TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS schools (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      email TEXT,
      phone TEXT,
      address TEXT,
      logo_url TEXT,
      academic_year TEXT NOT NULL DEFAULT '2026-2027',
      currency TEXT NOT NULL DEFAULT 'USD',
      timezone TEXT NOT NULL DEFAULT 'UTC',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS subscriptions (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL UNIQUE REFERENCES schools(id) ON DELETE CASCADE,
      plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE RESTRICT,
      status TEXT NOT NULL CHECK (status IN ('trial', 'active', 'suspended')),
      start_date TEXT NOT NULL,
      trial_ends_at TEXT,
      current_period_end TEXT NOT NULL,
      suspended_reason TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS platform_payments (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      subscription_id TEXT NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
      invoice_number TEXT NOT NULL UNIQUE,
      amount REAL NOT NULL CHECK (amount >= 0),
      currency TEXT NOT NULL DEFAULT 'USD',
      payment_date TEXT NOT NULL,
      payment_method TEXT NOT NULL CHECK (payment_method IN ('bank_transfer', 'cash', 'check', 'card', 'other')),
      period_start TEXT NOT NULL,
      period_end TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      school_id TEXT REFERENCES schools(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('platform_owner', 'school_admin', 'teacher', 'parent', 'student')),
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      phone TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      CHECK (
        (role = 'platform_owner' AND school_id IS NULL)
        OR (role <> 'platform_owner' AND school_id IS NOT NULL)
      )
    );
    CREATE INDEX IF NOT EXISTS idx_users_school ON users(school_id);

    CREATE TABLE IF NOT EXISTS classes (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (school_id, name)
    );
    CREATE INDEX IF NOT EXISTS idx_classes_school ON classes(school_id);

    CREATE TABLE IF NOT EXISTS sections (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (school_id, class_id, name)
    );
    CREATE INDEX IF NOT EXISTS idx_sections_school ON sections(school_id);

    CREATE TABLE IF NOT EXISTS subjects (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      code TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (school_id, class_id, name)
    );
    CREATE INDEX IF NOT EXISTS idx_subjects_school ON subjects(school_id);

    CREATE TABLE IF NOT EXISTS staff (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      profile_id TEXT UNIQUE REFERENCES users(id) ON DELETE SET NULL,
      employee_code TEXT,
      full_name TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      designation TEXT NOT NULL DEFAULT 'Teacher',
      joining_date TEXT,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_staff_school ON staff(school_id);

    CREATE TABLE IF NOT EXISTS teacher_assignments (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      teacher_profile_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      section_id TEXT REFERENCES sections(id) ON DELETE SET NULL,
      subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_ta_school_teacher ON teacher_assignments(school_id, teacher_profile_id);

    CREATE TABLE IF NOT EXISTS students (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      admission_no TEXT NOT NULL,
      full_name TEXT NOT NULL,
      date_of_birth TEXT,
      gender TEXT CHECK (gender IS NULL OR gender IN ('male', 'female', 'other')),
      class_id TEXT REFERENCES classes(id) ON DELETE SET NULL,
      section_id TEXT REFERENCES sections(id) ON DELETE SET NULL,
      admission_date TEXT NOT NULL DEFAULT (date('now')),
      guardian_name TEXT,
      guardian_phone TEXT,
      guardian_email TEXT,
      address TEXT,
      student_profile_id TEXT UNIQUE REFERENCES users(id) ON DELETE SET NULL,
      parent_profile_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'graduated')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (school_id, admission_no)
    );
    CREATE INDEX IF NOT EXISTS idx_students_school ON students(school_id);

    CREATE TABLE IF NOT EXISTS attendance (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      section_id TEXT REFERENCES sections(id) ON DELETE SET NULL,
      date TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'late', 'excused')),
      remarks TEXT,
      marked_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (school_id, student_id, date)
    );
    CREATE INDEX IF NOT EXISTS idx_attendance_school_date ON attendance(school_id, date);

    CREATE TABLE IF NOT EXISTS fee_structures (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      amount REAL NOT NULL CHECK (amount >= 0),
      due_date TEXT NOT NULL,
      academic_year TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_fee_structures_school ON fee_structures(school_id);

    CREATE TABLE IF NOT EXISTS fee_dues (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      fee_structure_id TEXT NOT NULL REFERENCES fee_structures(id) ON DELETE CASCADE,
      amount_due REAL NOT NULL CHECK (amount_due >= 0),
      due_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'partial', 'paid')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (school_id, student_id, fee_structure_id)
    );
    CREATE INDEX IF NOT EXISTS idx_fee_dues_school ON fee_dues(school_id);

    CREATE TABLE IF NOT EXISTS fee_payments (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      fee_due_id TEXT NOT NULL REFERENCES fee_dues(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      receipt_number TEXT NOT NULL,
      amount_paid REAL NOT NULL CHECK (amount_paid > 0),
      payment_date TEXT NOT NULL,
      payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'bank_transfer', 'card', 'check', 'other')),
      notes TEXT,
      recorded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (school_id, receipt_number)
    );
    CREATE INDEX IF NOT EXISTS idx_fee_payments_school ON fee_payments(school_id);

    CREATE TABLE IF NOT EXISTS exams (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      academic_year TEXT NOT NULL,
      start_date TEXT,
      end_date TEXT,
      is_published INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_exams_school ON exams(school_id);

    CREATE TABLE IF NOT EXISTS exam_marks (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      max_marks REAL NOT NULL DEFAULT 100 CHECK (max_marks > 0),
      marks_obtained REAL NOT NULL CHECK (marks_obtained >= 0 AND marks_obtained <= max_marks),
      remarks TEXT,
      entered_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (school_id, exam_id, student_id, subject_id)
    );
    CREATE INDEX IF NOT EXISTS idx_exam_marks_school ON exam_marks(school_id);

    CREATE TABLE IF NOT EXISTS notices (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      target_audience TEXT NOT NULL DEFAULT 'all' CHECK (target_audience IN ('all', 'teachers', 'parents_students')),
      published_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_notices_school ON notices(school_id);
  `);

  return db;
}

export function parsePlan(row) {
  if (!row) return null;
  let modules = [];
  try {
    modules = JSON.parse(row.enabled_modules);
  } catch {
    modules = [];
  }
  return {
    ...row,
    is_active: Boolean(row.is_active),
    enabled_modules: modules,
  };
}

export function computeAccessState(sub) {
  if (!sub) return "read_only";
  if (sub.status === "suspended") return "suspended";

  const endStr =
    sub.status === "trial" ? sub.trial_ends_at || sub.current_period_end : sub.current_period_end;
  const endMs = new Date(endStr).getTime();
  const nowMs = Date.now();
  const graceMs = endMs + 7 * 86400_000;

  if (nowMs <= endMs) return sub.status;
  if (nowMs <= graceMs) return "grace";
  return "read_only";
}

export function syncFeeDueStatus(db, feeDueId) {
  const due = db.prepare("SELECT amount_due FROM fee_dues WHERE id = ?").get(feeDueId);
  if (!due) return;
  const sumRow = db
    .prepare("SELECT COALESCE(SUM(amount_paid), 0) AS total FROM fee_payments WHERE fee_due_id = ?")
    .get(feeDueId);
  const total = Number(sumRow?.total ?? 0);
  const nextStatus = total >= Number(due.amount_due) ? "paid" : total > 0 ? "partial" : "unpaid";
  db.prepare("UPDATE fee_dues SET status = ? WHERE id = ?").run(nextStatus, feeDueId);
}

export function assertSameSchool(db, table, id, schoolId) {
  if (!id) return true;
  const allowed = new Set([
    "classes",
    "sections",
    "subjects",
    "staff",
    "students",
    "fee_structures",
    "fee_dues",
    "exams",
    "users",
  ]);
  if (!allowed.has(table)) return false;
  const row = db.prepare(`SELECT school_id FROM ${table} WHERE id = ?`).get(id);
  return Boolean(row && row.school_id === schoolId);
}

export function assertStudentLimit(db, schoolId, incomingCount = 1) {
  const sub = db
    .prepare(
      `SELECT p.student_limit FROM subscriptions s
       JOIN plans p ON p.id = s.plan_id
       WHERE s.school_id = ?`
    )
    .get(schoolId);
  if (!sub) {
    return { ok: false, message: "No active subscription plan found for this school." };
  }
  const countRow = db
    .prepare("SELECT COUNT(*) AS cnt FROM students WHERE school_id = ? AND status = 'active'")
    .get(schoolId);
  const activeCount = Number(countRow?.cnt ?? 0);
  if (activeCount + incomingCount > Number(sub.student_limit)) {
    return {
      ok: false,
      message: `Student limit reached (${activeCount} / ${sub.student_limit} active students). Upgrade your GrowthNest plan to add more students.`,
    };
  }
  return { ok: true };
}
