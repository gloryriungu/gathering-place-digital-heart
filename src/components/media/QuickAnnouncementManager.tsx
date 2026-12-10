import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Megaphone, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { quickAnnouncementKey, useQuickAnnouncement } from "@/hooks/useQuickAnnouncement";
import { QUICK_ANNOUNCEMENT_ID, validateQuickAnnouncement } from "@/lib/quickAnnouncement";

export const QuickAnnouncementManager = () => {
  const { data, isLoading, isError, refetch } = useQuickAnnouncement();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data && !dirty) setMessage(data.message);
  }, [data, dirty]);

  const save = async (enabled: boolean) => {
    const validation = validateQuickAnnouncement(enabled, message);
    if (validation) { toast.error(validation); return; }
    setSaving(true);
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) throw new Error("Sign in to update the announcement.");
      const { error } = await supabase.from("media_content").upsert({
        id: QUICK_ANNOUNCEMENT_ID,
        content_type: "quick_announcement",
        title: "Quick announcement banner",
        description: message.trim(),
        content_data: { enabled },
        status: "published",
        created_by: auth.user.id,
        updated_at: new Date().toISOString(),
      }, { onConflict: "id" });
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: quickAnnouncementKey });
      await refetch();
      setDirty(false);
      toast.success(enabled ? "Announcement banner is on." : "Announcement saved. Banner is off.");
    } catch (error) {
      console.error("Unable to save quick announcement", error);
      toast.error("Could not save the announcement. Please try again.");
    } finally { setSaving(false); }
  };

  if (isLoading) return <p className="text-muted-foreground">Loading announcement…</p>;
  if (isError) return <div className="space-y-3"><p className="text-destructive">Could not load the announcement.</p><Button variant="outline" onClick={() => refetch()}>Retry</Button></div>;

  return (
    <section className="space-y-6" aria-labelledby="quick-announcement-heading">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 id="quick-announcement-heading" className="font-display text-2xl font-bold">Quick announcement</h2>
        <div className="flex items-center gap-3">
          <Label htmlFor="quick-announcement-enabled">{data?.enabled ? "Banner on" : "Banner off"}</Label>
          <Switch id="quick-announcement-enabled" checked={data?.enabled || false} disabled={saving} onCheckedChange={save} />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="quick-announcement-message">Announcement text</Label>
        <Textarea id="quick-announcement-message" rows={3} value={message} disabled={saving}
          onChange={(event) => { setMessage(event.target.value); setDirty(true); }} />
      </div>
      {message.trim() && (
        <div className="flex items-center justify-center gap-3 bg-gradient-amber text-accent-foreground px-4 py-3">
          <Megaphone className="h-5 w-5 shrink-0" aria-hidden="true" />
          <p className="text-center text-sm font-semibold break-words min-w-0">{message.trim()}</p>
        </div>
      )}
      <Button disabled={saving} onClick={() => save(data?.enabled || false)}>
        <Save className="mr-2 h-4 w-4" />{saving ? "Saving…" : "Save announcement"}
      </Button>
    </section>
  );
};