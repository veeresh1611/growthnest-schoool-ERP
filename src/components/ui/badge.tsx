import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
  {
    variants: {
      variant: {
        default: "border-transparent bg-[#0B3D2A] text-white",
        secondary: "border-transparent bg-secondary text-secondary-foreground",
        accent: "border-transparent bg-[#E9B23C]/20 text-[#7A5410] border-[#E9B23C]/40",
        success: "border-transparent bg-emerald-50 text-emerald-800 border-emerald-200",
        warning: "border-transparent bg-amber-50 text-amber-800 border-amber-200",
        destructive: "border-transparent bg-red-50 text-red-700 border-red-200",
        outline: "text-foreground border-border bg-white",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}
