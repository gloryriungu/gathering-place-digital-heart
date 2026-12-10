import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { QUICK_ANNOUNCEMENT_ID } from "@/lib/quickAnnouncement";

export const quickAnnouncementKey = ["quick-announcement"];

export const useQuickAnnouncement = () => {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: quickAnnouncementKey,
    queryFn: async () => {
      const { data, error } = await supabase.from("media_content")
        .select("description, content_data")
        .eq("id", QUICK_ANNOUNCEMENT_ID)
        .eq("content_type", "quick_announcement")
        .eq("status", "published")
        .maybeSingle();
      if (error) throw error;
      const settings = data?.content_data;
      const enabled = settings && typeof settings === "object" && !Array.isArray(settings)
        ? settings.enabled === true : false;
      return { message: data?.description || "", enabled };
    },
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    const channel = supabase.channel(`quick-announcement-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", {
        event: "*", schema: "public", table: "media_content", filter: `id=eq.${QUICK_ANNOUNCEMENT_ID}`,
      }, () => { void queryClient.invalidateQueries({ queryKey: quickAnnouncementKey }); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [queryClient]);

  return query;
};