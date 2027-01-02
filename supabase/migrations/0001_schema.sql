-- ============================================================================
-- School ERP by GrowthNest — Migration 0001: Core Schema, Functions & Triggers
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Platform & Auth Tables
-- ----------------------------------------------------------------------------

create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  price numeric(10, 2) not null check (price >= 0),
  billing_cycle text not null check (billing_cycle in ('monthly', 'yearly')),
  student_limit integer not null check (student_limit > 0),
  enabled_modules text[] not null default array[
    'students',
    'staff',
    'academics',
    'attendance',
    'fees',
    'exams',
    'notices'
  ],
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint plans_valid_modules check (
    enabled_modules <@ array[
      'students',
      'staff',
      'academics',
      'attendance',
      'fees',
      'exams',
      'notices'
    ]::text[]
  )
);

create table if not exists public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  email text,
  phone text,
  address text,
  logo_url text,
  academic_year text not null default '2026-2027',
  currency text not null default 'USD',
  timezone text not null default 'UTC',
  created_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null unique references public.schools(id) on delete cascade,
  plan_id uuid not null references public.plans(id) on delete restrict,
  status text not null check (status in ('trial', 'active', 'suspended')),
  start_date date not null default current_date,
  trial_ends_at timestamptz,
  current_period_end timestamptz not null,
  suspended_reason text,
  updated_at timestamptz not null default now()
);

create index if not exists idx_subscriptions_plan_id on public.subscriptions(plan_id);
create index if not exists idx_subscriptions_status on public.subscriptions(status);

create table if not exists public.platform_payments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  invoice_number text not null unique,
  amount numeric(10, 2) not null check (amount >= 0),
  currency text not null default 'USD',
  payment_date date not null default current_date,
  payment_method text not null check (payment_method in ('bank_transfer', 'cash', 'check', 'card', 'other')),
  period_start date not null,
  period_end date not null,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists idx_platform_payments_school_id on public.platform_payments(school_id);
create index if not exists idx_platform_payments_date on public.platform_payments(payment_date desc);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  school_id uuid references public.schools(id) on delete cascade,
  role text not null check (role in ('platform_owner', 'school_admin', 'teacher', 'parent', 'student')),
  full_name text not null,
  email text not null,
  phone text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint profiles_school_role_consistency check (
    (role = 'platform_owner' and school_id is null)
    or (role <> 'platform_owner' and school_id is not null)
  )
);

create index if not exists idx_profiles_school_id on public.profiles(school_id);
create index if not exists idx_profiles_role on public.profiles(role);

-- ----------------------------------------------------------------------------
-- 2. School-Owned Academic & People Tables (every table has school_id)
-- ----------------------------------------------------------------------------

create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (school_id, name),
  unique (id, school_id)
);

create index if not exists idx_classes_school_id on public.classes(school_id);

create table if not exists public.sections (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid not null,
  name text not null,
  created_at timestamptz not null default now(),
  unique (school_id, class_id, name),
  unique (id, school_id),
  foreign key (class_id, school_id) references public.classes(id, school_id) on delete cascade
);

create index if not exists idx_sections_school_id on public.sections(school_id);
create index if not exists idx_sections_class_id on public.sections(class_id);

create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid not null,
  name text not null,
  code text,
  created_at timestamptz not null default now(),
  unique (school_id, class_id, name),
  unique (id, school_id),
  foreign key (class_id, school_id) references public.classes(id, school_id) on delete cascade
);

create index if not exists idx_subjects_school_id on public.subjects(school_id);
create index if not exists idx_subjects_class_id on public.subjects(class_id);

create table if not exists public.staff (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  profile_id uuid unique references public.profiles(id) on delete set null,
  employee_code text,
  full_name text not null,
  email text,
  phone text,
  designation text not null default 'Teacher',
  joining_date date,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now()
);

create index if not exists idx_staff_school_id on public.staff(school_id);

