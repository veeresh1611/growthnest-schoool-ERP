/**
 * Seeds GrowthNest School ERP with realistic demo data:
 *  - 3 subscription plans (Starter, Growth, Enterprise)
 *  - 1 Platform Owner account
 *  - 2 completely isolated demo schools:
 *      1) Greenfield International Academy (Active Growth Plan)
 *      2) Oakridge Preparatory School (14-Day Free Trial)
 *
 * Usage:
 *   npm run seed:demo
 * Requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function ensureUser({ email, password, full_name, role, school_id }) {
  const { data: existingList } = await admin.auth.admin.listUsers();
  let user = existingList?.users?.find((u) => u.email?.toLowerCase() === email.toLowerCase());

  if (!user) {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name },
    });
    if (error) throw new Error(`Failed creating ${email}: ${error.message}`);
    user = data.user;
  }

  const { error: profErr } = await admin.from("profiles").upsert(
    {
      id: user.id,
      school_id: school_id ?? null,
      role,
      full_name,
      email,
      is_active: true,
    },
    { onConflict: "id" }
  );
  if (profErr) throw new Error(`Failed profile for ${email}: ${profErr.message}`);
  return user.id;
}

async function main() {
  console.log("Seeding School ERP by GrowthNest demo data...");

  // 1. Plans
  const planDefs = [
    {
      name: "Starter",
      price: 49,
      billing_cycle: "monthly",
      student_limit: 100,
      enabled_modules: ["students", "staff", "academics", "attendance", "notices"],
      is_active: true,
    },
    {
      name: "Growth",
      price: 149,
      billing_cycle: "monthly",
      student_limit: 500,
      enabled_modules: ["students", "staff", "academics", "attendance", "fees", "exams", "notices"],
      is_active: true,
    },
    {
      name: "Enterprise",
      price: 1490,
      billing_cycle: "yearly",
      student_limit: 2000,
      enabled_modules: ["students", "staff", "academics", "attendance", "fees", "exams", "notices"],
      is_active: true,
    },
  ];

  const { error: planErr } = await admin.from("plans").upsert(planDefs, { onConflict: "name" });
  if (planErr) throw planErr;

  const { data: plans } = await admin.from("plans").select("*");
  const growthPlan = plans.find((p) => p.name === "Growth");

  // 2. Platform Owner
  await ensureUser({
    email: "owner@growthnest.io",
    password: "GrowthNest123!",
    full_name: "GrowthNest Owner",
    role: "platform_owner",
    school_id: null,
  });

  const today = new Date().toISOString().slice(0, 10);
  const in14Days = new Date(Date.now() + 14 * 86400_000).toISOString();
  const in30Days = new Date(Date.now() + 30 * 86400_000).toISOString();

  // 3. School 1 — Greenfield International Academy (Active)
  const { data: greenfield, error: gErr } = await admin
    .from("schools")
    .upsert(
      {
        name: "Greenfield International Academy",
        slug: "greenfield-academy",
        email: "office@greenfield.edu",
        phone: "+1 555-0140",
        address: "420 Parkview Avenue, Austin, TX",
        academic_year: "2026-2027",
        currency: "USD",
        timezone: "America/Chicago",
      },
      { onConflict: "slug" }
    )
    .select()
    .single();
  if (gErr) throw gErr;

  const { data: gSub } = await admin
    .from("subscriptions")
    .upsert(
      {
        school_id: greenfield.id,
        plan_id: growthPlan.id,
        status: "active",
        start_date: today,
        trial_ends_at: null,
        current_period_end: in30Days,
      },
      { onConflict: "school_id" }
    )
    .select()
    .single();

  await admin.from("platform_payments").upsert(
    {
      school_id: greenfield.id,
      subscription_id: gSub.id,
      invoice_number: "GN-INV-2027-0001",
      amount: 149,
      currency: "USD",
      payment_date: today,
      payment_method: "bank_transfer",
      period_start: today,
      period_end: in30Days.slice(0, 10),
      notes: "Monthly Growth Plan renewal",
    },
    { onConflict: "invoice_number" }
  );

  const gAdminId = await ensureUser({
    email: "admin@greenfield.edu",
    password: "School123!",
    full_name: "Dr. Sarah Lin",
    role: "school_admin",
    school_id: greenfield.id,
  });
  const gTeacherId = await ensureUser({
    email: "teacher@greenfield.edu",
    password: "School123!",
    full_name: "Daniel Brooks",
    role: "teacher",
    school_id: greenfield.id,
  });
  const gParentId = await ensureUser({
    email: "parent@greenfield.edu",
    password: "School123!",
    full_name: "Raj Patel",
    role: "parent",
    school_id: greenfield.id,
  });

  // Greenfield Academics
  const { data: gClass5 } = await admin
    .from("classes")
    .upsert({ school_id: greenfield.id, name: "Grade 5", sort_order: 1 }, { onConflict: "school_id,name" })
    .select()
    .single();
  const { data: gClass6 } = await admin
    .from("classes")
    .upsert({ school_id: greenfield.id, name: "Grade 6", sort_order: 2 }, { onConflict: "school_id,name" })
    .select()
    .single();

  const { data: gSec5A } = await admin
    .from("sections")
    .upsert({ school_id: greenfield.id, class_id: gClass5.id, name: "A" }, { onConflict: "school_id,class_id,name" })
    .select()
    .single();

  const { data: gMath } = await admin
    .from("subjects")
    .upsert({ school_id: greenfield.id, class_id: gClass5.id, name: "Mathematics", code: "MATH-5" }, { onConflict: "school_id,class_id,name" })
    .select()
    .single();
  const { data: gSci } = await admin
    .from("subjects")
    .upsert({ school_id: greenfield.id, class_id: gClass5.id, name: "Science", code: "SCI-5" }, { onConflict: "school_id,class_id,name" })
    .select()
    .single();

  await admin.from("staff").upsert(
    {
      school_id: greenfield.id,
      profile_id: gTeacherId,
      employee_code: "GF-T01",
      full_name: "Daniel Brooks",
      email: "teacher@greenfield.edu",
      designation: "Senior Teacher",
      joining_date: "2024-08-15",
    },
    { onConflict: "profile_id" }
  );

  // Assign Daniel Brooks to Grade 5 only
  const { data: existingAssign } = await admin
    .from("teacher_assignments")
    .select("id")
    .eq("teacher_profile_id", gTeacherId)
    .eq("class_id", gClass5.id);
  if (!existingAssign || existingAssign.length === 0) {
    await admin.from("teacher_assignments").insert({
      school_id: greenfield.id,
      teacher_profile_id: gTeacherId,
      class_id: gClass5.id,
      section_id: gSec5A.id,
    });
  }

  // Greenfield Students
  const { data: maya } = await admin
    .from("students")
    .upsert(
      {
        school_id: greenfield.id,
        admission_no: "GF-2027-001",
        full_name: "Maya Patel",
        gender: "female",
        date_of_birth: "2015-04-10",
        class_id: gClass5.id,
        section_id: gSec5A.id,
        guardian_name: "Raj Patel",
        guardian_phone: "+1 555-0191",
        guardian_email: "parent@greenfield.edu",
        parent_profile_id: gParentId,
      },
      { onConflict: "school_id,admission_no" }
    )
    .select()
    .single();

  await admin.from("students").upsert(
    {
      school_id: greenfield.id,
      admission_no: "GF-2027-002",
      full_name: "Ethan Morales",
      gender: "male",
      date_of_birth: "2014-11-22",
      class_id: gClass6.id,
      guardian_name: "Elena Morales",
      guardian_phone: "+1 555-0192",
    },
    { onConflict: "school_id,admission_no" }
  );

  // Attendance, Fees, Exam & Notice for Greenfield
  await admin.from("attendance").upsert(
    {
      school_id: greenfield.id,
      student_id: maya.id,
      class_id: gClass5.id,
      section_id: gSec5A.id,
      date: today,
      status: "present",
      marked_by: gTeacherId,
    },
    { onConflict: "school_id,student_id,date" }
  );

  const { data: existingFs } = await admin
    .from("fee_structures")
    .select("*")
    .eq("school_id", greenfield.id)
    .eq("name", "Term 1 Tuition");

  let gFs = existingFs?.[0];
  if (!gFs) {
    const { data } = await admin
      .from("fee_structures")
      .insert({
        school_id: greenfield.id,
        class_id: gClass5.id,
        name: "Term 1 Tuition",
        amount: 450,
        due_date: today,
        academic_year: "2026-2027",
      })
      .select()
      .single();
    gFs = data;
  }

  const { data: gDue } = await admin
    .from("fee_dues")
    .upsert(
      {
        school_id: greenfield.id,
        student_id: maya.id,
        fee_structure_id: gFs.id,
        amount_due: 450,
        due_date: today,
      },
      { onConflict: "school_id,student_id,fee_structure_id" }
    )
    .select()
    .single();

  await admin.from("fee_payments").upsert(
    {
      school_id: greenfield.id,
      fee_due_id: gDue.id,
      student_id: maya.id,
      receipt_number: "RCP-2027-0001",
      amount_paid: 450,
      payment_date: today,
      payment_method: "bank_transfer",
      recorded_by: gAdminId,
    },
    { onConflict: "school_id,receipt_number" }
  );

  const { data: existingEx } = await admin
    .from("exams")
    .select("*")
    .eq("school_id", greenfield.id)
    .eq("name", "Midterm Assessment 2027");
  let gExam = existingEx?.[0];
  if (!gExam) {
    const { data } = await admin
      .from("exams")
      .insert({
        school_id: greenfield.id,
        name: "Midterm Assessment 2027",
        class_id: gClass5.id,
        academic_year: "2026-2027",
        start_date: today,
        end_date: today,
        is_published: true,
      })
      .select()
      .single();
    gExam = data;
  }

  await admin.from("exam_marks").upsert(
    [
      {
        school_id: greenfield.id,
        exam_id: gExam.id,
        student_id: maya.id,
        subject_id: gMath.id,
        max_marks: 100,
        marks_obtained: 94,
        entered_by: gTeacherId,
      },
      {
        school_id: greenfield.id,
        exam_id: gExam.id,
        student_id: maya.id,
        subject_id: gSci.id,
        max_marks: 100,
        marks_obtained: 89,
        entered_by: gTeacherId,
      },
    ],
    { onConflict: "school_id,exam_id,student_id,subject_id" }
  );

  const { data: gNotices } = await admin.from("notices").select("id").eq("school_id", greenfield.id);
  if (!gNotices || gNotices.length === 0) {
    await admin.from("notices").insert({
      school_id: greenfield.id,
      title: "Welcome to the 2026-2027 Academic Year",
      body: "Midterm Assessment results for Grade 5 are now published on the Parent Portal.",
      target_audience: "all",
      created_by: gAdminId,
    });
  }

  // 4. School 2 — Oakridge Preparatory School (14-Day Free Trial)
  const { data: oakridge, error: oErr } = await admin
    .from("schools")
    .upsert(
      {
        name: "Oakridge Preparatory School",
        slug: "oakridge-prep",
        email: "admissions@oakridge.edu",
        phone: "+1 555-0299",
        address: "88 Maple Ridge Rd, Denver, CO",
        academic_year: "2026-2027",
        currency: "USD",
        timezone: "America/Denver",
      },
      { onConflict: "slug" }
    )
    .select()
    .single();
  if (oErr) throw oErr;

  await admin.from("subscriptions").upsert(
    {
      school_id: oakridge.id,
      plan_id: growthPlan.id,
      status: "trial",
      start_date: today,
      trial_ends_at: in14Days,
      current_period_end: in14Days,
    },
    { onConflict: "school_id" }
  );

  const oAdminId = await ensureUser({
    email: "admin@oakridge.edu",
    password: "School123!",
    full_name: "Marcus Reid",
    role: "school_admin",
    school_id: oakridge.id,
  });
  const oParentId = await ensureUser({
    email: "parent@oakridge.edu",
    password: "School123!",
    full_name: "Grace Chen",
    role: "parent",
    school_id: oakridge.id,
  });

  const { data: oClass1 } = await admin
    .from("classes")
    .upsert({ school_id: oakridge.id, name: "Grade 1", sort_order: 1 }, { onConflict: "school_id,name" })
    .select()
    .single();

  await admin.from("students").upsert(
    {
      school_id: oakridge.id,
      admission_no: "OAK-2027-001",
      full_name: "Liam Chen",
      gender: "male",
      class_id: oClass1.id,
      guardian_name: "Grace Chen",
      guardian_email: "parent@oakridge.edu",
      parent_profile_id: oParentId,
    },
    { onConflict: "school_id,admission_no" }
  );

  const { data: oNotices } = await admin.from("notices").select("id").eq("school_id", oakridge.id);
  if (!oNotices || oNotices.length === 0) {
    await admin.from("notices").insert({
      school_id: oakridge.id,
      title: "Oakridge Orientation Day",
      body: "Welcome families! Orientation begins Friday at 9:00 AM in the main auditorium.",
      target_audience: "all",
      created_by: oAdminId,
    });
  }

  console.log("\nDemo data seeded successfully!\n");
  console.log("Demo Accounts:");
  console.log("  Platform Owner : owner@growthnest.io   / GrowthNest123!");
  console.log("  School 1 Admin : admin@greenfield.edu  / School123!  (Active Growth Plan)");
  console.log("  School 1 Teach : teacher@greenfield.edu/ School123!  (Assigned to Grade 5)");
  console.log("  School 1 Parent: parent@greenfield.edu / School123!  (Maya Patel)");
  console.log("  School 2 Admin : admin@oakridge.edu    / School123!  (14-Day Free Trial)");
  console.log("  School 2 Parent: parent@oakridge.edu   / School123!  (Liam Chen)");
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
