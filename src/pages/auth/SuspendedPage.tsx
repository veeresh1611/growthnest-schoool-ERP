import { LogOut, Mail, ShieldAlert } from "lucide-react";
import { BrandLogo } from "@/components/shared/States";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/contexts/AuthContext";

export function SuspendedPage() {
  const { userContext, signOut } = useAuth();
  const schoolName = userContext?.school?.name ?? "Your school";
  const reason = userContext?.subscription?.suspended_reason;

  return (
    <div className="min-h-screen bg-[#FAFAF7] flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-lg space-y-6">
        <div className="flex items-center justify-center gap-3">
          <div className="rounded-2xl bg-white p-2.5 shadow-soft border border-border/70">
            <BrandLogo size="md" />
          </div>
          <div>
            <p className="text-lg font-bold text-[#05190F] leading-tight">School ERP</p>
            <p className="text-xs font-medium text-[#A8761F]">by GrowthNest</p>
          </div>
        </div>

        <Card className="border-amber-200">
          <CardHeader className="text-center pb-3">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-800">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <CardTitle className="text-xl text-[#05190F]">Account Suspended</CardTitle>
            <CardDescription className="text-sm">
              Access for <span className="font-semibold text-foreground">{schoolName}</span> is
              currently suspended.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5 text-center">
            {reason && (
              <div className="rounded-xl bg-[#FAFAF7] border border-border px-4 py-3 text-sm text-muted-foreground">
                <span className="font-medium text-foreground">Note: </span>
                {reason}
              </div>
            )}

            <p className="text-sm text-muted-foreground leading-relaxed">
              Your school's data remains safely stored. To restore access or review your
              subscription, please contact the GrowthNest team.
            </p>

            <div className="rounded-xl bg-[#0B3D2A]/5 border border-[#0B3D2A]/15 p-4 flex flex-col items-center gap-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#0B3D2A]">
                <Mail className="h-4 w-4 text-[#A8761F]" />
                Contact GrowthNest Support
              </div>
              <p className="text-xs text-muted-foreground">
                support@growthnest.io
              </p>
            </div>

            <Button variant="outline" onClick={() => void signOut()} className="w-full">
              <LogOut className="h-4 w-4" />
              Sign out
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
