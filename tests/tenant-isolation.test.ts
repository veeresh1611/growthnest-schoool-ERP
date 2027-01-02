import crypto from "node:crypto";
import type { AddressInfo } from "node:net";
import bcrypt from "bcryptjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../server/app.mjs";
import { createDb } from "../server/db.mjs";

const id = () => crypto.randomUUID();

describe("Live Multi-Tenant & Subscription Security Isolation (HTTP + SQLite)", () => {
  let db: ReturnType<typeof createDb>;
  let server: ReturnType<ReturnType<typeof createApp>["listen"]>;
  let baseUrl = "";

  let planId = "";
  let noFeesPlanId = "";
  let schoolAId = "";
  let schoolBId = "";
  let subAId = "";
  let classA1Id = "";
  let classA2Id = "";
  let classB1Id = "";
  let studentA1Id = "";
  let studentA2Id = "";
  let studentB1Id = "";

  let adminAToken = "";
  let adminBToken = "";
  let teacherAToken = "";
  let parentAToken = "";

  async function req(
    method: string,
    path: string,
    token?: string,
    body?: Record<string, unknown>
  ): Promise<{ status: number; data: any }> {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => null);
    return { status: res.status, data };
  }

  async function login(email: string, password: string) {
    const res = await req("POST", "/api/auth/login", undefined, { email, password });
    expect(res.status).toBe(200);
    return res.data.token as string;
  }

  beforeAll(async () => {
    db = createDb(":memory:");
    const app = createApp(db, { jwtSecret: "test-secret", serveStatic: false });
    server = await new Promise((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const { port } = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}`;

    planId = id();
    noFeesPlanId = id();
    schoolAId = id();
    schoolBId = id();
    subAId = id();

    // Plan with student_limit = 2
    db.prepare(
      `INSERT INTO plans (id, name, price, billing_cycle, student_limit, enabled_modules, is_active)
       VALUES (?, ?, ?, 'monthly', ?, ?, 1)`
    ).run(
      planId,
      "Test Full",
      99,
      2,
      JSON.stringify(["students", "staff", "academics", "attendance", "fees", "exams", "notices"])
    );
    db.prepare(
      `INSERT INTO plans (id, name, price, billing_cycle, student_limit, enabled_modules, is_active)
       VALUES (?, ?, ?, 'monthly', ?, ?, 1)`
    ).run(noFeesPlanId, "Test NoFees", 49, 5, JSON.stringify(["students", "academics", "notices"]));

    db.prepare("INSERT INTO schools (id, name, slug) VALUES (?, ?, ?)").run(
      schoolAId,
      "School A",
      "school-a"
    );
    db.prepare("INSERT INTO schools (id, name, slug) VALUES (?, ?, ?)").run(
      schoolBId,
      "School B",
      "school-b"
    );

    const today = new Date().toISOString().slice(0, 10);
    const nextMonth = new Date(Date.now() + 30 * 86400_000).toISOString();

    db.prepare(
      `INSERT INTO subscriptions (id, school_id, plan_id, status, start_date, current_period_end)
       VALUES (?, ?, ?, 'active', ?, ?)`
    ).run(subAId, schoolAId, planId, today, nextMonth);
    db.prepare(
      `INSERT INTO subscriptions (id, school_id, plan_id, status, start_date, current_period_end)
       VALUES (?, ?, ?, 'active', ?, ?)`
    ).run(id(), schoolBId, planId, today, nextMonth);

    const pwHash = bcrypt.hashSync("Password123!", 8);
    const adminAId = id();
    const adminBId = id();
    const teacherAId = id();
    const parentAId = id();

    const insUser = db.prepare(
      `INSERT INTO users (id, school_id, role, full_name, email, password_hash, is_active)
       VALUES (?, ?, ?, ?, ?, ?, 1)`
    );
    insUser.run(adminAId, schoolAId, "school_admin", "Admin A", "admin-a@test.edu", pwHash);
    insUser.run(adminBId, schoolBId, "school_admin", "Admin B", "admin-b@test.edu", pwHash);
    insUser.run(teacherAId, schoolAId, "teacher", "Teacher A", "teacher-a@test.edu", pwHash);
    insUser.run(parentAId, schoolAId, "parent", "Parent A", "parent-a@test.edu", pwHash);

    classA1Id = id();
    classA2Id = id();
    classB1Id = id();
    db.prepare("INSERT INTO classes (id, school_id, name) VALUES (?, ?, ?)").run(
      classA1Id,
      schoolAId,
      "Grade 1"
    );
    db.prepare("INSERT INTO classes (id, school_id, name) VALUES (?, ?, ?)").run(
      classA2Id,
      schoolAId,
      "Grade 2"
    );
    db.prepare("INSERT INTO classes (id, school_id, name) VALUES (?, ?, ?)").run(
      classB1Id,
      schoolBId,
      "Grade 1"
    );

    // Assign Teacher A strictly to Grade 1 of School A
    db.prepare(
      "INSERT INTO teacher_assignments (id, school_id, teacher_profile_id, class_id) VALUES (?, ?, ?, ?)"
    ).run(id(), schoolAId, teacherAId, classA1Id);

    studentA1Id = id();
    studentA2Id = id();
    studentB1Id = id();
    db.prepare(
      `INSERT INTO students (id, school_id, admission_no, full_name, class_id, parent_profile_id)
       VALUES (?, ?, 'A-1', 'Alice A', ?, ?)`
    ).run(studentA1Id, schoolAId, classA1Id, parentAId);
    db.prepare(
      `INSERT INTO students (id, school_id, admission_no, full_name, class_id)
       VALUES (?, ?, 'A-2', 'Bob A', ?)`
    ).run(studentA2Id, schoolAId, classA2Id);
    db.prepare(
      `INSERT INTO students (id, school_id, admission_no, full_name, class_id)
       VALUES (?, ?, 'B-1', 'Charlie B', ?)`
    ).run(studentB1Id, schoolBId, classB1Id);

    adminAToken = await login("admin-a@test.edu", "Password123!");
    adminBToken = await login("admin-b@test.edu", "Password123!");
    teacherAToken = await login("teacher-a@test.edu", "Password123!");
    parentAToken = await login("parent-a@test.edu", "Password123!");
  });

  afterAll(() => {
    server?.close();
    db?.close();
  });

  it("isolates School A from reading School B students", async () => {
    const res = await req("GET", "/api/school/students", adminAToken);
    expect(res.status).toBe(200);
    const ids = res.data.students.map((s: { id: string }) => s.id);
    expect(ids).toContain(studentA1Id);
    expect(ids).toContain(studentA2Id);
    expect(ids).not.toContain(studentB1Id);
  });

  it("blocks School A from updating or deleting School B records", async () => {
    const patchRes = await req("PATCH", `/api/school/students/${studentB1Id}`, adminAToken, {
      full_name: "Tampered",
    });
    expect(patchRes.status).toBe(404);

    const delRes = await req("DELETE", `/api/school/students/${studentB1Id}`, adminAToken);
    expect(delRes.status).toBe(404);

    const checkB = await req("GET", "/api/school/students", adminBToken);
    expect(checkB.data.students[0].full_name).toBe("Charlie B");
  });

  it("rejects cross-tenant foreign keys (School A student linked to School B class)", async () => {
    const res = await req("PATCH", `/api/school/students/${studentA1Id}`, adminAToken, {
      class_id: classB1Id,
    });
    expect(res.status).toBe(403);
  });

  it("restricts teacher to assigned class only for reads and attendance", async () => {
    const listRes = await req("GET", "/api/school/students", teacherAToken);
    expect(listRes.status).toBe(200);
    expect(listRes.data.students.map((s: { id: string }) => s.id)).toEqual([studentA1Id]);

    const today = new Date().toISOString().slice(0, 10);
    const okAtt = await req("POST", "/api/school/attendance", teacherAToken, {
      class_id: classA1Id,
      date: today,
      entries: [{ student_id: studentA1Id, status: "present" }],
    });
    expect(okAtt.status).toBe(200);

    const blockedAtt = await req("POST", "/api/school/attendance", teacherAToken, {
      class_id: classA2Id,
      date: today,
      entries: [{ student_id: studentA2Id, status: "present" }],
    });
    expect(blockedAtt.status).toBe(403);
  });

  it("restricts parent to own child and blocks all writes", async () => {
    const own = await req("GET", "/api/portal/students", parentAToken);
    expect(own.status).toBe(200);
    expect(own.data.map((s: { id: string }) => s.id)).toEqual([studentA1Id]);

    const otherChild = await req("GET", `/api/portal/attendance/${studentA2Id}`, parentAToken);
    expect(otherChild.status).toBe(403);

    const writeNotice = await req("POST", "/api/school/notices", parentAToken, {
      title: "Hack",
      body: "Parent write attempt",
    });
    expect(writeNotice.status).toBe(403);
  });

  it("enforces student_limit on the server", async () => {
    const overLimit = await req("POST", "/api/school/students", adminAToken, {
      admission_no: "A-3",
      full_name: "Over Limit Student",
      class_id: classA1Id,
    });
    expect(overLimit.status).toBe(400);
    expect(overLimit.data.error).toMatch(/Student limit reached/i);
  });

  it("enforces enabled_modules on the server", async () => {
    db.prepare("UPDATE subscriptions SET plan_id = ? WHERE id = ?").run(noFeesPlanId, subAId);

    const feesRes = await req("GET", "/api/school/fees", adminAToken);
    expect(feesRes.status).toBe(403);
    expect(feesRes.data.error).toMatch(/not enabled/i);

    db.prepare("UPDATE subscriptions SET plan_id = ? WHERE id = ?").run(planId, subAId);
  });

  it("enforces read-only mode after 7-day grace period (blocking inserts, updates, deletes)", async () => {
    const tenDaysAgo = new Date(Date.now() - 10 * 86400_000).toISOString();
    db.prepare("UPDATE subscriptions SET status = 'active', current_period_end = ? WHERE id = ?").run(
      tenDaysAgo,
      subAId
    );

    const readOk = await req("GET", "/api/school/students", adminAToken);
    expect(readOk.status).toBe(200);

    const postBlocked = await req("POST", "/api/school/notices", adminAToken, {
      title: "Blocked",
      body: "Read-only",
    });
    expect(postBlocked.status).toBe(403);

    const delBlocked = await req("DELETE", `/api/school/students/${studentA2Id}`, adminAToken);
    expect(delBlocked.status).toBe(403);
  });

  it("blocks all school endpoints when suspended while returning suspended state on /api/auth/me", async () => {
    db.prepare(
      "UPDATE subscriptions SET status = 'suspended', suspended_reason = 'Overdue invoice' WHERE id = ?"
    ).run(subAId);

    const meRes = await req("GET", "/api/auth/me", adminAToken);
    expect(meRes.status).toBe(200);
    expect(meRes.data.access_state).toBe("suspended");

    const stuBlocked = await req("GET", "/api/school/students", adminAToken);
    expect(stuBlocked.status).toBe(403);
  });
});
