-- ============================================================================
-- School ERP by GrowthNest — Migration 0002: RLS Policies, Helpers & Storage
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Security Helper Functions (SECURITY DEFINER, safe search_path)
-- ----------------------------------------------------------------------------

create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid() and is_active = true;
$$;

create or replace function public.current_user_school_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select school_id from public.profiles where id = auth.uid() and is_active = true;
$$;

create or replace function public.is_platform_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_user_role() = 'platform_owner', false);
$$;

create or replace function public.can_read_school(p_school_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    p_school_id is not null
    and public.current_user_school_id() = p_school_id
    and public.get_school_access_state(p_school_id) <> 'suspended';
$$;

create or replace function public.can_write_school(p_school_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    p_school_id is not null
    and public.current_user_school_id() = p_school_id
    and public.get_school_access_state(p_school_id) in ('trial', 'active', 'grace');
$$;

create or replace function public.has_school_module(p_school_id uuid, p_module text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.subscriptions s
    join public.plans p on p.id = s.plan_id
    where s.school_id = p_school_id
      and p_module = any(p.enabled_modules)
  );
$$;

create or replace function public.is_school_admin(p_school_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.current_user_role() = 'school_admin'
     and public.current_user_school_id() = p_school_id;
$$;

create or replace function public.is_school_teacher(p_school_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.current_user_role() = 'teacher'
     and public.current_user_school_id() = p_school_id;
$$;

create or replace function public.is_teacher_assigned(
  p_school_id uuid,
  p_class_id uuid,
  p_section_id uuid default null,
  p_subject_id uuid default null
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.teacher_assignments ta
    where ta.school_id = p_school_id
      and ta.teacher_profile_id = auth.uid()
      and ta.class_id = p_class_id
      and (ta.section_id is null or p_section_id is null or ta.section_id = p_section_id)
      and (ta.subject_id is null or p_subject_id is null or ta.subject_id = p_subject_id)
  );
$$;

create or replace function public.is_own_student(p_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.students st
    where st.id = p_student_id
      and st.school_id = public.current_user_school_id()
      and (st.student_profile_id = auth.uid() or st.parent_profile_id = auth.uid())
  );
$$;

-- Single RPC used on login to load profile, school, subscription, plan & access state.
-- Intentionally works when a school is suspended so the UI can show the
-- "Contact GrowthNest" screen while every school data table stays blocked by RLS.
create or replace function public.get_my_context()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_profile record;
  v_school record;
  v_sub record;
  v_plan record;
  v_state text;
begin
  select * into v_profile from public.profiles where id = auth.uid();
  if not found then
    return null;
  end if;

  if v_profile.role = 'platform_owner' then
    return jsonb_build_object(
      'profile', to_jsonb(v_profile),
      'school', null,
      'subscription', null,
      'plan', null,
      'access_state', 'platform'
    );
  end if;

  select * into v_school from public.schools where id = v_profile.school_id;
  select * into v_sub from public.subscriptions where school_id = v_profile.school_id;
  if v_sub.plan_id is not null then
    select * into v_plan from public.plans where id = v_sub.plan_id;
  end if;
  v_state := public.get_school_access_state(v_profile.school_id);

  return jsonb_build_object(
    'profile', to_jsonb(v_profile),
    'school', to_jsonb(v_school),
    'subscription', to_jsonb(v_sub),
    'plan', to_jsonb(v_plan),
    'access_state', v_state
  );
end;
$$;

grant execute on function public.get_my_context() to authenticated;

-- ----------------------------------------------------------------------------
-- 2. Enable RLS on Every Table
-- ----------------------------------------------------------------------------

alter table public.plans enable row level security;
alter table public.schools enable row level security;
alter table public.subscriptions enable row level security;
alter table public.platform_payments enable row level security;
alter table public.profiles enable row level security;
alter table public.classes enable row level security;
alter table public.sections enable row level security;
alter table public.subjects enable row level security;
alter table public.staff enable row level security;
alter table public.teacher_assignments enable row level security;
alter table public.students enable row level security;
alter table public.attendance enable row level security;
alter table public.fee_structures enable row level security;
alter table public.fee_dues enable row level security;
alter table public.fee_payments enable row level security;
alter table public.exams enable row level security;
alter table public.exam_marks enable row level security;
alter table public.notices enable row level security;

-- ----------------------------------------------------------------------------
-- 3. Platform & Auth Table Policies
-- ----------------------------------------------------------------------------

-- PLANS
create policy "plans_platform_owner_all" on public.plans
  for all using (public.is_platform_owner()) with check (public.is_platform_owner());

create policy "plans_school_member_read_own" on public.plans
  for select using (
    exists (
      select 1 from public.subscriptions s
      where s.plan_id = plans.id
        and s.school_id = public.current_user_school_id()
    )
  );

-- SCHOOLS
create policy "schools_platform_owner_all" on public.schools
  for all using (public.is_platform_owner()) with check (public.is_platform_owner());

create policy "schools_member_read_own" on public.schools
  for select using (public.can_read_school(id));

create policy "schools_admin_update_own" on public.schools
  for update
  using (public.is_school_admin(id) and public.can_write_school(id))
  with check (public.is_school_admin(id) and public.can_write_school(id));

-- SUBSCRIPTIONS
create policy "subscriptions_platform_owner_all" on public.subscriptions
  for all using (public.is_platform_owner()) with check (public.is_platform_owner());

create policy "subscriptions_member_read_own" on public.subscriptions
  for select using (school_id = public.current_user_school_id());

-- PLATFORM PAYMENTS (Platform Owner only)
create policy "platform_payments_owner_all" on public.platform_payments
  for all using (public.is_platform_owner()) with check (public.is_platform_owner());

-- PROFILES
create policy "profiles_read_self" on public.profiles
  for select using (id = auth.uid());

create policy "profiles_platform_owner_all" on public.profiles
  for all using (public.is_platform_owner()) with check (public.is_platform_owner());

create policy "profiles_school_admin_read_school" on public.profiles
  for select using (public.is_school_admin(school_id) and public.can_read_school(school_id));

create policy "profiles_school_admin_update_school" on public.profiles
  for update
  using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and role <> 'platform_owner'
  )
  with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and role <> 'platform_owner'
  );

-- ----------------------------------------------------------------------------
-- 4. Academics: Classes, Sections, Subjects (module: 'academics')
--    NOTE: SELECT policies check can_read_school(); INSERT/UPDATE/DELETE
--    policies check can_write_school() so read_only schools cannot delete rows.
-- ----------------------------------------------------------------------------

-- CLASSES
create policy "classes_admin_select" on public.classes
  for select using (
    public.is_school_admin(school_id)
    and public.can_read_school(school_id)
    and public.has_school_module(school_id, 'academics')
  );

create policy "classes_admin_insert" on public.classes
  for insert with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'academics')
  );

