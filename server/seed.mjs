import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { syncFeeDueStatus } from "./db.mjs";

const id = () => crypto.randomUUID();

export function seedDemoData(db) {
  const existingUsers = db.prepare("SELECT COUNT(*) AS cnt FROM users").get();
  if (Number(existingUsers?.cnt ?? 0) > 0) {
    return false;
  }

  const today = new Date().toISOString().slice(0, 10);
  const in14Days = new Date(Date.now() + 14 * 86400_000).toISOString();
  const in30Days = new Date(Date.now() + 30 * 86400_000).toISOString();

  const starterId = id();
  const growthId = id();
  const enterpriseId = id();

  const insertPlan = db.prepare(
    `INSERT INTO plans (id, name, price, billing_cycle, student_limit, enabled_modules, is_active)
     VALUES (?, ?, ?, ?, ?, ?, 1)`
  );
  insertPlan.run(
    starterId,
    "Starter",
    49,
    "monthly",
    100,
    JSON.stringify(["students", "staff", "academics", "attendance", "notices"])
  );
  insertPlan.run(
    growthId,
    "Growth",
    149,
    "monthly",
    500,
    JSON.stringify(["students", "staff", "academics", "attendance", "fees", "exams", "notices"])
  );
  insertPlan.run(
    enterpriseId,
    "Enterprise",
    1490,
    "yearly",
    2000,
    JSON.stringify(["students", "staff", "academics", "attendance", "fees", "exams", "notices"])
  );

  const ownerHash = bcrypt.hashSync("GrowthNest123!", 10);
  const schoolHash = bcrypt.hashSync("School123!", 10);

  const insertUser = db.prepare(
    `INSERT INTO users (id, school_id, role, full_name, email, password_hash, phone, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
  );

  // Platform Owner
  insertUser.run(id(), null, "platform_owner", "GrowthNest Owner", "owner@growthnest.io", ownerHash, null);

  // ---------------- School 1: Greenfield International Academy (Active) ----------------
  const gfId = id();
  db.prepare(
    `INSERT INTO schools (id, name, slug, email, phone, address, academic_year, currency, timezone)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    gfId,
    "Greenfield International Academy",
    "greenfield-academy",
    "office@greenfield.edu",
    "+1 555-0140",
    "420 Parkview Avenue, Austin, TX",
    "2026-2027",
    "USD",
    "America/Chicago"
  );

  const gfSubId = id();
  db.prepare(
    `INSERT INTO subscriptions (id, school_id, plan_id, status, start_date, trial_ends_at, current_period_end)
     VALUES (?, ?, ?, 'active', ?, NULL, ?)`
  ).run(gfSubId, gfId, growthId, today, in30Days);

  db.prepare(
    `INSERT INTO platform_payments (id, school_id, subscription_id, invoice_number, amount, currency, payment_date, payment_method, period_start, period_end, notes)
     VALUES (?, ?, ?, ?, ?, 'USD', ?, 'bank_transfer', ?, ?, ?)`
  ).run(
    id(),
    gfId,
    gfSubId,
    "GN-INV-2027-0001",
    149,
    today,
    today,
    in30Days.slice(0, 10),
    "Monthly Growth Plan subscription"
  );

  const gfAdminId = id();
  const gfTeacherId = id();
  const gfParentId = id();
  insertUser.run(gfAdminId, gfId, "school_admin", "Dr. Sarah Lin", "admin@greenfield.edu", schoolHash, "+1 555-0141");
  insertUser.run(gfTeacherId, gfId, "teacher", "Daniel Brooks", "teacher@greenfield.edu", schoolHash, "+1 555-0142");
  insertUser.run(gfParentId, gfId, "parent", "Raj Patel", "parent@greenfield.edu", schoolHash, "+1 555-0191");

  const gfClass5 = id();
  const gfClass6 = id();
  db.prepare("INSERT INTO classes (id, school_id, name, sort_order) VALUES (?, ?, ?, ?)").run(gfClass5, gfId, "Grade 5", 1);
  db.prepare("INSERT INTO classes (id, school_id, name, sort_order) VALUES (?, ?, ?, ?)").run(gfClass6, gfId, "Grade 6", 2);

  const gfSec5A = id();
  const gfSec5B = id();
  const gfSec6A = id();
  db.prepare("INSERT INTO sections (id, school_id, class_id, name) VALUES (?, ?, ?, ?)").run(gfSec5A, gfId, gfClass5, "A");
  db.prepare("INSERT INTO sections (id, school_id, class_id, name) VALUES (?, ?, ?, ?)").run(gfSec5B, gfId, gfClass5, "B");
  db.prepare("INSERT INTO sections (id, school_id, class_id, name) VALUES (?, ?, ?, ?)").run(gfSec6A, gfId, gfClass6, "A");

  const gfMath = id();
  const gfSci = id();
  const gfEng = id();
  db.prepare("INSERT INTO subjects (id, school_id, class_id, name, code) VALUES (?, ?, ?, ?, ?)").run(gfMath, gfId, gfClass5, "Mathematics", "MATH-5");
  db.prepare("INSERT INTO subjects (id, school_id, class_id, name, code) VALUES (?, ?, ?, ?, ?)").run(gfSci, gfId, gfClass5, "Science", "SCI-5");
  db.prepare("INSERT INTO subjects (id, school_id, class_id, name, code) VALUES (?, ?, ?, ?, ?)").run(gfEng, gfId, gfClass5, "English", "ENG-5");

  db.prepare(
    `INSERT INTO staff (id, school_id, profile_id, employee_code, full_name, email, phone, designation, joining_date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id(), gfId, gfTeacherId, "GF-T01", "Daniel Brooks", "teacher@greenfield.edu", "+1 555-0142", "Senior Teacher", "2024-08-15");

  // Assign Daniel Brooks strictly to Grade 5 Section A
  db.prepare(
    `INSERT INTO teacher_assignments (id, school_id, teacher_profile_id, class_id, section_id, subject_id)
     VALUES (?, ?, ?, ?, ?, NULL)`
  ).run(id(), gfId, gfTeacherId, gfClass5, gfSec5A);

  const mayaId = id();
  const ethanId = id();
  const sophiaId = id();
  const insertStu = db.prepare(
    `INSERT INTO students (id, school_id, admission_no, full_name, gender, date_of_birth, class_id, section_id, guardian_name, guardian_phone, guardian_email, parent_profile_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertStu.run(mayaId, gfId, "GF-2027-001", "Maya Patel", "female", "2015-04-10", gfClass5, gfSec5A, "Raj Patel", "+1 555-0191", "parent@greenfield.edu", gfParentId);
  insertStu.run(sophiaId, gfId, "GF-2027-002", "Sophia Carter", "female", "2015-07-19", gfClass5, gfSec5A, "David Carter", "+1 555-0193", "david@example.com", null);
  insertStu.run(ethanId, gfId, "GF-2027-003", "Ethan Morales", "male", "2014-11-22", gfClass6, gfSec6A, "Elena Morales", "+1 555-0192", "elena@example.com", null);

  // Attendance
  db.prepare(
    `INSERT INTO attendance (id, school_id, student_id, class_id, section_id, date, status, remarks, marked_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id(), gfId, mayaId, gfClass5, gfSec5A, today, "present", "On time", gfTeacherId);
  db.prepare(
    `INSERT INTO attendance (id, school_id, student_id, class_id, section_id, date, status, remarks, marked_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id(), gfId, sophiaId, gfClass5, gfSec5A, today, "present", null, gfTeacherId);

  // Fee Structure, Dues & Payment
  const gfFsId = id();
  db.prepare(
    `INSERT INTO fee_structures (id, school_id, class_id, name, amount, due_date, academic_year)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(gfFsId, gfId, gfClass5, "Term 1 Tuition", 450, today, "2026-2027");

  const mayaDueId = id();
  const sophiaDueId = id();
  db.prepare(
    `INSERT INTO fee_dues (id, school_id, student_id, fee_structure_id, amount_due, due_date, status)
     VALUES (?, ?, ?, ?, ?, ?, 'unpaid')`
  ).run(mayaDueId, gfId, mayaId, gfFsId, 450, today);
  db.prepare(
    `INSERT INTO fee_dues (id, school_id, student_id, fee_structure_id, amount_due, due_date, status)
     VALUES (?, ?, ?, ?, ?, ?, 'unpaid')`
  ).run(sophiaDueId, gfId, sophiaId, gfFsId, 450, today);

  db.prepare(
    `INSERT INTO fee_payments (id, school_id, fee_due_id, student_id, receipt_number, amount_paid, payment_date, payment_method, notes, recorded_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'bank_transfer', ?, ?)`
  ).run(id(), gfId, mayaDueId, mayaId, "RCP-2027-0001", 450, today, "Paid in full", gfAdminId);
  syncFeeDueStatus(db, mayaDueId);

  // Exam & Marks (published)
  const gfExamId = id();
  db.prepare(
    `INSERT INTO exams (id, school_id, name, class_id, academic_year, start_date, end_date, is_published)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
  ).run(gfExamId, gfId, "Midterm Assessment 2027", gfClass5, "2026-2027", today, today);

  const insertMark = db.prepare(
    `INSERT INTO exam_marks (id, school_id, exam_id, student_id, subject_id, max_marks, marks_obtained, remarks, entered_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertMark.run(id(), gfId, gfExamId, mayaId, gfMath, 100, 94, "Excellent", gfTeacherId);
  insertMark.run(id(), gfId, gfExamId, mayaId, gfSci, 100, 89, "Strong lab work", gfTeacherId);
  insertMark.run(id(), gfId, gfExamId, mayaId, gfEng, 100, 91, "Great essay", gfTeacherId);

  // Notices
  db.prepare(
    `INSERT INTO notices (id, school_id, title, body, target_audience, created_by)
     VALUES (?, ?, ?, ?, 'all', ?)`
  ).run(
    id(),
    gfId,
    "Welcome to the 2026-2027 Academic Year",
    "Midterm Assessment results for Grade 5 are now published on the Parent Portal.",
    gfAdminId
  );

  // ---------------- School 2: Oakridge Preparatory School (14-Day Trial) ----------------
  const oakId = id();
  db.prepare(
    `INSERT INTO schools (id, name, slug, email, phone, address, academic_year, currency, timezone)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    oakId,
    "Oakridge Preparatory School",
    "oakridge-prep",
    "admissions@oakridge.edu",
    "+1 555-0299",
    "88 Maple Ridge Rd, Denver, CO",
    "2026-2027",
    "USD",
    "America/Denver"
  );

  db.prepare(
    `INSERT INTO subscriptions (id, school_id, plan_id, status, start_date, trial_ends_at, current_period_end)
     VALUES (?, ?, ?, 'trial', ?, ?, ?)`
  ).run(id(), oakId, growthId, today, in14Days, in14Days);

  const oakAdminId = id();
  const oakParentId = id();
  insertUser.run(oakAdminId, oakId, "school_admin", "Marcus Reid", "admin@oakridge.edu", schoolHash, "+1 555-0291");
  insertUser.run(oakParentId, oakId, "parent", "Grace Chen", "parent@oakridge.edu", schoolHash, "+1 555-0295");

  const oakClass1 = id();
  const oakSec1A = id();
  db.prepare("INSERT INTO classes (id, school_id, name, sort_order) VALUES (?, ?, ?, 1)").run(oakClass1, oakId, "Grade 1");
  db.prepare("INSERT INTO sections (id, school_id, class_id, name) VALUES (?, ?, ?, 'A')").run(oakSec1A, oakId, oakClass1);
  db.prepare("INSERT INTO subjects (id, school_id, class_id, name, code) VALUES (?, ?, ?, 'Reading', 'RD-1')").run(id(), oakId, oakClass1);

  const liamId = id();
  insertStu.run(liamId, oakId, "OAK-2027-001", "Liam Chen", "male", "2019-09-04", oakClass1, oakSec1A, "Grace Chen", "+1 555-0295", "parent@oakridge.edu", oakParentId);

  db.prepare(
    `INSERT INTO notices (id, school_id, title, body, target_audience, created_by)
     VALUES (?, ?, ?, ?, 'all', ?)`
  ).run(
    id(),
    oakId,
    "Oakridge Orientation Day",
    "Welcome families! Orientation begins Friday at 9:00 AM in the main auditorium.",
    oakAdminId
  );

  return true;
}
