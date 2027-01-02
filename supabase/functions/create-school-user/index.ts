// Supabase Edge Function: create-school-user
// School Admin ONLY — creates a teacher, parent, or student login scoped strictly
// to the caller's own school_id using the server-side service role key.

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

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });
    const { data: userData, error: userErr } = await callerClient.auth.getUser();
    if (userErr || !userData.user) return json({ error: "Unauthorized" }, 401);

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });

    // 1. Verify caller is an active school_admin
    const { data: callerProfile } = await adminClient
      .from("profiles")
      .select("role, school_id, is_active")
      .eq("id", userData.user.id)
      .single();

    if (!callerProfile || callerProfile.role !== "school_admin" || !callerProfile.school_id || !callerProfile.is_active) {
      return json({ error: "Only an active School Admin can create school user accounts." }, 403);
    }

    // 2. Enforce writable subscription state on the server
    const { data: accessState } = await adminClient.rpc("get_school_access_state", {
      p_school_id: callerProfile.school_id,
    });
    if (!["trial", "active", "grace"].includes(String(accessState))) {
      return json({ error: `School workspace is currently ${accessState}. Account creation is disabled.` }, 403);
    }

    // 3. Validate payload
    const body = await req.json();
    const {
      role,
      full_name,
      email,
      password,
      phone = null,
      staff_id = null,
      student_id = null,
    } = body;

    if (!["teacher", "parent", "student"].includes(role)) {
      return json({ error: "Role must be teacher, parent, or student." }, 400);
    }
    if (!full_name || !email || !password || String(password).length < 8) {
      return json({ error: "Full name, valid email, and password (min 8 chars) are required." }, 400);
    }

    // 4. Create Auth user
    const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
      email: email.trim().toLowerCase(),
      password,
      email_confirm: true,
      user_metadata: { full_name: full_name.trim() },
    });

    if (createErr || !created.user) {
      return json({ error: createErr?.message || "Failed to create auth account." }, 400);
    }

    // 5. Insert profile strictly scoped to caller's school_id
    const { data: profile, error: profErr } = await adminClient
      .from("profiles")
      .insert({
        id: created.user.id,
        school_id: callerProfile.school_id,
        role,
        full_name: full_name.trim(),
        email: email.trim().toLowerCase(),
        phone,
      })
      .select()
      .single();

    if (profErr) {
      await adminClient.auth.admin.deleteUser(created.user.id);
      return json({ error: profErr.message }, 400);
    }

    // 6. Optional link to existing staff or student row within the same school
    if (role === "teacher" && staff_id) {
      await adminClient
        .from("staff")
        .update({ profile_id: created.user.id })
        .eq("id", staff_id)
        .eq("school_id", callerProfile.school_id);
    }

    if (role === "parent" && student_id) {
      await adminClient
        .from("students")
        .update({ parent_profile_id: created.user.id })
        .eq("id", student_id)
        .eq("school_id", callerProfile.school_id);
    }

    if (role === "student" && student_id) {
      await adminClient
        .from("students")
        .update({ student_profile_id: created.user.id })
        .eq("id", student_id)
        .eq("school_id", callerProfile.school_id);
    }

    return json({ profile }, 201);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "Unexpected server error" }, 500);
  }
});