create table if not exists public.teacher_assignments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  teacher_profile_id uuid not null references public.profiles(id) on delete cascade,
  class_id uuid not null,
  section_id uuid references public.sections(id) on delete set null,
  subject_id uuid references public.subjects(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (class_id, school_id) references public.classes(id, school_id) on delete cascade
);

create index if not exists idx_teacher_assignments_school_id on public.teacher_assignments(school_id);
create index if not exists idx_teacher_assignments_teacher on public.teacher_assignments(teacher_profile_id, class_id);

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  admission_no text not null,
  full_name text not null,
  date_of_birth date,
  gender text check (gender is null or gender in ('male', 'female', 'other')),
  class_id uuid references public.classes(id) on delete set null,
  section_id uuid references public.sections(id) on delete set null,
  admission_date date not null default current_date,
  guardian_name text,
  guardian_phone text,
  guardian_email text,
  address text,
  student_profile_id uuid unique references public.profiles(id) on delete set null,
  parent_profile_id uuid references public.profiles(id) on delete set null,
  status text not null default 'active' check (status in ('active', 'inactive', 'graduated')),
  created_at timestamptz not null default now(),
  unique (school_id, admission_no),
  unique (id, school_id)
);

create index if not exists idx_students_school_id on public.students(school_id);
create index if not exists idx_students_class_section on public.students(school_id, class_id, section_id);
create index if not exists idx_students_parent on public.students(parent_profile_id);

-- ----------------------------------------------------------------------------
-- 3. Attendance, Fees, Exams & Notices Tables (every table has school_id)
-- ----------------------------------------------------------------------------

create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  class_id uuid not null,
  section_id uuid references public.sections(id) on delete set null,
  date date not null,
  status text not null check (status in ('present', 'absent', 'late', 'excused')),
  remarks text,
  marked_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (school_id, student_id, date),
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade,
  foreign key (class_id, school_id) references public.classes(id, school_id) on delete cascade
);

create index if not exists idx_attendance_school_date on public.attendance(school_id, date desc);
create index if not exists idx_attendance_student on public.attendance(student_id, date desc);

create table if not exists public.fee_structures (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid not null,
  name text not null,
  amount numeric(10, 2) not null check (amount >= 0),
  due_date date not null,
  academic_year text not null,
  created_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (class_id, school_id) references public.classes(id, school_id) on delete cascade
);

create index if not exists idx_fee_structures_school_id on public.fee_structures(school_id);

create table if not exists public.fee_dues (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null,
  fee_structure_id uuid not null,
  amount_due numeric(10, 2) not null check (amount_due >= 0),
  due_date date not null,
  status text not null default 'unpaid' check (status in ('unpaid', 'partial', 'paid')),
  created_at timestamptz not null default now(),
  unique (school_id, student_id, fee_structure_id),
  unique (id, school_id),
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade,
  foreign key (fee_structure_id, school_id) references public.fee_structures(id, school_id) on delete cascade
);

create index if not exists idx_fee_dues_school_id on public.fee_dues(school_id);
create index if not exists idx_fee_dues_student_id on public.fee_dues(student_id);

create table if not exists public.fee_payments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  fee_due_id uuid not null,
  student_id uuid not null,
  receipt_number text not null,
  amount_paid numeric(10, 2) not null check (amount_paid > 0),
  payment_date date not null default current_date,
  payment_method text not null check (payment_method in ('cash', 'bank_transfer', 'card', 'check', 'other')),
  notes text,
  recorded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (school_id, receipt_number),
  foreign key (fee_due_id, school_id) references public.fee_dues(id, school_id) on delete cascade,
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade
);

create index if not exists idx_fee_payments_school_id on public.fee_payments(school_id);
create index if not exists idx_fee_payments_due_id on public.fee_payments(fee_due_id);

create table if not exists public.exams (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null,
  class_id uuid not null,
  academic_year text not null,
  start_date date,
  end_date date,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (class_id, school_id) references public.classes(id, school_id) on delete cascade
);

