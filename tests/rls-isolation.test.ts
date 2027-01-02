/**
 * Multi-Tenant RLS & Subscription Enforcement Test Suite
 *
 * Proves on a real Supabase Postgres instance that:
 * 1. School A cannot read, insert, update, or delete School B's data.
 * 2. Cross-tenant foreign references (e.g. School A student -> School B class) are rejected.
 * 3. Teachers can only read/write attendance for assigned classes.
 * 4. Parents/Students are strictly read-only and see only their linked student(s).
 * 5. Server enforces student_limit, enabled_modules, read_only (post-grace), and suspended modes.
 *
 * Run with:
 *   npm run test:rls
 * Requires SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY in .env.local
 */
import "dotenv/config";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

const hasEnv = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY && SUPABASE_SERVICE_ROLE_KEY);

async function signInClient(email: string, password: string): Promise<SupabaseClient> {
  const client = createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`Failed to sign in as ${email}: ${error.message}`);
  return client;
}

describe.runIf(hasEnv)("Multi-tenant RLS & server-side enforcement", () => {
  const admin = hasEnv
    ? createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : (null as unknown as SupabaseClient);

  const runId = Date.now().toString(36);
  const password = "TestPassword123!";
  const createdUserIds: string[] = [];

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

  let adminAClient: SupabaseClient;
  let adminBClient: SupabaseClient;
  let teacherAClient: SupabaseClient;
  let parentAClient: SupabaseClient;

  async function createTestUser(
    email: string,
    role: "school_admin" | "teacher" | "parent",
    schoolId: string,
    fullName: string
  ) {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(`createUser failed: ${error?.message}`);
    createdUserIds.push(data.user.id);

    const { error: profileErr } = await admin.from("profiles").insert({
      id: data.user.id,
      school_id: schoolId,
      role,
      full_name: fullName,
      email,
    });
    if (profileErr) throw new Error(`profile insert failed: ${profileErr.message}`);
    return data.user.id;
  }

  beforeAll(async () => {
    // 1. Create test plans (limit = 2 active students to verify student_limit)
    const { data: plan, error: pErr } = await admin
      .from("plans")
      .insert({
        name: `RLS-Test-Plan-${runId}`,
        price: 99,
        billing_cycle: "monthly",
        student_limit: 2,
        enabled_modules: [
          "students",
          "staff",
          "academics",
          "attendance",
          "fees",
          "exams",
          "notices",
        ],
      })
      .select()
      .single();
    if (pErr) throw pErr;
    planId = plan.id;

    const { data: noFeesPlan, error: nfErr } = await admin
      .from("plans")
      .insert({
        name: `RLS-NoFees-Plan-${runId}`,
        price: 49,
        billing_cycle: "monthly",
        student_limit: 5,
        enabled_modules: ["students", "academics", "notices"],
      })
      .select()
      .single();
    if (nfErr) throw nfErr;
    noFeesPlanId = noFeesPlan.id;

    // 2. Create two isolated schools
    const { data: schoolA, error: saErr } = await admin
      .from("schools")
      .insert({ name: `School A ${runId}`, slug: `school-a-${runId}` })
      .select()
      .single();
    if (saErr) throw saErr;
    schoolAId = schoolA.id;

    const { data: schoolB, error: sbErr } = await admin
      .from("schools")
      .insert({ name: `School B ${runId}`, slug: `school-b-${runId}` })
      .select()
      .single();
    if (sbErr) throw sbErr;
    schoolBId = schoolB.id;

    const nextMonth = new Date(Date.now() + 30 * 86400_000).toISOString();

    const { data: subA, error: subAErr } = await admin
      .from("subscriptions")
      .insert({
        school_id: schoolAId,
        plan_id: planId,
        status: "active",
        current_period_end: nextMonth,
      })
      .select()
      .single();
    if (subAErr) throw subAErr;
    subAId = subA.id;

    const { error: subBErr } = await admin.from("subscriptions").insert({
      school_id: schoolBId,
      plan_id: planId,
      status: "active",
      current_period_end: nextMonth,
    });
    if (subBErr) throw subBErr;

    // 3. Create users in both schools
    const adminAEmail = `admin-a-${runId}@test.local`;
    const adminBEmail = `admin-b-${runId}@test.local`;
    const teacherAEmail = `teacher-a-${runId}@test.local`;
    const parentAEmail = `parent-a-${runId}@test.local`;

    await createTestUser(adminAEmail, "school_admin", schoolAId, "Admin A");
    await createTestUser(adminBEmail, "school_admin", schoolBId, "Admin B");
    const teacherAId = await createTestUser(teacherAEmail, "teacher", schoolAId, "Teacher A");
    const parentAId = await createTestUser(parentAEmail, "parent", schoolAId, "Parent A");

    // 4. Seed classes & students
    const { data: cA1 } = await admin
      .from("classes")
      .insert({ school_id: schoolAId, name: "Grade 1" })
      .select()
      .single();
    const { data: cA2 } = await admin
      .from("classes")
      .insert({ school_id: schoolAId, name: "Grade 2" })
      .select()
      .single();
    const { data: cB1 } = await admin
      .from("classes")
      .insert({ school_id: schoolBId, name: "Grade 1" })
      .select()
      .single();
    classA1Id = cA1!.id;
    classA2Id = cA2!.id;
    classB1Id = cB1!.id;

    // Assign Teacher A only to Grade 1 in School A
    await admin.from("teacher_assignments").insert({
      school_id: schoolAId,
      teacher_profile_id: teacherAId,
      class_id: classA1Id,
    });

    const { data: stA1 } = await admin
      .from("students")
      .insert({
        school_id: schoolAId,
        admission_no: "A-001",
        full_name: "Alice SchoolA",
        class_id: classA1Id,
        parent_profile_id: parentAId,
      })
      .select()
      .single();
    const { data: stA2 } = await admin
      .from("students")
      .insert({
        school_id: schoolAId,
        admission_no: "A-002",
        full_name: "Bob SchoolA",
        class_id: classA2Id,
      })
      .select()
      .single();
    const { data: stB1 } = await admin
      .from("students")
      .insert({
        school_id: schoolBId,
        admission_no: "B-001",
        full_name: "Charlie SchoolB",
        class_id: classB1Id,
      })
      .select()
      .single();

    studentA1Id = stA1!.id;
    studentA2Id = stA2!.id;
    studentB1Id = stB1!.id;

    // 5. Sign in real authenticated clients using ONLY the anon key
    adminAClient = await signInClient(adminAEmail, password);
    adminBClient = await signInClient(adminBEmail, password);
    teacherAClient = await signInClient(teacherAEmail, password);
    parentAClient = await signInClient(parentAEmail, password);
  }, 30_000);

  afterAll(async () => {
    if (!hasEnv) return;
    if (schoolAId) await admin.from("schools").delete().eq("id", schoolAId);
    if (schoolBId) await admin.from("schools").delete().eq("id", schoolBId);
    if (planId) await admin.from("plans").delete().eq("id", planId);
    if (noFeesPlanId) await admin.from("plans").delete().eq("id", noFeesPlanId);
    for (const uid of createdUserIds) {
      await admin.auth.admin.deleteUser(uid);
    }
  }, 30_000);

  it("blocks School A admin from reading School B students", async () => {
    const { data, error } = await adminAClient.from("students").select("id, school_id");
    expect(error).toBeNull();
    expect(data?.length).toBe(2);
    expect(data?.every((row) => row.school_id === schoolAId)).toBe(true);

    const { data: cross } = await adminAClient
      .from("students")
      .select("*")
      .eq("id", studentB1Id);
    expect(cross).toEqual([]);
  });

  it("blocks School A admin from inserting, updating, or deleting School B records", async () => {
    const { error: insertErr } = await adminAClient.from("students").insert({
      school_id: schoolBId,
      admission_no: "HACK-1",
      full_name: "Injected",
    });
    expect(insertErr).not.toBeNull();

    const { data: updated } = await adminAClient
      .from("students")
      .update({ full_name: "Tampered" })
      .eq("id", studentB1Id)
      .select();
    expect(updated).toEqual([]);

    const { data: deleted } = await adminAClient
      .from("students")
      .delete()
      .eq("id", studentB1Id)
      .select();
    expect(deleted).toEqual([]);

    // Confirm School B student is completely untouched
    const { data: stillThere } = await adminBClient
      .from("students")
      .select("full_name")
      .eq("id", studentB1Id)
      .single();
    expect(stillThere?.full_name).toBe("Charlie SchoolB");
  });

  it("rejects cross-tenant foreign keys (School A student linked to School B class)", async () => {
    const { error } = await adminAClient
      .from("students")
      .update({ class_id: classB1Id })
      .eq("id", studentA1Id);
    expect(error).not.toBeNull();
  });

  it("restricts teacher to assigned class only", async () => {
    const { data: students } = await teacherAClient.from("students").select("id");
    expect(students?.map((s) => s.id)).toEqual([studentA1Id]);

    const today = new Date().toISOString().slice(0, 10);
    const { error: okErr } = await teacherAClient.from("attendance").insert({
      school_id: schoolAId,
      student_id: studentA1Id,
      class_id: classA1Id,
      date: today,
      status: "present",
    });
    expect(okErr).toBeNull();

    const { error: blockedErr } = await teacherAClient.from("attendance").insert({
      school_id: schoolAId,
      student_id: studentA2Id,
      class_id: classA2Id,
      date: today,
      status: "present",
    });
    expect(blockedErr).not.toBeNull();
  });

  it("restricts parent to own linked student and blocks all mutations", async () => {
    const { data: ownStudents } = await parentAClient.from("students").select("id");
    expect(ownStudents?.map((s) => s.id)).toEqual([studentA1Id]);

    const { error: writeErr } = await parentAClient.from("notices").insert({
      school_id: schoolAId,
      title: "Unauthorized",
      body: "Parents cannot post notices",
    });
    expect(writeErr).not.toBeNull();
  });

  it("enforces student_limit on the server", async () => {
    // Plan limit is 2, School A already has 2 active students
    const { error } = await adminAClient.from("students").insert({
      school_id: schoolAId,
      admission_no: "A-003",
      full_name: "Over Limit Student",
      class_id: classA1Id,
    });
    expect(error).not.toBeNull();
    expect(error?.message).toMatch(/Student limit reached/i);
  });

  it("enforces enabled_modules on the server", async () => {
    await admin.from("subscriptions").update({ plan_id: noFeesPlanId }).eq("id", subAId);

    const { error } = await adminAClient.from("fee_structures").insert({
      school_id: schoolAId,
      class_id: classA1Id,
      name: "Tuition",
      amount: 500,
      due_date: "2027-02-01",
      academic_year: "2026-2027",
    });
    expect(error).not.toBeNull();

    // Restore original plan
    await admin.from("subscriptions").update({ plan_id: planId }).eq("id", subAId);
  });

  it("enforces read-only mode after the 7-day grace period (including blocking deletes)", async () => {
    const tenDaysAgo = new Date(Date.now() - 10 * 86400_000).toISOString();
    await admin
      .from("subscriptions")
      .update({ status: "active", current_period_end: tenDaysAgo })
      .eq("id", subAId);

    // Can still read
    const { data: readable } = await adminAClient.from("students").select("id");
    expect(readable?.length).toBe(2);

    // Cannot insert, update, or delete
    const { error: insErr } = await adminAClient.from("notices").insert({
      school_id: schoolAId,
      title: "Blocked",
      body: "Read-only mode",
    });
    expect(insErr).not.toBeNull();

    const { data: delRows } = await adminAClient
      .from("students")
      .delete()
      .eq("id", studentA2Id)
      .select();
    expect(delRows).toEqual([]);
  });

  it("blocks all data queries for suspended schools while returning suspended state from get_my_context", async () => {
    await admin
      .from("subscriptions")
      .update({ status: "suspended", suspended_reason: "Unpaid invoice" })
      .eq("id", subAId);

    const { data: ctx } = await adminAClient.rpc("get_my_context");
    expect(ctx?.access_state).toBe("suspended");

    const { data: blockedStudents } = await adminAClient.from("students").select("id");
    expect(blockedStudents).toEqual([]);
  });
});

if (!hasEnv) {
  describe("Multi-tenant RLS test suite (env check)", () => {
    it("skips live database tests until SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY are set", () => {
      expect(hasEnv).toBe(false);
    });
  });
}
