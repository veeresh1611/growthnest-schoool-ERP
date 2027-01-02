export type UserRole =
  | "platform_owner"
  | "school_admin"
  | "teacher"
  | "parent"
  | "student";

export type ModuleKey =
  | "students"
  | "staff"
  | "academics"
  | "attendance"
  | "fees"
  | "exams"
  | "notices";

export const ALL_MODULES: { key: ModuleKey; label: string }[] = [
  { key: "students", label: "Students & Admissions" },
  { key: "staff", label: "Staff & Teachers" },
  { key: "academics", label: "Classes, Sections & Subjects" },
  { key: "attendance", label: "Attendance" },
  { key: "fees", label: "Fees & Receipts" },
  { key: "exams", label: "Exams & Report Cards" },
  { key: "notices", label: "Notices" },
];

export type AccessState =
  | "platform"
  | "trial"
  | "active"
  | "grace"
  | "read_only"
  | "suspended";

export interface Profile {
  id: string;
  school_id: string | null;
  role: UserRole;
  full_name: string;
  email: string;
  phone: string | null;
  is_active: boolean;
  created_at: string;
}

export interface School {
  id: string;
  name: string;
  slug: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  logo_url: string | null;
  academic_year: string;
  currency: string;
  timezone: string;
  created_at: string;
}

export interface Plan {
  id: string;
  name: string;
  price: number;
  billing_cycle: "monthly" | "yearly";
  student_limit: number;
  enabled_modules: ModuleKey[];
  is_active: boolean;
  created_at: string;
}

export interface Subscription {
  id: string;
  school_id: string;
  plan_id: string;
  status: "trial" | "active" | "suspended";
  start_date: string;
  trial_ends_at: string | null;
  current_period_end: string;
  suspended_reason: string | null;
  updated_at: string;
}

export interface UserContext {
  profile: Profile;
  school: School | null;
  subscription: Subscription | null;
  plan: Plan | null;
  access_state: AccessState;
}