create index if not exists idx_exams_school_id on public.exams(school_id);

create table if not exists public.exam_marks (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  exam_id uuid not null,
  student_id uuid not null,
  subject_id uuid not null,
  max_marks numeric(6, 2) not null default 100 check (max_marks > 0),
  marks_obtained numeric(6, 2) not null check (marks_obtained >= 0 and marks_obtained <= max_marks),
  remarks text,
  entered_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (school_id, exam_id, student_id, subject_id),
  foreign key (exam_id, school_id) references public.exams(id, school_id) on delete cascade,
  foreign key (student_id, school_id) references public.students(id, school_id) on delete cascade,
  foreign key (subject_id, school_id) references public.subjects(id, school_id) on delete cascade
);

create index if not exists idx_exam_marks_school_id on public.exam_marks(school_id);
create index if not exists idx_exam_marks_exam_student on public.exam_marks(exam_id, student_id);

create table if not exists public.notices (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  title text not null,
  body text not null,
  target_audience text not null default 'all' check (target_audience in ('all', 'teachers', 'parents_students')),
  published_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) on delete set null
);

create index if not exists idx_notices_school_id on public.notices(school_id, published_at desc);

-- ----------------------------------------------------------------------------
-- 4. Server-Side Subscription Lifecycle & Integrity Triggers
-- ----------------------------------------------------------------------------

-- Computes effective subscription access state in real time:
--   suspended -> 'suspended' (only "Contact GrowthNest" screen allowed)
--   trial     -> 'trial' (within 14-day trial), then 7-day 'grace', then 'read_only'
--   active    -> 'active' (within current_period_end), then 7-day 'grace', then 'read_only'
create or replace function public.get_school_access_state(p_school_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_sub record;
  v_end_at timestamptz;
begin
  select status, trial_ends_at, current_period_end
  into v_sub
  from public.subscriptions
  where school_id = p_school_id;

  if not found then
    return 'read_only';
  end if;

  if v_sub.status = 'suspended' then
    return 'suspended';
  end if;

  if v_sub.status = 'trial' then
    v_end_at := coalesce(v_sub.trial_ends_at, v_sub.current_period_end);
  else
    v_end_at := v_sub.current_period_end;
  end if;

  if now() <= v_end_at then
    return v_sub.status; -- 'trial' or 'active'
  elsif now() <= v_end_at + interval '7 days' then
    return 'grace';
  else
    return 'read_only';
  end if;
end;
$$;

-- Enforce plan.student_limit on the server when adding or reactivating students
create or replace function public.enforce_student_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit integer;
  v_active_count integer;
begin
  if new.status <> 'active' then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.status = 'active' and old.school_id = new.school_id then
    return new;
  end if;

  select p.student_limit
  into v_limit
  from public.subscriptions s
  join public.plans p on p.id = s.plan_id
  where s.school_id = new.school_id
  for share of s;

  if v_limit is null then
    raise exception 'No active subscription plan found for this school.' using errcode = 'P0001';
  end if;

  select count(*)
  into v_active_count
  from public.students
  where school_id = new.school_id
    and status = 'active'
    and id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid);

  if v_active_count >= v_limit then
    raise exception 'Student limit reached (% / % active students). Upgrade your GrowthNest plan to add more students.', v_active_count, v_limit
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_student_limit on public.students;
create trigger trg_enforce_student_limit
  before insert or update of status, school_id on public.students
  for each row
  execute function public.enforce_student_limit();

