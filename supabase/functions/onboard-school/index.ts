// Supabase Edge Function: onboard-school
// Platform Owner ONLY — creates a school, its initial school_admin auth user + profile,
// and its subscription (14-day free trial or active) using the server-side service role key.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Missing authorization header" }, 401);

    // 1. Verify caller is an authenticated platform_owner
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });
    const { data: userData, error: userErr } = await callerClient.auth.getUser();
    if (userErr || !userData.user) return json({ error: "Unauthorized" }, 401);

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });

    const { data: callerProfile } = await adminClient
      .from("profiles")
      .select("role")
      .eq("id", userData.user.id)
      .single();

    if (callerProfile?.role !== "platform_owner") {
      return json({ error: "Only the Platform Owner can onboard schools." }, 403);
    }

    // 2. Parse & validate payload
    const body = await req.json();
    const {
      school_name,
      slug,
      school_email,
      school_phone,
      address,
      academic_year = "2026-2027",
      currency = "USD",
      timezone = "UTC",
      admin_name,
      admin_email,
      admin_password,
      plan_id,
      start_mode = "trial", // 'trial' | 'active'
      start_date = new Date().toISOString().slice(0, 10),
    } = body;

    if (!school_name || !slug || !admin_name || !admin_email || !admin_password || !plan_id) {
      return json({ error: "Missing required onboarding fields." }, 400);
    }
    if (String(admin_password).length < 8) {
      return json({ error: "Admin password must be at least 8 characters." }, 400);
    }

    const { data: plan, error: planErr } = await adminClient
      .from("plans")
      .select("*")
      .eq("id", plan_id)
      .single();
    if (planErr || !plan) return json({ error: "Selected plan not found." }, 404);

    // 3. Create school
    const { data: school, error: schoolErr } = await adminClient
      .from("schools")
      .insert({
        name: school_name.trim(),
        slug: slug.trim().toLowerCase(),
        email: school_email || null,
        phone: school_phone || null,
        address: address || null,
        academic_year,
        currency,
        timezone,
      })
      .select()
      .single();

    if (schoolErr || !school) {
      return json({ error: schoolErr?.message || "Failed to create school." }, 400);
    }

    // 4. Create initial school_admin auth user
    const { data: authCreated, error: authErr } = await adminClient.auth.admin.createUser({
      email: admin_email.trim().toLowerCase(),
      password: admin_password,
      email_confirm: true,
      user_metadata: { full_name: admin_name.trim() },
    });

    if (authErr || !authCreated.user) {
      await adminClient.from("schools").delete().eq("id", school.id);
      return json({ error: authErr?.message || "Failed to create school admin account." }, 400);
    }

    // 5. Create profile
    const { error: profileErr } = await adminClient.from("profiles").insert({
      id: authCreated.user.id,
      school_id: school.id,
      role: "school_admin",
      full_name: admin_name.trim(),
      email: admin_email.trim().toLowerCase(),
    });

    if (profileErr) {
      await adminClient.auth.admin.deleteUser(authCreated.user.id);
      await adminClient.from("schools").delete().eq("id", school.id);
      return json({ error: profileErr.message }, 400);
    }

    // 6. Create subscription (14-day free trial or full billing cycle)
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

    const { data: subscription, error: subErr } = await adminClient
      .from("subscriptions")
      .insert({
        school_id: school.id,
        plan_id: plan.id,
        status: start_mode === "active" ? "active" : "trial",
        start_date,
        trial_ends_at: start_mode === "trial" ? trialEnds.toISOString() : null,
        current_period_end: periodEnd.toISOString(),
      })
      .select()
      .single();

    if (subErr) {
      await adminClient.auth.admin.deleteUser(authCreated.user.id);
      await adminClient.from("schools").delete().eq("id", school.id);
      return json({ error: subErr.message }, 400);
    }

    return json({ school, subscription, admin_user_id: authCreated.user.id }, 201);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "Unexpected server error" }, 500);
  }
});