create policy "classes_admin_update" on public.classes
  for update
  using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'academics')
  )
  with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'academics')
  );

create policy "classes_admin_delete" on public.classes
  for delete using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'academics')
  );

create policy "classes_teacher_read_assigned" on public.classes
  for select using (
    public.is_school_teacher(school_id)
    and public.can_read_school(school_id)
    and public.is_teacher_assigned(school_id, id)
  );

create policy "classes_portal_read_own" on public.classes
  for select using (
    public.can_read_school(school_id)
    and exists (
      select 1 from public.students st
      where st.class_id = classes.id
        and st.school_id = classes.school_id
        and (st.student_profile_id = auth.uid() or st.parent_profile_id = auth.uid())
    )
  );

-- SECTIONS
create policy "sections_admin_select" on public.sections
  for select using (
    public.is_school_admin(school_id)
    and public.can_read_school(school_id)
    and public.has_school_module(school_id, 'academics')
  );

create policy "sections_admin_insert" on public.sections
  for insert with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'academics')
  );

create policy "sections_admin_update" on public.sections
  for update
  using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'academics')
  )
  with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'academics')
  );

create policy "sections_admin_delete" on public.sections
  for delete using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'academics')
  );

create policy "sections_teacher_read_assigned" on public.sections
  for select using (
    public.is_school_teacher(school_id)
    and public.can_read_school(school_id)
    and public.is_teacher_assigned(school_id, class_id, id)
  );

create policy "sections_portal_read_own" on public.sections
  for select using (
    public.can_read_school(school_id)
    and exists (
      select 1 from public.students st
      where st.section_id = sections.id
        and st.school_id = sections.school_id
        and (st.student_profile_id = auth.uid() or st.parent_profile_id = auth.uid())
    )
  );

-- SUBJECTS
create policy "subjects_admin_select" on public.subjects
  for select using (
    public.is_school_admin(school_id)
    and public.can_read_school(school_id)
    and public.has_school_module(school_id, 'academics')
  );

create policy "subjects_admin_insert" on public.subjects
  for insert with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'academics')
  );

create policy "subjects_admin_update" on public.subjects
  for update
  using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'academics')
  )
  with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'academics')
  );

create policy "subjects_admin_delete" on public.subjects
  for delete using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'academics')
  );