-- Enforce same-school referential integrity on nullable links
create or replace function public.validate_student_tenant_links()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ok boolean;
begin
  if new.class_id is not null then
    select exists(select 1 from public.classes where id = new.class_id and school_id = new.school_id) into v_ok;
    if not v_ok then
      raise exception 'Class does not belong to this school.' using errcode = '23503';
    end if;
  end if;

  if new.section_id is not null then
    select exists(
      select 1 from public.sections
      where id = new.section_id
        and school_id = new.school_id
        and (new.class_id is null or class_id = new.class_id)
    ) into v_ok;
    if not v_ok then
      raise exception 'Section does not belong to this school or selected class.' using errcode = '23503';
    end if;
  end if;

  if new.student_profile_id is not null then
    select exists(select 1 from public.profiles where id = new.student_profile_id and school_id = new.school_id) into v_ok;
    if not v_ok then
      raise exception 'Student user profile does not belong to this school.' using errcode = '23503';
    end if;
  end if;

  if new.parent_profile_id is not null then
    select exists(select 1 from public.profiles where id = new.parent_profile_id and school_id = new.school_id) into v_ok;
    if not v_ok then
      raise exception 'Parent user profile does not belong to this school.' using errcode = '23503';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_validate_student_tenant_links on public.students;
create trigger trg_validate_student_tenant_links
  before insert or update on public.students
  for each row
  execute function public.validate_student_tenant_links();

create or replace function public.validate_teacher_assignment_tenant_links()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ok boolean;
begin
  select exists(
    select 1 from public.profiles
    where id = new.teacher_profile_id and school_id = new.school_id and role = 'teacher'
  ) into v_ok;
  if not v_ok then
    raise exception 'Teacher profile does not belong to this school.' using errcode = '23503';
  end if;

  if new.section_id is not null then
    select exists(
      select 1 from public.sections
      where id = new.section_id and school_id = new.school_id and class_id = new.class_id
    ) into v_ok;
    if not v_ok then
      raise exception 'Section does not belong to the assigned class/school.' using errcode = '23503';
    end if;
  end if;

  if new.subject_id is not null then
    select exists(
      select 1 from public.subjects
      where id = new.subject_id and school_id = new.school_id and class_id = new.class_id
    ) into v_ok;
    if not v_ok then
      raise exception 'Subject does not belong to the assigned class/school.' using errcode = '23503';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_validate_teacher_assignment_tenant_links on public.teacher_assignments;
create trigger trg_validate_teacher_assignment_tenant_links
  before insert or update on public.teacher_assignments
  for each row
  execute function public.validate_teacher_assignment_tenant_links();

create or replace function public.validate_staff_tenant_links()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ok boolean;
begin
  if new.profile_id is not null then
    select exists(select 1 from public.profiles where id = new.profile_id and school_id = new.school_id) into v_ok;
    if not v_ok then
      raise exception 'Staff profile does not belong to this school.' using errcode = '23503';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_validate_staff_tenant_links on public.staff;
create trigger trg_validate_staff_tenant_links
  before insert or update on public.staff
  for each row
  execute function public.validate_staff_tenant_links();

-- Auto-update fee_dues.status whenever fee_payments are recorded or removed
create or replace function public.sync_fee_due_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_due_id uuid;
  v_due_amount numeric(10, 2);
  v_paid_total numeric(10, 2);
  v_next_status text;
begin
  v_due_id := coalesce(new.fee_due_id, old.fee_due_id);

  select amount_due into v_due_amount
  from public.fee_dues
  where id = v_due_id;

  if not found then
    return coalesce(new, old);
  end if;

  select coalesce(sum(amount_paid), 0) into v_paid_total
  from public.fee_payments
  where fee_due_id = v_due_id;

  if v_paid_total >= v_due_amount then
    v_next_status := 'paid';
  elsif v_paid_total > 0 then
    v_next_status := 'partial';
  else
    v_next_status := 'unpaid';
  end if;

  update public.fee_dues
  set status = v_next_status
  where id = v_due_id;

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_sync_fee_due_status on public.fee_payments;
create trigger trg_sync_fee_due_status
  after insert or update or delete on public.fee_payments
  for each row
  execute function public.sync_fee_due_status();

-- Touch subscriptions.updated_at automatically
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_subscriptions_updated_at on public.subscriptions;
create trigger trg_subscriptions_updated_at
  before update on public.subscriptions
  for each row
  execute function public.touch_updated_at();
