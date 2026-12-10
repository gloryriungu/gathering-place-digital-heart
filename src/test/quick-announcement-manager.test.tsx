import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { QuickAnnouncementManager } from "@/components/media/QuickAnnouncementManager";
import { QUICK_ANNOUNCEMENT_ID } from "@/lib/quickAnnouncement";

const store = vi.hoisted(() => ({ record: null as null | {
  id: string; content_type: string; description: string; content_data: { enabled: boolean }; status: string;
} }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: "test-media-user" } }, error: null }) },
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({ data: store.record, error: null }),
        upsert: async (record: NonNullable<typeof store.record>) => {
          store.record = record;
          return { error: null };
        },
      };
      return query;
    },
    channel: () => {
      const channel = { on: () => channel, subscribe: () => channel };
      return channel;
    },
    removeChannel: vi.fn(),
  },
}));

afterEach(() => { cleanup(); store.record = null; });

describe("Media quick announcement publishing", () => {
  it("saves the announcement, publishes it, and switches it off while keeping the text", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    const user = userEvent.setup();
    render(<QueryClientProvider client={client}><QuickAnnouncementManager /></QueryClientProvider>);
    await user.type(await screen.findByLabelText("Announcement text"), "Wednesday service begins at 5:30 PM.");
    await user.click(screen.getByRole("button", { name: "Save announcement" }));
    await waitFor(() => expect(store.record?.description).toBe("Wednesday service begins at 5:30 PM."));
    expect(store.record?.id).toBe(QUICK_ANNOUNCEMENT_ID);
    expect(store.record?.content_data.enabled).toBe(false);
    await waitFor(() => expect(screen.getByRole("switch")).toBeEnabled());
    await user.click(screen.getByRole("switch"));
    await waitFor(() => expect(store.record?.content_data.enabled).toBe(true));
    await waitFor(() => expect(client.getQueryData(["quick-announcement"])).toEqual({
      message: "Wednesday service begins at 5:30 PM.", enabled: true,
    }));
    await waitFor(() => expect(screen.getByRole("switch")).toBeEnabled());
    await user.click(screen.getByRole("switch"));
    await waitFor(() => expect(client.getQueryData(["quick-announcement"])).toEqual({
      message: "Wednesday service begins at 5:30 PM.", enabled: false,
    }));
    client.clear();
  });
});