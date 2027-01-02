import React, { useEffect, useState } from "react";
import { Bell, Plus, Trash2 } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/States";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/utils";

interface NoticeRow {
  id: string;
  title: string;
  body: string;
  target_audience: "all" | "teachers" | "parents_students";
  published_at: string;
}

export function NoticesPage() {
  const { userContext, isReadOnly } = useAuth();
  const canManage = userContext?.profile.role === "school_admin" && !isReadOnly;

  const [notices, setNotices] = useState<NoticeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: "",
    body: "",
    target_audience: "all" as "all" | "teachers" | "parents_students",
  });

  async function loadNotices() {
    setLoading(true);
    setError(null);
    try {
      setNotices(await api.get<NoticeRow[]>("/api/school/notices"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load notices");
    }
    setLoading(false);
  }

  useEffect(() => {
    void loadNotices();
  }, []);

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      await api.post("/api/school/notices", form);
      setOpen(false);
      setForm({ title: "", body: "", target_audience: "all" });
      await loadNotices();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to publish notice");
    }
    setSaving(false);
  }

  async function handleDelete(id: string) {
    await api.delete(`/api/school/notices/${id}`);
    await loadNotices();
  }

  if (loading) return <LoadingState label="Loading notices..." />;
  if (error) return <ErrorState message={error} onRetry={() => void loadNotices()} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#05190F]">Notices</h1>
          <p className="text-sm text-muted-foreground">School announcements and updates.</p>
        </div>
        {canManage && (
          <Button
            onClick={() => {
              setFormError(null);
              setOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Post Notice
          </Button>
        )}
      </div>

      {notices.length === 0 ? (
        <EmptyState
          title="No notices yet"
          description={
            canManage
              ? "Post an announcement for teachers, parents, and students."
              : "There are no announcements for you right now."
          }
          action={canManage ? <Button onClick={() => setOpen(true)}>Post First Notice</Button> : undefined}
        />
      ) : (
        <div className="space-y-4">
          {notices.map((n) => (
            <Card key={n.id}>
              <CardHeader className="pb-2 flex flex-row items-start justify-between gap-4 space-y-0">
                <div className="space-y-1">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Bell className="h-4 w-4 text-[#E9B23C]" />
                    {n.title}
                  </CardTitle>
                  <CardDescription>Published {formatDate(n.published_at)}</CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="capitalize">
                    {n.target_audience.replace("_", " & ")}
                  </Badge>
                  {canManage && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-muted-foreground hover:text-red-700"
                      onClick={() => void handleDelete(n.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-foreground/90 whitespace-pre-line leading-relaxed">
                  {n.body}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Post a Notice</DialogTitle>
            <DialogDescription>Select who should see this announcement.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handlePublish} className="space-y-4">
            {formError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {formError}
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="n-title">Title *</Label>
              <Input
                id="n-title"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. Parent-Teacher Conference"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="n-aud">Audience</Label>
              <NativeSelect
                id="n-aud"
                value={form.target_audience}
                onChange={(e) =>
                  setForm({
                    ...form,
                    target_audience: e.target.value as "all" | "teachers" | "parents_students",
                  })
                }
              >
                <option value="all">Everyone (Teachers, Parents & Students)</option>
                <option value="teachers">Teachers Only</option>
                <option value="parents_students">Parents & Students Only</option>
              </NativeSelect>
            </div>
            <div className="space-y-2">
              <Label htmlFor="n-body">Message *</Label>
              <Textarea
                id="n-body"
                value={form.body}
                onChange={(e) => setForm({ ...form, body: e.target.value })}
                placeholder="Write the notice details..."
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Publishing..." : "Publish Notice"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