create policy "subjects_teacher_read_assigned" on public.subjects
  for select using (
    public.is_school_teacher(school_id)
    and public.can_read_school(school_id)
    and public.is_teacher_assigned(school_id, class_id, null, id)
  );

create policy "subjects_portal_read_own" on public.subjects
  for select using (
    public.can_read_school(school_id)
    and exists (
      select 1 from public.students st
      where st.class_id = subjects.class_id
        and st.school_id = subjects.school_id
        and (st.student_profile_id = auth.uid() or st.parent_profile_id = auth.uid())
    )
  );

-- ----------------------------------------------------------------------------
-- 5. Staff & Teacher Assignments (module: 'staff')
-- ----------------------------------------------------------------------------

create policy "staff_admin_select" on public.staff
  for select using (
    public.is_school_admin(school_id)
    and public.can_read_school(school_id)
    and public.has_school_module(school_id, 'staff')
  );

create policy "staff_admin_insert" on public.staff
  for insert with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'staff')
  );

create policy "staff_admin_update" on public.staff
  for update
  using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'staff')
  )
  with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'staff')
  );

create policy "staff_admin_delete" on public.staff
  for delete using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'staff')
  );

create policy "staff_read_self" on public.staff
  for select using (
    public.can_read_school(school_id) and profile_id = auth.uid()
  );

create policy "teacher_assignments_admin_select" on public.teacher_assignments
  for select using (
    public.is_school_admin(school_id)
    and public.can_read_school(school_id)
    and public.has_school_module(school_id, 'staff')
  );

create policy "teacher_assignments_admin_insert" on public.teacher_assignments
  for insert with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'staff')
  );

create policy "teacher_assignments_admin_update" on public.teacher_assignments
  for update
  using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'staff')
  )
  with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'staff')
  );

create policy "teacher_assignments_admin_delete" on public.teacher_assignments
  for delete using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'staff')
  );

create policy "teacher_assignments_teacher_read_own" on public.teacher_assignments
  for select using (
    public.is_school_teacher(school_id)
    and public.can_read_school(school_id)
    and teacher_profile_id = auth.uid()
  );

-- ----------------------------------------------------------------------------
-- 6. Students (module: 'students')
-- ----------------------------------------------------------------------------

create policy "students_admin_select" on public.students
  for select using (
    public.is_school_admin(school_id)
    and public.can_read_school(school_id)
    and public.has_school_module(school_id, 'students')
  );

create policy "students_admin_insert" on public.students
  for insert with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'students')
  );

create policy "students_admin_update" on public.students
  for update
  using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'students')
  )
  with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'students')
  );

create policy "students_admin_delete" on public.students
  for delete using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'students')
  );

create policy "students_teacher_read_assigned" on public.students
  for select using (
    public.is_school_teacher(school_id)
    and public.can_read_school(school_id)
    and public.has_school_module(school_id, 'students')
    and class_id is not null
    and public.is_teacher_assigned(school_id, class_id, section_id)
  );

create policy "students_portal_read_own" on public.students
  for select using (
    public.can_read_school(school_id)
    and (student_profile_id = auth.uid() or parent_profile_id = auth.uid())
  );

-- ----------------------------------------------------------------------------
-- 7. Attendance (module: 'attendance')
-- ----------------------------------------------------------------------------

create policy "attendance_admin_select" on public.attendance
  for select using (
    public.is_school_admin(school_id)
    and public.can_read_school(school_id)
    and public.has_school_module(school_id, 'attendance')
  );

create policy "attendance_admin_insert" on public.attendance
  for insert with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'attendance')
  );

create policy "attendance_admin_update" on public.attendance
  for update
  using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'attendance')
  )
  with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'attendance')
  );

create policy "attendance_admin_delete" on public.attendance
  for delete using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'attendance')
  );

create policy "attendance_teacher_select" on public.attendance
  for select using (
    public.is_school_teacher(school_id)
    and public.can_read_school(school_id)
    and public.has_school_module(school_id, 'attendance')
    and public.is_teacher_assigned(school_id, class_id, section_id)
  );

create policy "attendance_teacher_insert" on public.attendance
  for insert with check (
    public.is_school_teacher(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'attendance')
    and public.is_teacher_assigned(school_id, class_id, section_id)
  );

create policy "attendance_teacher_update" on public.attendance
  for update
  using (
    public.is_school_teacher(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'attendance')
    and public.is_teacher_assigned(school_id, class_id, section_id)
  )
  with check (
    public.is_school_teacher(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'attendance')
    and public.is_teacher_assigned(school_id, class_id, section_id)
  );

