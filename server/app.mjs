import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import cors from "cors";
import express from "express";
import jwt from "jsonwebtoken";
import multer from "multer";
import {
  VALID_MODULES,
  assertSameSchool,
  assertStudentLimit,
  computeAccessState,
  parsePlan,
  syncFeeDueStatus,
} from "./db.mjs";

const uuid = () => crypto.randomUUID();

export function createApp(db, options = {}) {
  const jwtSecret =
    options.jwtSecret || process.env.JWT_SECRET || "growthnest-dev-secret-change-in-production";
  const uploadsRoot = options.uploadsRoot || path.resolve("uploads");
  fs.mkdirSync(path.join(uploadsRoot, "school-logos"), { recursive: true });

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "2mb" }));
  app.use("/uploads", express.static(uploadsRoot));

  // ---------- Helper: Build UserContext ----------
  function buildContext(userId) {
    const user = db
      .prepare(
        "SELECT id, school_id, role, full_name, email, phone, is_active, created_at FROM users WHERE id = ?"
      )
      .get(userId);
    if (!user || !user.is_active) return null;

    const profile = { ...user, is_active: Boolean(user.is_active) };

    if (profile.role === "platform_owner") {
      return {
        profile,
        school: null,
        subscription: null,
        plan: null,
        access_state: "platform",
      };
    }

    const school = db.prepare("SELECT * FROM schools WHERE id = ?").get(profile.school_id) || null;
    const sub =
      db.prepare("SELECT * FROM subscriptions WHERE school_id = ?").get(profile.school_id) || null;
    const planRow = sub
      ? db.prepare("SELECT * FROM plans WHERE id = ?").get(sub.plan_id) || null
      : null;
    const plan = parsePlan(planRow);
    const access_state = computeAccessState(sub);

    return {
      profile,
      school,
      subscription: sub,
      plan,
      access_state,
    };
  }

  // ---------- Helper: Teacher Assignment Check ----------
  function isTeacherAssigned(schoolId, teacherId, classId, sectionId = null, subjectId = null) {
    const rows = db
      .prepare(
        "SELECT class_id, section_id, subject_id FROM teacher_assignments WHERE school_id = ? AND teacher_profile_id = ?"
      )
      .all(schoolId, teacherId);

    return rows.some(
      (ta) =>
        ta.class_id === classId &&
        (!ta.section_id || !sectionId || ta.section_id === sectionId) &&
        (!ta.subject_id || !subjectId || ta.subject_id === subjectId)
    );
  }

  function isOwnStudent(schoolId, userId, studentId) {
    const row = db
      .prepare(
        "SELECT id FROM students WHERE id = ? AND school_id = ? AND (parent_profile_id = ? OR student_profile_id = ?)"
      )
      .get(studentId, schoolId, userId, userId);
    return Boolean(row);
  }

  // ---------- Security Middleware ----------
  function requireAuth(req, res, next) {
    const auth = req.headers.authorization;
    if (!auth || !auth.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Authentication required." });
    }
    const token = auth.slice(7);
    try {
      const decoded = jwt.verify(token, jwtSecret);
      const ctx = buildContext(decoded.sub);
      if (!ctx) return res.status(401).json({ error: "Account not found or inactive." });
      req.ctx = ctx;
      return next();
    } catch {
      return res.status(401).json({ error: "Invalid or expired session. Please sign in again." });
    }
  }

  function requireRole(...roles) {
    return (req, res, next) => {
      if (!roles.includes(req.ctx.profile.role)) {
        return res.status(403).json({ error: "You do not have permission to perform this action." });
      }
      return next();
    };
  }

  function requireSchoolAccess({ write = false, module: mod = null } = {}) {
    return (req, res, next) => {
      const { profile, plan, access_state } = req.ctx;
      if (!profile.school_id) {
        return res.status(403).json({ error: "School workspace required." });
      }
      if (access_state === "suspended") {
        return res
          .status(403)
          .json({ error: "School account is suspended. Please contact GrowthNest." });
      }
      if (write && !["trial", "active", "grace"].includes(access_state)) {
        return res
          .status(403)
          .json({ error: "Workspace is in read-only mode. Renew your subscription to make edits." });
      }
      if (mod && (!plan || !plan.enabled_modules.includes(mod))) {
        return res
          .status(403)
          .json({ error: `The "${mod}" module is not enabled on your current GrowthNest plan.` });
      }
      return next();
    };
  }

  // ---------- Health & Auth Routes ----------
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.post("/api/auth/login", (req, res) => {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }
    const user = db.prepare("SELECT * FROM users WHERE lower(email) = ?").get(email);
    if (!user || !user.is_active || !bcrypt.compareSync(password, user.password_hash)) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const token = jwt.sign({ sub: user.id, role: user.role }, jwtSecret, { expiresIn: "7d" });
    const context = buildContext(user.id);
    return res.json({ token, context });
  });

  app.get("/api/auth/me", requireAuth, (req, res) => {
    return res.json(req.ctx);
  });

  // =========================================================================
  // PLATFORM OWNER ROUTES
  // =========================================================================

  function listSchoolsWithSubs() {
    const schools = db.prepare("SELECT * FROM schools ORDER BY created_at DESC").all();
    const subs = db.prepare("SELECT * FROM subscriptions").all();
    const plans = db.prepare("SELECT * FROM plans").all().map(parsePlan);

    const planMap = new Map(plans.map((p) => [p.id, p]));
    const subMap = new Map(subs.map((s) => [s.school_id, s]));

    return schools.map((sch) => {
      const sub = subMap.get(sch.id) || null;
      return {
        ...sch,
        subscriptions: sub ? { ...sub, plans: planMap.get(sub.plan_id) || null } : null,
      };
    });
  }

  app.get("/api/platform/dashboard", requireAuth, requireRole("platform_owner"), (_req, res) => {
    const schools = listSchoolsWithSubs();
    const payments = db
      .prepare("SELECT id, amount, currency, payment_date FROM platform_payments ORDER BY payment_date ASC")
      .all();
    res.json({ schools, payments });
  });

  app.get("/api/platform/plans", requireAuth, requireRole("platform_owner"), (req, res) => {
    const activeOnly = req.query.active === "true";
    const rows = activeOnly
      ? db.prepare("SELECT * FROM plans WHERE is_active = 1 ORDER BY price ASC").all()
      : db.prepare("SELECT * FROM plans ORDER BY price ASC").all();
    res.json(rows.map(parsePlan));
  });

  app.post("/api/platform/plans", requireAuth, requireRole("platform_owner"), (req, res) => {
    const { name, price, billing_cycle, student_limit, enabled_modules, is_active = true } =
      req.body || {};
    if (!name || !Array.isArray(enabled_modules) || enabled_modules.length === 0) {
      return res.status(400).json({ error: "Plan name and at least one module are required." });
    }
    const cleanModules = enabled_modules.filter((m) => VALID_MODULES.includes(m));
    if (cleanModules.length === 0) {
      return res.status(400).json({ error: "Invalid modules selected." });
    }
    try {
      const planId = uuid();
      db.prepare(
        `INSERT INTO plans (id, name, price, billing_cycle, student_limit, enabled_modules, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        planId,
        String(name).trim(),
        Number(price),
        billing_cycle,
        Number(student_limit),
        JSON.stringify(cleanModules),
        is_active ? 1 : 0
      );
      const created = parsePlan(db.prepare("SELECT * FROM plans WHERE id = ?").get(planId));
      res.status(201).json(created);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.patch("/api/platform/plans/:id", requireAuth, requireRole("platform_owner"), (req, res) => {
    const { name, price, billing_cycle, student_limit, enabled_modules, is_active } = req.body || {};
    const cleanModules = Array.isArray(enabled_modules)
      ? enabled_modules.filter((m) => VALID_MODULES.includes(m))
      : null;
    if (!name || !cleanModules || cleanModules.length === 0) {
      return res.status(400).json({ error: "Plan name and enabled modules are required." });
    }
    try {
      db.prepare(
        `UPDATE plans
         SET name = ?, price = ?, billing_cycle = ?, student_limit = ?, enabled_modules = ?, is_active = ?
         WHERE id = ?`
      ).run(
        String(name).trim(),
        Number(price),
        billing_cycle,
        Number(student_limit),
        JSON.stringify(cleanModules),
        is_active ? 1 : 0,
        req.params.id
      );
      res.json(parsePlan(db.prepare("SELECT * FROM plans WHERE id = ?").get(req.params.id)));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get("/api/platform/schools", requireAuth, requireRole("platform_owner"), (_req, res) => {
    res.json(listSchoolsWithSubs());
  });

  app.post("/api/platform/onboard-school", requireAuth, requireRole("platform_owner"), (req, res) => {
    const {
      school_name,
      slug,
      school_email = null,
      school_phone = null,
      address = null,
      academic_year = "2026-2027",
      currency = "USD",
      timezone = "UTC",
      admin_name,
      admin_email,
      admin_password,
      plan_id,
      start_mode = "trial",
      start_date = new Date().toISOString().slice(0, 10),
    } = req.body || {};

    if (!school_name || !slug || !admin_name || !admin_email || !admin_password || !plan_id) {
      return res.status(400).json({ error: "Missing required onboarding fields." });
    }
    if (String(admin_password).length < 8) {
      return res.status(400).json({ error: "Admin password must be at least 8 characters." });
    }

    const plan = db.prepare("SELECT * FROM plans WHERE id = ?").get(plan_id);
    if (!plan) return res.status(404).json({ error: "Selected plan not found." });

    const schoolId = uuid();
    const adminId = uuid();
    const subId = uuid();
    const startDt = new Date(`${start_date}T00:00:00.000Z`);
    const trialEnds = new Date(startDt.getTime() + 14 * 86400_000);
    const periodEnd = new Date(startDt);
    if (start_mode === "trial") {
      periodEnd.setTime(trialEnds.getTime());
    } else if (plan.billing_cycle === "yearly") {
      periodEnd.setUTCFullYear(periodEnd.getUTCFullYear() + 1);
    } else {
      periodEnd.setUTCMonth(periodEnd.getUTCMonth() + 1);
    }

    try {
      db.exec("BEGIN");
      db.prepare(
        `INSERT INTO schools (id, name, slug, email, phone, address, academic_year, currency, timezone)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        schoolId,
        String(school_name).trim(),
        String(slug).trim().toLowerCase(),
        school_email || null,
        school_phone || null,
        address || null,
        academic_year,
        currency,
        timezone
      );

      db.prepare(
        `INSERT INTO users (id, school_id, role, full_name, email, password_hash, is_active)
         VALUES (?, ?, 'school_admin', ?, ?, ?, 1)`
      ).run(
        adminId,
        schoolId,
        String(admin_name).trim(),
        String(admin_email).trim().toLowerCase(),
        bcrypt.hashSync(String(admin_password), 10)
      );

      db.prepare(
        `INSERT INTO subscriptions (id, school_id, plan_id, status, start_date, trial_ends_at, current_period_end)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        subId,
        schoolId,
        plan.id,
        start_mode === "active" ? "active" : "trial",
        start_date,
        start_mode === "trial" ? trialEnds.toISOString() : null,
        periodEnd.toISOString()
      );
      db.exec("COMMIT");

      res.status(201).json({
        school: db.prepare("SELECT * FROM schools WHERE id = ?").get(schoolId),
        subscription: db.prepare("SELECT * FROM subscriptions WHERE id = ?").get(subId),
        admin_user_id: adminId,
      });
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // ignore
      }
      res.status(400).json({ error: err.message });
    }
  });

  app.patch(
    "/api/platform/subscriptions/:id",
    requireAuth,
    requireRole("platform_owner"),
    (req, res) => {
      const existing = db.prepare("SELECT * FROM subscriptions WHERE id = ?").get(req.params.id);
      if (!existing) return res.status(404).json({ error: "Subscription not found." });

      const plan_id = req.body.plan_id ?? existing.plan_id;
      const status = req.body.status ?? existing.status;
      const current_period_end = req.body.current_period_end ?? existing.current_period_end;
      const trial_ends_at =
        req.body.trial_ends_at !== undefined ? req.body.trial_ends_at : existing.trial_ends_at;
      const suspended_reason =
        req.body.suspended_reason !== undefined
          ? req.body.suspended_reason
          : existing.suspended_reason;

      try {
        db.prepare(
          `UPDATE subscriptions
           SET plan_id = ?, status = ?, current_period_end = ?, trial_ends_at = ?, suspended_reason = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(plan_id, status, current_period_end, trial_ends_at, suspended_reason, req.params.id);

        res.json(db.prepare("SELECT * FROM subscriptions WHERE id = ?").get(req.params.id));
      } catch (err) {
        res.status(400).json({ error: err.message });
      }
    }
  );

  app.get("/api/platform/payments", requireAuth, requireRole("platform_owner"), (_req, res) => {
    const rows = db
      .prepare(
        `SELECT pp.*, s.name AS school_name, s.email AS school_email, s.address AS school_address
         FROM platform_payments pp
         JOIN schools s ON s.id = pp.school_id
         ORDER BY pp.payment_date DESC, pp.created_at DESC`
      )
      .all()
      .map((r) => ({
        ...r,
        schools: { name: r.school_name, email: r.school_email, address: r.school_address },
      }));
    res.json(rows);
  });

  app.post("/api/platform/payments", requireAuth, requireRole("platform_owner"), (req, res) => {
    const {
      school_id,
      amount,
      currency = "USD",
      payment_date,
      payment_method,
      period_start,
      period_end,
      notes = null,
      activate_subscription = true,
    } = req.body || {};

    const sub = db.prepare("SELECT * FROM subscriptions WHERE school_id = ?").get(school_id);
    if (!sub) return res.status(400).json({ error: "Selected school has no subscription." });

    const countRow = db.prepare("SELECT COUNT(*) AS cnt FROM platform_payments").get();
    const invoiceNumber = `GN-INV-${new Date().getFullYear()}-${String(
      Number(countRow?.cnt ?? 0) + 1
    ).padStart(4, "0")}-${Math.floor(100 + Math.random() * 900)}`;
    const payId = uuid();

    try {
      db.exec("BEGIN");
      db.prepare(
        `INSERT INTO platform_payments (id, school_id, subscription_id, invoice_number, amount, currency, payment_date, payment_method, period_start, period_end, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        payId,
        school_id,
        sub.id,
        invoiceNumber,
        Number(amount),
        currency,
        payment_date,
        payment_method,
        period_start,
        period_end,
        notes || null
      );

      if (activate_subscription) {
        db.prepare(
          `UPDATE subscriptions
           SET status = 'active', current_period_end = ?, suspended_reason = NULL, updated_at = datetime('now')
           WHERE id = ?`
        ).run(new Date(`${period_end}T23:59:59.000Z`).toISOString(), sub.id);
      }
      db.exec("COMMIT");
      res.status(201).json(db.prepare("SELECT * FROM platform_payments WHERE id = ?").get(payId));
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // ignore
      }
      res.status(400).json({ error: err.message });
    }
  });

  // =========================================================================
  // SCHOOL SETTINGS & OVERVIEW
  // =========================================================================

  app.get(
    "/api/school/overview",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess(),
    (req, res) => {
      const schoolId = req.ctx.profile.school_id;
      const mods = req.ctx.plan?.enabled_modules ?? [];

      const studentCount = mods.includes("students")
        ? Number(
            db
              .prepare("SELECT COUNT(*) AS cnt FROM students WHERE school_id = ? AND status = 'active'")
              .get(schoolId)?.cnt ?? 0
          )
        : 0;
      const staffCount = mods.includes("staff")
        ? Number(
            db
              .prepare("SELECT COUNT(*) AS cnt FROM staff WHERE school_id = ? AND status = 'active'")
              .get(schoolId)?.cnt ?? 0
          )
        : 0;
      const classCount = mods.includes("academics")
        ? Number(
            db.prepare("SELECT COUNT(*) AS cnt FROM classes WHERE school_id = ?").get(schoolId)
              ?.cnt ?? 0
          )
        : 0;
      const unpaidTotal = mods.includes("fees")
        ? Number(
            db
              .prepare(
                "SELECT COALESCE(SUM(amount_due), 0) AS total FROM fee_dues WHERE school_id = ? AND status <> 'paid'"
              )
              .get(schoolId)?.total ?? 0
          )
        : 0;
      const notices = mods.includes("notices")
        ? db
            .prepare(
              "SELECT id, title, published_at, target_audience FROM notices WHERE school_id = ? ORDER BY published_at DESC LIMIT 5"
            )
            .all(schoolId)
        : [];

      res.json({ studentCount, staffCount, classCount, unpaidTotal, notices });
    }
  );

  app.patch(
    "/api/school/settings",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess({ write: true }),
    (req, res) => {
      const schoolId = req.ctx.profile.school_id;
      const { name, email, phone, address, academic_year, currency, timezone, logo_url } =
        req.body || {};
      if (!name || !academic_year || !currency || !timezone) {
        return res.status(400).json({ error: "Name, academic year, currency, and time zone are required." });
      }
      db.prepare(
        `UPDATE schools
         SET name = ?, email = ?, phone = ?, address = ?, academic_year = ?, currency = ?, timezone = ?, logo_url = ?
         WHERE id = ?`
      ).run(
        String(name).trim(),
        email || null,
        phone || null,
        address || null,
        String(academic_year).trim(),
        String(currency).trim().toUpperCase(),
        String(timezone).trim(),
        logo_url || null,
        schoolId
      );
      res.json(db.prepare("SELECT * FROM schools WHERE id = ?").get(schoolId));
    }
  );

  const logoUpload = multer({
    storage: multer.diskStorage({
      destination(req, _file, cb) {
        const dir = path.join(uploadsRoot, "school-logos", req.ctx.profile.school_id);
        fs.mkdirSync(dir, { recursive: true });
        cb(null, dir);
      },
      filename(_req, file, cb) {
        const ext = path.extname(file.originalname || ".png").toLowerCase() || ".png";
        cb(null, `logo-${Date.now()}${ext}`);
      },
    }),
    limits: { fileSize: 2 * 1024 * 1024 },
  });

  app.post(
    "/api/school/logo",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess({ write: true }),
    logoUpload.single("logo"),
    (req, res) => {
      if (!req.file) return res.status(400).json({ error: "No file uploaded." });
      const publicUrl = `/uploads/school-logos/${req.ctx.profile.school_id}/${req.file.filename}`;
      res.json({ logo_url: publicUrl });
    }
  );

  // =========================================================================
  // ACADEMICS: CLASSES, SECTIONS, SUBJECTS
  // =========================================================================

  app.get(
    "/api/school/academics",
    requireAuth,
    requireRole("school_admin", "teacher"),
    requireSchoolAccess(),
    (req, res) => {
      const { school_id: schoolId, role, id: userId } = req.ctx.profile;
      if (role === "school_admin") {
        const classes = db
          .prepare("SELECT * FROM classes WHERE school_id = ? ORDER BY sort_order, name")
          .all(schoolId);
        const sections = db
          .prepare("SELECT * FROM sections WHERE school_id = ? ORDER BY name")
          .all(schoolId);
        const subjects = db
          .prepare("SELECT * FROM subjects WHERE school_id = ? ORDER BY name")
          .all(schoolId);
        return res.json({ classes, sections, subjects });
      }

      // Teacher: strictly scoped to assigned classes/sections/subjects
      const assigns = db
        .prepare("SELECT * FROM teacher_assignments WHERE school_id = ? AND teacher_profile_id = ?")
        .all(schoolId, userId);

      const allClasses = db
        .prepare("SELECT * FROM classes WHERE school_id = ? ORDER BY sort_order, name")
        .all(schoolId);
      const allSections = db
        .prepare("SELECT * FROM sections WHERE school_id = ? ORDER BY name")
        .all(schoolId);
      const allSubjects = db
        .prepare("SELECT * FROM subjects WHERE school_id = ? ORDER BY name")
        .all(schoolId);

      const classes = allClasses.filter((c) => assigns.some((a) => a.class_id === c.id));
      const sections = allSections.filter((s) =>
        assigns.some((a) => a.class_id === s.class_id && (!a.section_id || a.section_id === s.id))
      );
      const subjects = allSubjects.filter((s) =>
        assigns.some((a) => a.class_id === s.class_id && (!a.subject_id || a.subject_id === s.id))
      );
      return res.json({ classes, sections, subjects });
    }
  );

  app.post(
    "/api/school/classes",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess({ write: true, module: "academics" }),
    (req, res) => {
      const schoolId = req.ctx.profile.school_id;
      const { name, sort_order = 0 } = req.body || {};
      if (!name) return res.status(400).json({ error: "Class name is required." });
      try {
        const newId = uuid();
        db.prepare("INSERT INTO classes (id, school_id, name, sort_order) VALUES (?, ?, ?, ?)").run(
          newId,
          schoolId,
          String(name).trim(),
          Number(sort_order)
        );
        res.status(201).json(db.prepare("SELECT * FROM classes WHERE id = ?").get(newId));
      } catch (err) {
        res.status(400).json({ error: err.message });
      }
    }
  );

  app.delete(
    "/api/school/classes/:id",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess({ write: true, module: "academics" }),
    (req, res) => {
      const info = db
        .prepare("DELETE FROM classes WHERE id = ? AND school_id = ?")
        .run(req.params.id, req.ctx.profile.school_id);
      if (info.changes === 0) return res.status(404).json({ error: "Class not found." });
      res.json({ deleted: true });
    }
  );

  app.post(
    "/api/school/sections",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess({ write: true, module: "academics" }),
    (req, res) => {
      const schoolId = req.ctx.profile.school_id;
      const { class_id, name } = req.body || {};
      if (!class_id || !name) return res.status(400).json({ error: "Class and section name required." });
      if (!assertSameSchool(db, "classes", class_id, schoolId)) {
        return res.status(403).json({ error: "Class does not belong to your school." });
      }
      try {
        const newId = uuid();
        db.prepare(
          "INSERT INTO sections (id, school_id, class_id, name) VALUES (?, ?, ?, ?)"
        ).run(newId, schoolId, class_id, String(name).trim());
        res.status(201).json(db.prepare("SELECT * FROM sections WHERE id = ?").get(newId));
      } catch (err) {
        res.status(400).json({ error: err.message });
      }
    }
  );

  app.delete(
    "/api/school/sections/:id",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess({ write: true, module: "academics" }),
    (req, res) => {
      const info = db
        .prepare("DELETE FROM sections WHERE id = ? AND school_id = ?")
        .run(req.params.id, req.ctx.profile.school_id);
      if (info.changes === 0) return res.status(404).json({ error: "Section not found." });
      res.json({ deleted: true });
    }
  );

  app.post(
    "/api/school/subjects",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess({ write: true, module: "academics" }),
    (req, res) => {
      const schoolId = req.ctx.profile.school_id;
      const { class_id, name, code = null } = req.body || {};
      if (!class_id || !name) return res.status(400).json({ error: "Class and subject name required." });
      if (!assertSameSchool(db, "classes", class_id, schoolId)) {
        return res.status(403).json({ error: "Class does not belong to your school." });
      }
      try {
        const newId = uuid();
        db.prepare(
          "INSERT INTO subjects (id, school_id, class_id, name, code) VALUES (?, ?, ?, ?, ?)"
        ).run(newId, schoolId, class_id, String(name).trim(), code ? String(code).trim() : null);
        res.status(201).json(db.prepare("SELECT * FROM subjects WHERE id = ?").get(newId));
      } catch (err) {
        res.status(400).json({ error: err.message });
      }
    }
  );

  app.delete(
    "/api/school/subjects/:id",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess({ write: true, module: "academics" }),
    (req, res) => {
      const info = db
        .prepare("DELETE FROM subjects WHERE id = ? AND school_id = ?")
        .run(req.params.id, req.ctx.profile.school_id);
      if (info.changes === 0) return res.status(404).json({ error: "Subject not found." });
      res.json({ deleted: true });
    }
  );

  // =========================================================================
  // STAFF, USER PROVISIONING & TEACHER ASSIGNMENTS
  // =========================================================================

  app.get(
    "/api/school/staff",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess({ module: "staff" }),
    (req, res) => {
      const schoolId = req.ctx.profile.school_id;
      const staff = db
        .prepare("SELECT * FROM staff WHERE school_id = ? ORDER BY full_name")
        .all(schoolId);
      const classes = db
        .prepare("SELECT id, name FROM classes WHERE school_id = ? ORDER BY sort_order, name")
        .all(schoolId);
      const sections = db
        .prepare("SELECT id, class_id, name FROM sections WHERE school_id = ? ORDER BY name")
        .all(schoolId);
      const subjects = db
        .prepare("SELECT id, class_id, name FROM subjects WHERE school_id = ? ORDER BY name")
        .all(schoolId);
      const assignments = db
        .prepare("SELECT * FROM teacher_assignments WHERE school_id = ?")
        .all(schoolId);
      res.json({ staff, classes, sections, subjects, assignments });
    }
  );

  app.post(
    "/api/school/staff",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess({ write: true, module: "staff" }),
    (req, res) => {
      const schoolId = req.ctx.profile.school_id;
      const { full_name, employee_code = null, email = null, phone = null, designation = "Teacher", joining_date = null } =
        req.body || {};
      if (!full_name) return res.status(400).json({ error: "Staff full name is required." });
      const newId = uuid();
      db.prepare(
        `INSERT INTO staff (id, school_id, employee_code, full_name, email, phone, designation, joining_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(newId, schoolId, employee_code || null, String(full_name).trim(), email || null, phone || null, designation, joining_date || null);
      res.status(201).json(db.prepare("SELECT * FROM staff WHERE id = ?").get(newId));
    }
  );

  // Server-side user provisioning scoped strictly to caller's school_id
  app.post(
    "/api/school/users",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess({ write: true }),
    (req, res) => {
      const schoolId = req.ctx.profile.school_id;
      const { role, full_name, email, password, phone = null, staff_id = null, student_id = null } =
        req.body || {};

      if (!["teacher", "parent", "student"].includes(role)) {
        return res.status(400).json({ error: "Role must be teacher, parent, or student." });
      }
      if (!full_name || !email || !password || String(password).length < 8) {
        return res.status(400).json({ error: "Full name, email, and password (min 8 chars) are required." });
      }
      if (staff_id && !assertSameSchool(db, "staff", staff_id, schoolId)) {
        return res.status(403).json({ error: "Staff record does not belong to your school." });
      }
      if (student_id && !assertSameSchool(db, "students", student_id, schoolId)) {
        return res.status(403).json({ error: "Student record does not belong to your school." });
      }

      const userId = uuid();
      try {
        db.exec("BEGIN");
        db.prepare(
          `INSERT INTO users (id, school_id, role, full_name, email, password_hash, phone, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
        ).run(
          userId,
          schoolId,
          role,
          String(full_name).trim(),
          String(email).trim().toLowerCase(),
          bcrypt.hashSync(String(password), 10),
          phone || null
        );

        if (role === "teacher" && staff_id) {
          db.prepare("UPDATE staff SET profile_id = ? WHERE id = ? AND school_id = ?").run(
            userId,
            staff_id,
            schoolId
          );
        }
        if (role === "parent" && student_id) {
          db.prepare("UPDATE students SET parent_profile_id = ? WHERE id = ? AND school_id = ?").run(
            userId,
            student_id,
            schoolId
          );
        }
        if (role === "student" && student_id) {
          db.prepare("UPDATE students SET student_profile_id = ? WHERE id = ? AND school_id = ?").run(
            userId,
            student_id,
            schoolId
          );
        }
        db.exec("COMMIT");
        res.status(201).json({ id: userId, role, email: String(email).trim().toLowerCase() });
      } catch (err) {
        try {
          db.exec("ROLLBACK");
        } catch {
          // ignore
        }
        res.status(400).json({ error: err.message });
      }
    }
  );

  app.get(
    "/api/school/teacher-assignments",
    requireAuth,
    requireRole("school_admin", "teacher"),
    requireSchoolAccess(),
    (req, res) => {
      const { school_id: schoolId, role, id: userId } = req.ctx.profile;
      const sql = `
        SELECT ta.id, ta.teacher_profile_id, ta.class_id, ta.section_id, ta.subject_id,
               c.name AS class_name, sec.name AS section_name, sub.name AS subject_name
        FROM teacher_assignments ta
        JOIN classes c ON c.id = ta.class_id
        LEFT JOIN sections sec ON sec.id = ta.section_id
        LEFT JOIN subjects sub ON sub.id = ta.subject_id
        WHERE ta.school_id = ? ${role === "teacher" ? "AND ta.teacher_profile_id = ?" : ""}
        ORDER BY c.sort_order, c.name
      `;
      const rows = (role === "teacher"
        ? db.prepare(sql).all(schoolId, userId)
        : db.prepare(sql).all(schoolId)
      ).map((r) => ({
        id: r.id,
        teacher_profile_id: r.teacher_profile_id,
        class_id: r.class_id,
        section_id: r.section_id,
        subject_id: r.subject_id,
        classes: { id: r.class_id, name: r.class_name },
        sections: r.section_id ? { id: r.section_id, name: r.section_name } : null,
        subjects: r.subject_id ? { id: r.subject_id, name: r.subject_name } : null,
      }));
      res.json(rows);
    }
  );

  app.post(
    "/api/school/teacher-assignments",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess({ write: true, module: "staff" }),
    (req, res) => {
      const schoolId = req.ctx.profile.school_id;
      const { teacher_profile_id, class_id, section_id = null, subject_id = null } = req.body || {};
      if (!teacher_profile_id || !class_id) {
        return res.status(400).json({ error: "Teacher and class are required." });
      }
      if (
        !assertSameSchool(db, "users", teacher_profile_id, schoolId) ||
        !assertSameSchool(db, "classes", class_id, schoolId) ||
        (section_id && !assertSameSchool(db, "sections", section_id, schoolId)) ||
        (subject_id && !assertSameSchool(db, "subjects", subject_id, schoolId))
      ) {
        return res.status(403).json({ error: "Referenced records must belong to your school." });
      }
      const newId = uuid();
      db.prepare(
        `INSERT INTO teacher_assignments (id, school_id, teacher_profile_id, class_id, section_id, subject_id)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(newId, schoolId, teacher_profile_id, class_id, section_id || null, subject_id || null);
      res.status(201).json({ id: newId });
    }
  );

  app.delete(
    "/api/school/teacher-assignments/:id",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess({ write: true, module: "staff" }),
    (req, res) => {
      db.prepare("DELETE FROM teacher_assignments WHERE id = ? AND school_id = ?").run(
        req.params.id,
        req.ctx.profile.school_id
      );
      res.json({ deleted: true });
    }
  );

  // =========================================================================
  // STUDENTS & CSV IMPORT (with server-side student_limit)
  // =========================================================================

  app.get(
    "/api/school/students",
    requireAuth,
    requireRole("school_admin", "teacher"),
    requireSchoolAccess({ module: "students" }),
    (req, res) => {
      const { school_id: schoolId, role, id: userId } = req.ctx.profile;
      const allStudents = db
        .prepare("SELECT * FROM students WHERE school_id = ? ORDER BY created_at DESC")
        .all(schoolId);

      if (role === "school_admin") {
        const classes = db
          .prepare("SELECT id, name FROM classes WHERE school_id = ? ORDER BY sort_order, name")
          .all(schoolId);
        const sections = db
          .prepare("SELECT id, class_id, name FROM sections WHERE school_id = ? ORDER BY name")
          .all(schoolId);
        return res.json({ students: allStudents, classes, sections });
      }

      // Teacher: assigned classes only
      const scoped = allStudents.filter(
        (st) => st.class_id && isTeacherAssigned(schoolId, userId, st.class_id, st.section_id)
      );
      return res.json({ students: scoped });
    }
  );

  app.post(
    "/api/school/students",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess({ write: true, module: "students" }),
    (req, res) => {
      const schoolId = req.ctx.profile.school_id;
      const {
        admission_no,
        full_name,
        gender = null,
        date_of_birth = null,
        class_id = null,
        section_id = null,
        guardian_name = null,
        guardian_phone = null,
        guardian_email = null,
      } = req.body || {};

      if (!admission_no || !full_name) {
        return res.status(400).json({ error: "Admission number and full name are required." });
      }
      if (class_id && !assertSameSchool(db, "classes", class_id, schoolId)) {
        return res.status(403).json({ error: "Class does not belong to your school." });
      }
      if (section_id && !assertSameSchool(db, "sections", section_id, schoolId)) {
        return res.status(403).json({ error: "Section does not belong to your school." });
      }

      const limitCheck = assertStudentLimit(db, schoolId, 1);
      if (!limitCheck.ok) return res.status(400).json({ error: limitCheck.message });

      try {
        const newId = uuid();
        db.prepare(
          `INSERT INTO students (id, school_id, admission_no, full_name, gender, date_of_birth, class_id, section_id, guardian_name, guardian_phone, guardian_email)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          newId,
          schoolId,
          String(admission_no).trim(),
          String(full_name).trim(),
          gender || null,
          date_of_birth || null,
          class_id || null,
          section_id || null,
          guardian_name || null,
          guardian_phone || null,
          guardian_email || null
        );
        res.status(201).json(db.prepare("SELECT * FROM students WHERE id = ?").get(newId));
      } catch (err) {
        res.status(400).json({ error: err.message });
      }
    }
  );

  app.post(
    "/api/school/students/import",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess({ write: true, module: "students" }),
    (req, res) => {
      const schoolId = req.ctx.profile.school_id;
      const rows = Array.isArray(req.body?.students) ? req.body.students : [];
      if (rows.length === 0) return res.status(400).json({ error: "No student rows provided." });

      const limitCheck = assertStudentLimit(db, schoolId, rows.length);
      if (!limitCheck.ok) return res.status(400).json({ error: limitCheck.message });

      const stmt = db.prepare(
        `INSERT INTO students (id, school_id, admission_no, full_name, gender, date_of_birth, class_id, section_id, guardian_name, guardian_phone, guardian_email)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      try {
        db.exec("BEGIN");
        for (const r of rows) {
          if (r.class_id && !assertSameSchool(db, "classes", r.class_id, schoolId)) {
            throw new Error("Class does not belong to your school.");
          }
          if (r.section_id && !assertSameSchool(db, "sections", r.section_id, schoolId)) {
            throw new Error("Section does not belong to your school.");
          }
          stmt.run(
            uuid(),
            schoolId,
            String(r.admission_no).trim(),
            String(r.full_name).trim(),
            r.gender || null,
            r.date_of_birth || null,
            r.class_id || null,
            r.section_id || null,
            r.guardian_name || null,
            r.guardian_phone || null,
            r.guardian_email || null
          );
        }
        db.exec("COMMIT");
        res.status(201).json({ imported: rows.length });
      } catch (err) {
        try {
          db.exec("ROLLBACK");
        } catch {
          // ignore
        }
        res.status(400).json({ error: err.message });
      }
    }
  );

  app.patch(
    "/api/school/students/:id",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess({ write: true, module: "students" }),
    (req, res) => {
      const schoolId = req.ctx.profile.school_id;
      const existing = db
        .prepare("SELECT * FROM students WHERE id = ? AND school_id = ?")
        .get(req.params.id, schoolId);
      if (!existing) return res.status(404).json({ error: "Student not found." });

      const class_id = req.body.class_id !== undefined ? req.body.class_id : existing.class_id;
      if (class_id && !assertSameSchool(db, "classes", class_id, schoolId)) {
        return res.status(403).json({ error: "Class does not belong to your school." });
      }
      const full_name = req.body.full_name ?? existing.full_name;
      const status = req.body.status ?? existing.status;
      if (status === "active" && existing.status !== "active") {
        const check = assertStudentLimit(db, schoolId, 1);
        if (!check.ok) return res.status(400).json({ error: check.message });
      }

      db.prepare(
        "UPDATE students SET full_name = ?, class_id = ?, status = ? WHERE id = ? AND school_id = ?"
      ).run(full_name, class_id, status, req.params.id, schoolId);
      res.json(db.prepare("SELECT * FROM students WHERE id = ?").get(req.params.id));
    }
  );

  app.delete(
    "/api/school/students/:id",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess({ write: true, module: "students" }),
    (req, res) => {
      const info = db
        .prepare("DELETE FROM students WHERE id = ? AND school_id = ?")
        .run(req.params.id, req.ctx.profile.school_id);
      if (info.changes === 0) return res.status(404).json({ error: "Student not found." });
      res.json({ deleted: true });
    }
  );

  // =========================================================================
  // ATTENDANCE (Admin & Assigned Teacher)
  // =========================================================================

  app.get(
    "/api/school/attendance",
    requireAuth,
    requireRole("school_admin", "teacher"),
    requireSchoolAccess({ module: "attendance" }),
    (req, res) => {
      const { school_id: schoolId, role, id: userId } = req.ctx.profile;
      const classId = String(req.query.class_id || "");
      const sectionId = String(req.query.section_id || "") || null;
      const date = String(req.query.date || new Date().toISOString().slice(0, 10));

      if (!classId || !assertSameSchool(db, "classes", classId, schoolId)) {
        return res.status(403).json({ error: "Invalid class for your school." });
      }
      if (role === "teacher" && !isTeacherAssigned(schoolId, userId, classId, sectionId)) {
        return res.status(403).json({ error: "You are not assigned to this class." });
      }

      let students = sectionId
        ? db
            .prepare(
              "SELECT id, admission_no, full_name, class_id, section_id FROM students WHERE school_id = ? AND status = 'active' AND class_id = ? AND section_id = ? ORDER BY full_name"
            )
            .all(schoolId, classId, sectionId)
        : db
            .prepare(
              "SELECT id, admission_no, full_name, class_id, section_id FROM students WHERE school_id = ? AND status = 'active' AND class_id = ? ORDER BY full_name"
            )
            .all(schoolId, classId);

      if (role === "teacher") {
        students = students.filter((s) => isTeacherAssigned(schoolId, userId, s.class_id, s.section_id));
      }

      const records = db
        .prepare("SELECT student_id, status, remarks FROM attendance WHERE school_id = ? AND class_id = ? AND date = ?")
        .all(schoolId, classId, date);

      res.json({ students, records });
    }
  );

  app.post(
    "/api/school/attendance",
    requireAuth,
    requireRole("school_admin", "teacher"),
    requireSchoolAccess({ write: true, module: "attendance" }),
    (req, res) => {
      const { school_id: schoolId, role, id: userId } = req.ctx.profile;
      const { class_id, date, entries } = req.body || {};
      if (!class_id || !date || !Array.isArray(entries)) {
        return res.status(400).json({ error: "class_id, date, and entries are required." });
      }
      if (!assertSameSchool(db, "classes", class_id, schoolId)) {
        return res.status(403).json({ error: "Class does not belong to your school." });
      }
      if (role === "teacher" && !isTeacherAssigned(schoolId, userId, class_id)) {
        return res.status(403).json({ error: "You are not assigned to this class." });
      }

      const upsert = db.prepare(`
        INSERT INTO attendance (id, school_id, student_id, class_id, section_id, date, status, remarks, marked_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(school_id, student_id, date)
        DO UPDATE SET status = excluded.status, remarks = excluded.remarks, marked_by = excluded.marked_by
      `);

      try {
        db.exec("BEGIN");
        for (const e of entries) {
          const st = db
            .prepare("SELECT id, class_id, section_id FROM students WHERE id = ? AND school_id = ?")
            .get(e.student_id, schoolId);
          if (!st || st.class_id !== class_id) {
            throw new Error("Student does not belong to this class/school.");
          }
          if (role === "teacher" && !isTeacherAssigned(schoolId, userId, st.class_id, st.section_id)) {
            throw new Error("You are not assigned to this student's section.");
          }
          upsert.run(
            uuid(),
            schoolId,
            st.id,
            class_id,
            st.section_id || null,
            date,
            e.status,
            e.remarks || null,
            userId
          );
        }
        db.exec("COMMIT");
        res.json({ saved: entries.length });
      } catch (err) {
        try {
          db.exec("ROLLBACK");
        } catch {
          // ignore
        }
        res.status(403).json({ error: err.message });
      }
    }
  );

  // =========================================================================
  // FEES & RECEIPTS (School Admin)
  // =========================================================================

  app.get(
    "/api/school/fees",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess({ module: "fees" }),
    (req, res) => {
      const schoolId = req.ctx.profile.school_id;
      const classes = db
        .prepare("SELECT id, name FROM classes WHERE school_id = ? ORDER BY sort_order, name")
        .all(schoolId);
      const structures = db
        .prepare("SELECT * FROM fee_structures WHERE school_id = ? ORDER BY due_date DESC")
        .all(schoolId);
      const dues = db
        .prepare(
          `SELECT fd.*, s.full_name AS student_name, s.admission_no, fs.name AS structure_name
           FROM fee_dues fd
           JOIN students s ON s.id = fd.student_id
           JOIN fee_structures fs ON fs.id = fd.fee_structure_id
           WHERE fd.school_id = ?
           ORDER BY fd.due_date ASC`
        )
        .all(schoolId)
        .map((r) => ({
          ...r,
          students: { full_name: r.student_name, admission_no: r.admission_no },
          fee_structures: { name: r.structure_name },
        }));
      const payments = db
        .prepare(
          `SELECT fp.*, s.full_name AS student_name, s.admission_no, fs.name AS structure_name
           FROM fee_payments fp
           JOIN students s ON s.id = fp.student_id
           JOIN fee_dues fd ON fd.id = fp.fee_due_id
           JOIN fee_structures fs ON fs.id = fd.fee_structure_id
           WHERE fp.school_id = ?
           ORDER BY fp.payment_date DESC, fp.created_at DESC`
        )
        .all(schoolId)
        .map((r) => ({
          ...r,
          students: { full_name: r.student_name, admission_no: r.admission_no },
          fee_dues: { fee_structures: { name: r.structure_name } },
        }));
      res.json({ classes, structures, dues, payments });
    }
  );

  app.post(
    "/api/school/fee-structures",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess({ write: true, module: "fees" }),
    (req, res) => {
      const schoolId = req.ctx.profile.school_id;
      const { class_id, name, amount, due_date, academic_year } = req.body || {};
      if (!class_id || !name || !due_date) {
        return res.status(400).json({ error: "Class, title, and due date are required." });
      }
      if (!assertSameSchool(db, "classes", class_id, schoolId)) {
        return res.status(403).json({ error: "Class does not belong to your school." });
      }
      const newId = uuid();
      db.prepare(
        `INSERT INTO fee_structures (id, school_id, class_id, name, amount, due_date, academic_year)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(newId, schoolId, class_id, String(name).trim(), Number(amount), due_date, academic_year);
      res.status(201).json({ id: newId });
    }
  );

  app.post(
    "/api/school/fee-structures/:id/assign",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess({ write: true, module: "fees" }),
    (req, res) => {
      const schoolId = req.ctx.profile.school_id;
      const fsRow = db
        .prepare("SELECT * FROM fee_structures WHERE id = ? AND school_id = ?")
        .get(req.params.id, schoolId);
      if (!fsRow) return res.status(404).json({ error: "Fee structure not found." });

      const students = db
        .prepare("SELECT id FROM students WHERE school_id = ? AND class_id = ? AND status = 'active'")
        .all(schoolId, fsRow.class_id);

      const ins = db.prepare(
        `INSERT OR IGNORE INTO fee_dues (id, school_id, student_id, fee_structure_id, amount_due, due_date, status)
         VALUES (?, ?, ?, ?, ?, ?, 'unpaid')`
      );
      for (const st of students) {
        ins.run(uuid(), schoolId, st.id, fsRow.id, fsRow.amount, fsRow.due_date);
      }
      res.json({ assigned: students.length });
    }
  );

  app.post(
    "/api/school/fee-payments",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess({ write: true, module: "fees" }),
    (req, res) => {
      const schoolId = req.ctx.profile.school_id;
      const { fee_due_id, amount_paid, payment_date, payment_method, notes = null } = req.body || {};
      const due = db
        .prepare("SELECT * FROM fee_dues WHERE id = ? AND school_id = ?")
        .get(fee_due_id, schoolId);
      if (!due) return res.status(404).json({ error: "Fee due not found in your school." });

      const cnt = db
        .prepare("SELECT COUNT(*) AS cnt FROM fee_payments WHERE school_id = ?")
        .get(schoolId);
      const receiptNo = `RCP-${new Date().getFullYear()}-${String(Number(cnt?.cnt ?? 0) + 1).padStart(
        4,
        "0"
      )}-${Math.floor(100 + Math.random() * 900)}`;

      const payId = uuid();
      db.prepare(
        `INSERT INTO fee_payments (id, school_id, fee_due_id, student_id, receipt_number, amount_paid, payment_date, payment_method, notes, recorded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        payId,
        schoolId,
        due.id,
        due.student_id,
        receiptNo,
        Number(amount_paid),
        payment_date,
        payment_method,
        notes || null,
        req.ctx.profile.id
      );
      syncFeeDueStatus(db, due.id);
      res.status(201).json({ id: payId, receipt_number: receiptNo });
    }
  );

  // =========================================================================
  // EXAMS & MARKS (Admin & Assigned Teacher)
  // =========================================================================

  app.get(
    "/api/school/exams",
    requireAuth,
    requireRole("school_admin", "teacher"),
    requireSchoolAccess({ module: "exams" }),
    (req, res) => {
      const { school_id: schoolId, role, id: userId } = req.ctx.profile;
      let exams = db
        .prepare("SELECT * FROM exams WHERE school_id = ? ORDER BY created_at DESC")
        .all(schoolId)
        .map((e) => ({ ...e, is_published: Boolean(e.is_published) }));

      let classes = db
        .prepare("SELECT id, name FROM classes WHERE school_id = ? ORDER BY sort_order, name")
        .all(schoolId);
      let subjects = db
        .prepare("SELECT id, class_id, name FROM subjects WHERE school_id = ? ORDER BY name")
        .all(schoolId);

      if (role === "teacher") {
        exams = exams.filter((e) => isTeacherAssigned(schoolId, userId, e.class_id));
        classes = classes.filter((c) => isTeacherAssigned(schoolId, userId, c.id));
        subjects = subjects.filter((s) => isTeacherAssigned(schoolId, userId, s.class_id, null, s.id));
      }
      res.json({ exams, classes, subjects });
    }
  );

  app.post(
    "/api/school/exams",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess({ write: true, module: "exams" }),
    (req, res) => {
      const schoolId = req.ctx.profile.school_id;
      const { name, class_id, academic_year, start_date = null, end_date = null } = req.body || {};
      if (!name || !class_id) return res.status(400).json({ error: "Exam name and class required." });
      if (!assertSameSchool(db, "classes", class_id, schoolId)) {
        return res.status(403).json({ error: "Class does not belong to your school." });
      }
      const newId = uuid();
      db.prepare(
        `INSERT INTO exams (id, school_id, name, class_id, academic_year, start_date, end_date, is_published)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0)`
      ).run(newId, schoolId, String(name).trim(), class_id, academic_year, start_date || null, end_date || null);
      res.status(201).json({ id: newId });
    }
  );

  app.patch(
    "/api/school/exams/:id",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess({ write: true, module: "exams" }),
    (req, res) => {
      const schoolId = req.ctx.profile.school_id;
      const info = db
        .prepare("UPDATE exams SET is_published = ? WHERE id = ? AND school_id = ?")
        .run(req.body?.is_published ? 1 : 0, req.params.id, schoolId);
      if (info.changes === 0) return res.status(404).json({ error: "Exam not found." });
      res.json({ updated: true });
    }
  );

  app.get(
    "/api/school/exam-marks/:examId",
    requireAuth,
    requireRole("school_admin", "teacher"),
    requireSchoolAccess({ module: "exams" }),
    (req, res) => {
      const { school_id: schoolId, role, id: userId } = req.ctx.profile;
      const exam = db
        .prepare("SELECT * FROM exams WHERE id = ? AND school_id = ?")
        .get(req.params.examId, schoolId);
      if (!exam) return res.status(404).json({ error: "Exam not found." });
      if (role === "teacher" && !isTeacherAssigned(schoolId, userId, exam.class_id)) {
        return res.status(403).json({ error: "Not assigned to this exam's class." });
      }

      let students = db
        .prepare(
          "SELECT id, admission_no, full_name, class_id, section_id FROM students WHERE school_id = ? AND class_id = ? AND status = 'active' ORDER BY full_name"
        )
        .all(schoolId, exam.class_id);
      if (role === "teacher") {
        students = students.filter((s) => isTeacherAssigned(schoolId, userId, s.class_id, s.section_id));
      }

      let marks = db
        .prepare("SELECT * FROM exam_marks WHERE school_id = ? AND exam_id = ?")
        .all(schoolId, exam.id);
      if (role === "teacher") {
        marks = marks.filter((m) =>
          isTeacherAssigned(schoolId, userId, exam.class_id, null, m.subject_id)
        );
      }

      res.json({ students, marks });
    }
  );

  app.post(
    "/api/school/exam-marks",
    requireAuth,
    requireRole("school_admin", "teacher"),
    requireSchoolAccess({ write: true, module: "exams" }),
    (req, res) => {
      const { school_id: schoolId, role, id: userId } = req.ctx.profile;
      const { exam_id, subject_id, entries } = req.body || {};
      const exam = db
        .prepare("SELECT * FROM exams WHERE id = ? AND school_id = ?")
        .get(exam_id, schoolId);
      if (!exam) return res.status(404).json({ error: "Exam not found." });
      if (!assertSameSchool(db, "subjects", subject_id, schoolId)) {
        return res.status(403).json({ error: "Subject does not belong to your school." });
      }
      if (role === "teacher" && !isTeacherAssigned(schoolId, userId, exam.class_id, null, subject_id)) {
        return res.status(403).json({ error: "You are not assigned to this class/subject." });
      }

      const upsert = db.prepare(`
        INSERT INTO exam_marks (id, school_id, exam_id, student_id, subject_id, max_marks, marks_obtained, remarks, entered_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(school_id, exam_id, student_id, subject_id)
        DO UPDATE SET max_marks = excluded.max_marks, marks_obtained = excluded.marks_obtained, remarks = excluded.remarks, entered_by = excluded.entered_by
      `);

      try {
        db.exec("BEGIN");
        for (const e of entries || []) {
          if (!assertSameSchool(db, "students", e.student_id, schoolId)) {
            throw new Error("Student does not belong to your school.");
          }
          upsert.run(
            uuid(),
            schoolId,
            exam.id,
            e.student_id,
            subject_id,
            Number(e.max_marks || 100),
            Number(e.marks_obtained || 0),
            e.remarks || null,
            userId
          );
        }
        db.exec("COMMIT");
        res.json({ saved: (entries || []).length });
      } catch (err) {
        try {
          db.exec("ROLLBACK");
        } catch {
          // ignore
        }
        res.status(400).json({ error: err.message });
      }
    }
  );

  // =========================================================================
  // NOTICES (Admin manages; Teacher & Portal read audience-filtered)
  // =========================================================================

  app.get(
    "/api/school/notices",
    requireAuth,
    requireRole("school_admin", "teacher", "parent", "student"),
    requireSchoolAccess({ module: "notices" }),
    (req, res) => {
      const { school_id: schoolId, role } = req.ctx.profile;
      let rows;
      if (role === "school_admin") {
        rows = db
          .prepare("SELECT * FROM notices WHERE school_id = ? ORDER BY published_at DESC")
          .all(schoolId);
      } else if (role === "teacher") {
        rows = db
          .prepare(
            "SELECT * FROM notices WHERE school_id = ? AND target_audience IN ('all', 'teachers') ORDER BY published_at DESC"
          )
          .all(schoolId);
      } else {
        rows = db
          .prepare(
            "SELECT * FROM notices WHERE school_id = ? AND target_audience IN ('all', 'parents_students') ORDER BY published_at DESC"
          )
          .all(schoolId);
      }
      res.json(rows);
    }
  );

  app.post(
    "/api/school/notices",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess({ write: true, module: "notices" }),
    (req, res) => {
      const schoolId = req.ctx.profile.school_id;
      const { title, body, target_audience = "all" } = req.body || {};
      if (!title || !body) return res.status(400).json({ error: "Title and message are required." });
      const newId = uuid();
      db.prepare(
        "INSERT INTO notices (id, school_id, title, body, target_audience, created_by) VALUES (?, ?, ?, ?, ?, ?)"
      ).run(newId, schoolId, String(title).trim(), String(body).trim(), target_audience, req.ctx.profile.id);
      res.status(201).json(db.prepare("SELECT * FROM notices WHERE id = ?").get(newId));
    }
  );

  app.delete(
    "/api/school/notices/:id",
    requireAuth,
    requireRole("school_admin"),
    requireSchoolAccess({ write: true, module: "notices" }),
    (req, res) => {
      db.prepare("DELETE FROM notices WHERE id = ? AND school_id = ?").run(
        req.params.id,
        req.ctx.profile.school_id
      );
      res.json({ deleted: true });
    }
  );

  // =========================================================================
  // PARENT / STUDENT PORTAL (Read-Only, Own Student(s) Only)
  // =========================================================================

  app.get(
    "/api/portal/students",
    requireAuth,
    requireRole("parent", "student"),
    requireSchoolAccess(),
    (req, res) => {
      const { school_id: schoolId, id: userId } = req.ctx.profile;
      const rows = db
        .prepare(
          `SELECT st.id, st.admission_no, st.full_name, st.class_id,
                  c.name AS class_name, sec.name AS section_name
           FROM students st
           LEFT JOIN classes c ON c.id = st.class_id
           LEFT JOIN sections sec ON sec.id = st.section_id
           WHERE st.school_id = ? AND (st.parent_profile_id = ? OR st.student_profile_id = ?)
           ORDER BY st.full_name`
        )
        .all(schoolId, userId, userId)
        .map((r) => ({
          id: r.id,
          admission_no: r.admission_no,
          full_name: r.full_name,
          class_id: r.class_id,
          classes: r.class_name ? { name: r.class_name } : null,
          sections: r.section_name ? { name: r.section_name } : null,
        }));
      res.json(rows);
    }
  );

  app.get(
    "/api/portal/overview/:studentId",
    requireAuth,
    requireRole("parent", "student"),
    requireSchoolAccess(),
    (req, res) => {
      const { school_id: schoolId, id: userId } = req.ctx.profile;
      const { studentId } = req.params;
      if (!isOwnStudent(schoolId, userId, studentId)) {
        return res.status(403).json({ error: "Access denied to this student record." });
      }
      const st = db.prepare("SELECT class_id FROM students WHERE id = ?").get(studentId);
      const attRows = db
        .prepare("SELECT status FROM attendance WHERE school_id = ? AND student_id = ?")
        .all(schoolId, studentId);
      const present = attRows.filter((r) => r.status === "present" || r.status === "late").length;
      const totalDue = Number(
        db
          .prepare("SELECT COALESCE(SUM(amount_due), 0) AS t FROM fee_dues WHERE school_id = ? AND student_id = ?")
          .get(schoolId, studentId)?.t ?? 0
      );
      const totalPaid = Number(
        db
          .prepare("SELECT COALESCE(SUM(amount_paid), 0) AS t FROM fee_payments WHERE school_id = ? AND student_id = ?")
          .get(schoolId, studentId)?.t ?? 0
      );
      const publishedExams = st?.class_id
        ? Number(
            db
              .prepare(
                "SELECT COUNT(*) AS cnt FROM exams WHERE school_id = ? AND class_id = ? AND is_published = 1"
              )
              .get(schoolId, st.class_id)?.cnt ?? 0
          )
        : 0;

      res.json({
        attendancePct: attRows.length > 0 ? Math.round((present / attRows.length) * 100) : 0,
        totalDays: attRows.length,
        unpaidBalance: Math.max(0, totalDue - totalPaid),
        publishedExams,
      });
    }
  );

  app.get(
    "/api/portal/attendance/:studentId",
    requireAuth,
    requireRole("parent", "student"),
    requireSchoolAccess({ module: "attendance" }),
    (req, res) => {
      const { school_id: schoolId, id: userId } = req.ctx.profile;
      if (!isOwnStudent(schoolId, userId, req.params.studentId)) {
        return res.status(403).json({ error: "Access denied." });
      }
      const rows = db
        .prepare(
          "SELECT id, date, status, remarks FROM attendance WHERE school_id = ? AND student_id = ? ORDER BY date DESC"
        )
        .all(schoolId, req.params.studentId);
      res.json(rows);
    }
  );

  app.get(
    "/api/portal/fees/:studentId",
    requireAuth,
    requireRole("parent", "student"),
    requireSchoolAccess({ module: "fees" }),
    (req, res) => {
      const { school_id: schoolId, id: userId } = req.ctx.profile;
      if (!isOwnStudent(schoolId, userId, req.params.studentId)) {
        return res.status(403).json({ error: "Access denied." });
      }
      const dues = db
        .prepare(
          `SELECT fd.id, fd.amount_due, fd.due_date, fd.status, fs.name AS structure_name
           FROM fee_dues fd
           JOIN fee_structures fs ON fs.id = fd.fee_structure_id
           WHERE fd.school_id = ? AND fd.student_id = ?
           ORDER BY fd.due_date ASC`
        )
        .all(schoolId, req.params.studentId)
        .map((r) => ({ ...r, fee_structures: { name: r.structure_name } }));

      const payments = db
        .prepare(
          `SELECT fp.id, fp.receipt_number, fp.amount_paid, fp.payment_date, fp.payment_method, fs.name AS structure_name
           FROM fee_payments fp
           JOIN fee_dues fd ON fd.id = fp.fee_due_id
           JOIN fee_structures fs ON fs.id = fd.fee_structure_id
           WHERE fp.school_id = ? AND fp.student_id = ?
           ORDER BY fp.payment_date DESC`
        )
        .all(schoolId, req.params.studentId)
        .map((r) => ({ ...r, fee_dues: { fee_structures: { name: r.structure_name } } }));

      res.json({ dues, payments });
    }
  );

  app.get(
    "/api/portal/results/:studentId",
    requireAuth,
    requireRole("parent", "student"),
    requireSchoolAccess({ module: "exams" }),
    (req, res) => {
      const { school_id: schoolId, id: userId } = req.ctx.profile;
      if (!isOwnStudent(schoolId, userId, req.params.studentId)) {
        return res.status(403).json({ error: "Access denied." });
      }
      const st = db.prepare("SELECT class_id FROM students WHERE id = ?").get(req.params.studentId);
      const exams = st?.class_id
        ? db
            .prepare(
              "SELECT id, name, academic_year FROM exams WHERE school_id = ? AND class_id = ? AND is_published = 1 ORDER BY created_at DESC"
            )
            .all(schoolId, st.class_id)
        : [];
      const marks = db
        .prepare(
          `SELECT em.id, em.exam_id, em.max_marks, em.marks_obtained, sub.name AS subject_name
           FROM exam_marks em
           JOIN exams e ON e.id = em.exam_id AND e.is_published = 1
           JOIN subjects sub ON sub.id = em.subject_id
           WHERE em.school_id = ? AND em.student_id = ?`
        )
        .all(schoolId, req.params.studentId)
        .map((r) => ({ ...r, subjects: { name: r.subject_name } }));

      res.json({ exams, marks });
    }
  );

  // ---------- Production Static Frontend Hosting ----------
  const distDir = path.resolve("dist");
  if (options.serveStatic !== false && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.method !== "GET" || req.path.startsWith("/api/") || req.path.startsWith("/uploads/")) {
        return next();
      }
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  return app;
}
