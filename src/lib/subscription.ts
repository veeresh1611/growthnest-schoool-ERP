import type { AccessState, Subscription } from "@/types/database";

export function computeEffectiveStatus(sub?: Subscription | null): AccessState {
  if (!sub) return "read_only";
  if (sub.status === "suspended") return "suspended";

  const endStr = sub.status === "trial" ? sub.trial_ends_at || sub.current_period_end : sub.current_period_end;
  const endMs = new Date(endStr).getTime();
  const nowMs = Date.now();
  const graceMs = endMs + 7 * 86400_000;

  if (nowMs <= endMs) return sub.status;
  if (nowMs <= graceMs) return "grace";
  return "read_only";
}

export function daysUntil(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const diff = new Date(dateStr).getTime() - Date.now();
  return Math.ceil(diff / 86400_000);
}

export function statusBadgeVariant(
  state: AccessState
): "success" | "accent" | "warning" | "destructive" | "secondary" {
  switch (state) {
    case "active":
      return "success";
    case "trial":
      return "accent";
    case "grace":
      return "warning";
    case "read_only":
    case "suspended":
      return "destructive";
    default:
      return "secondary";
  }
}

export function formatStatusLabel(state: AccessState): string {
  switch (state) {
    case "trial":
      return "Free Trial";
    case "active":
      return "Active";
    case "grace":
      return "Grace Period";
    case "read_only":
      return "Read-Only";
    case "suspended":
      return "Suspended";
    default:
      return state;
  }
}