create policy "attendance_portal_read_own" on public.attendance
  for select using (
    public.can_read_school(school_id)
    and public.has_school_module(school_id, 'attendance')
    and public.is_own_student(student_id)
  );

-- ----------------------------------------------------------------------------
-- 8. Fees: Structures, Dues, Payments (module: 'fees')
-- ----------------------------------------------------------------------------

-- FEE STRUCTURES
create policy "fee_structures_admin_select" on public.fee_structures
  for select using (
    public.is_school_admin(school_id)
    and public.can_read_school(school_id)
    and public.has_school_module(school_id, 'fees')
  );

create policy "fee_structures_admin_insert" on public.fee_structures
  for insert with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'fees')
  );

create policy "fee_structures_admin_update" on public.fee_structures
  for update
  using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'fees')
  )
  with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'fees')
  );

create policy "fee_structures_admin_delete" on public.fee_structures
  for delete using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'fees')
  );

create policy "fee_structures_portal_read_own" on public.fee_structures
  for select using (
    public.can_read_school(school_id)
    and public.has_school_module(school_id, 'fees')
    and exists (
      select 1 from public.fee_dues fd
      where fd.fee_structure_id = fee_structures.id
        and public.is_own_student(fd.student_id)
    )
  );

-- FEE DUES
create policy "fee_dues_admin_select" on public.fee_dues
  for select using (
    public.is_school_admin(school_id)
    and public.can_read_school(school_id)
    and public.has_school_module(school_id, 'fees')
  );

create policy "fee_dues_admin_insert" on public.fee_dues
  for insert with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'fees')
  );

create policy "fee_dues_admin_update" on public.fee_dues
  for update
  using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'fees')
  )
  with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'fees')
  );

create policy "fee_dues_admin_delete" on public.fee_dues
  for delete using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'fees')
  );

create policy "fee_dues_portal_read_own" on public.fee_dues
  for select using (
    public.can_read_school(school_id)
    and public.has_school_module(school_id, 'fees')
    and public.is_own_student(student_id)
  );

-- FEE PAYMENTS
create policy "fee_payments_admin_select" on public.fee_payments
  for select using (
    public.is_school_admin(school_id)
    and public.can_read_school(school_id)
    and public.has_school_module(school_id, 'fees')
  );

create policy "fee_payments_admin_insert" on public.fee_payments
  for insert with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'fees')
  );

create policy "fee_payments_admin_update" on public.fee_payments
  for update
  using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'fees')
  )
  with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'fees')
  );

create policy "fee_payments_admin_delete" on public.fee_payments
  for delete using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'fees')
  );

create policy "fee_payments_portal_read_own" on public.fee_payments
  for select using (
    public.can_read_school(school_id)
    and public.has_school_module(school_id, 'fees')
    and public.is_own_student(student_id)
  );

-- ----------------------------------------------------------------------------
-- 9. Exams & Marks (module: 'exams')
-- ----------------------------------------------------------------------------

-- EXAMS
create policy "exams_admin_select" on public.exams
  for select using (
    public.is_school_admin(school_id)
    and public.can_read_school(school_id)
    and public.has_school_module(school_id, 'exams')
  );

create policy "exams_admin_insert" on public.exams
  for insert with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'exams')
  );

create policy "exams_admin_update" on public.exams
  for update
  using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'exams')
  )
  with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'exams')
  );

create policy "exams_admin_delete" on public.exams
  for delete using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'exams')
  );

create policy "exams_teacher_read_assigned" on public.exams
  for select using (
    public.is_school_teacher(school_id)
    and public.can_read_school(school_id)
    and public.has_school_module(school_id, 'exams')
    and public.is_teacher_assigned(school_id, class_id)
  );

create policy "exams_portal_read_published" on public.exams
  for select using (
    public.can_read_school(school_id)
    and public.has_school_module(school_id, 'exams')
    and is_published = true
    and exists (
      select 1 from public.students st
      where st.class_id = exams.class_id
        and st.school_id = exams.school_id
        and (st.student_profile_id = auth.uid() or st.parent_profile_id = auth.uid())
    )
  );

-- EXAM MARKS
create policy "exam_marks_admin_select" on public.exam_marks
  for select using (
    public.is_school_admin(school_id)
    and public.can_read_school(school_id)
    and public.has_school_module(school_id, 'exams')
  );

create policy "exam_marks_admin_insert" on public.exam_marks
  for insert with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'exams')
  );

create policy "exam_marks_admin_update" on public.exam_marks
  for update
  using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'exams')
  )
  with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'exams')
  );

