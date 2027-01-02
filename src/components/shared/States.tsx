import { AlertCircle, Inbox, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function BrandLogo({
  size = "md",
  onDark = false,
  className,
}: {
  size?: "sm" | "md" | "lg";
  onDark?: boolean;
  className?: string;
}) {
  const dim = size === "sm" ? "h-8 w-8" : size === "lg" ? "h-14 w-14" : "h-10 w-10";

  if (onDark) {
    return (
      <div
        className={cn(
          "inline-flex items-center justify-center rounded-xl bg-white p-1.5 shadow-sm shrink-0",
          className
        )}
      >
        <img src="/logo.png" alt="GrowthNest logo" className={cn(dim, "object-contain")} />
      </div>
    );
  }

  return (
    <img
      src="/logo.png"
      alt="GrowthNest logo"
      className={cn(dim, "object-contain shrink-0", className)}
    />
  );
}

export function LoadingState({ label = "Loading..." }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground">
      <Loader2 className="h-7 w-7 animate-spin text-[#0B3D2A] mb-3" />
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <Card className="border-dashed">
      <CardContent className="flex flex-col items-center justify-center py-14 text-center">
        <div className="mb-3 rounded-2xl bg-[#0B3D2A]/8 p-3 text-[#0B3D2A]">
          <Inbox className="h-6 w-6" />
        </div>
        <h3 className="text-base font-semibold text-foreground">{title}</h3>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>
        {action && <div className="mt-5">{action}</div>}
      </CardContent>
    </Card>
  );
}

export function ErrorState({
  title = "Something went wrong",
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <Card className="border-red-200 bg-red-50/50">
      <CardContent className="flex flex-col items-center justify-center py-12 text-center">
        <div className="mb-3 rounded-2xl bg-red-100 p-3 text-red-700">
          <AlertCircle className="h-6 w-6" />
        </div>
        <h3 className="text-base font-semibold text-red-900">{title}</h3>
        <p className="mt-1 max-w-md text-sm text-red-700">{message}</p>
        {onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry} className="mt-4">
            Try again
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