create policy "exam_marks_admin_delete" on public.exam_marks
  for delete using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'exams')
  );

create policy "exam_marks_teacher_select" on public.exam_marks
  for select using (
    public.is_school_teacher(school_id)
    and public.can_read_school(school_id)
    and public.has_school_module(school_id, 'exams')
    and exists (
      select 1 from public.exams e
      where e.id = exam_marks.exam_id
        and e.school_id = exam_marks.school_id
        and public.is_teacher_assigned(e.school_id, e.class_id, null, exam_marks.subject_id)
    )
  );

create policy "exam_marks_teacher_insert" on public.exam_marks
  for insert with check (
    public.is_school_teacher(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'exams')
    and exists (
      select 1 from public.exams e
      where e.id = exam_marks.exam_id
        and e.school_id = exam_marks.school_id
        and public.is_teacher_assigned(e.school_id, e.class_id, null, exam_marks.subject_id)
    )
  );

create policy "exam_marks_teacher_update" on public.exam_marks
  for update
  using (
    public.is_school_teacher(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'exams')
    and exists (
      select 1 from public.exams e
      where e.id = exam_marks.exam_id
        and e.school_id = exam_marks.school_id
        and public.is_teacher_assigned(e.school_id, e.class_id, null, exam_marks.subject_id)
    )
  )
  with check (
    public.is_school_teacher(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'exams')
    and exists (
      select 1 from public.exams e
      where e.id = exam_marks.exam_id
        and e.school_id = exam_marks.school_id
        and public.is_teacher_assigned(e.school_id, e.class_id, null, exam_marks.subject_id)
    )
  );

create policy "exam_marks_portal_read_published" on public.exam_marks
  for select using (
    public.can_read_school(school_id)
    and public.has_school_module(school_id, 'exams')
    and public.is_own_student(student_id)
    and exists (
      select 1 from public.exams e
      where e.id = exam_marks.exam_id
        and e.is_published = true
    )
  );

-- ----------------------------------------------------------------------------
-- 10. Notices (module: 'notices')
-- ----------------------------------------------------------------------------

create policy "notices_admin_select" on public.notices
  for select using (
    public.is_school_admin(school_id)
    and public.can_read_school(school_id)
    and public.has_school_module(school_id, 'notices')
  );

create policy "notices_admin_insert" on public.notices
  for insert with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'notices')
  );

create policy "notices_admin_update" on public.notices
  for update
  using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'notices')
  )
  with check (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'notices')
  );

create policy "notices_admin_delete" on public.notices
  for delete using (
    public.is_school_admin(school_id)
    and public.can_write_school(school_id)
    and public.has_school_module(school_id, 'notices')
  );

create policy "notices_teacher_read" on public.notices
  for select using (
    public.is_school_teacher(school_id)
    and public.can_read_school(school_id)
    and public.has_school_module(school_id, 'notices')
    and target_audience in ('all', 'teachers')
  );

create policy "notices_portal_read" on public.notices
  for select using (
    public.current_user_role() in ('parent', 'student')
    and public.can_read_school(school_id)
    and public.has_school_module(school_id, 'notices')
    and target_audience in ('all', 'parents_students')
  );

-- ----------------------------------------------------------------------------
-- 11. Storage Bucket: school-logos
-- ----------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('school-logos', 'school-logos', true)
on conflict (id) do nothing;

create policy "school_logos_public_read" on storage.objects
  for select using (bucket_id = 'school-logos');

create policy "school_logos_admin_write_own" on storage.objects
  for insert with check (
    bucket_id = 'school-logos'
    and (
      public.is_platform_owner()
      or (
        public.current_user_role() = 'school_admin'
        and public.can_write_school(public.current_user_school_id())
        and (storage.foldername(name))[1] = public.current_user_school_id()::text
      )
    )
  );

create policy "school_logos_admin_update_own" on storage.objects
  for update using (
    bucket_id = 'school-logos'
    and (
      public.is_platform_owner()
      or (
        public.current_user_role() = 'school_admin'
        and public.can_write_school(public.current_user_school_id())
        and (storage.foldername(name))[1] = public.current_user_school_id()::text
      )
    )
  );

create policy "school_logos_admin_delete_own" on storage.objects
  for delete using (
    bucket_id = 'school-logos'
    and (
      public.is_platform_owner()
      or (
        public.current_user_role() = 'school_admin'
        and public.can_write_school(public.current_user_school_id())
        and (storage.foldername(name))[1] = public.current_user_school_id()::text
      )
    )
  );
