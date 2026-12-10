import { describe, expect, it } from "vitest";
import { isQuickAnnouncementVisible, validateQuickAnnouncement } from "@/lib/quickAnnouncement";

describe("quick announcement banner", () => {
  it("shows the announcement when Media turns it on", () => {
    expect(isQuickAnnouncementVisible(true, "Sunday service begins at 9 AM.")).toBe(true);
  });
  it("hides the announcement when Media turns it off", () => {
    expect(isQuickAnnouncementVisible(false, "Sunday service begins at 9 AM.")).toBe(false);
  });
  it("does not publish an empty announcement", () => {
    expect(isQuickAnnouncementVisible(true, "  ")).toBe(false);
    expect(validateQuickAnnouncement(true, "  ")).not.toBeNull();
    expect(validateQuickAnnouncement(true, "Sunday service begins at 9 AM.")).toBeNull();
  });
  it("allows switching off without requiring announcement text", () => {
    expect(validateQuickAnnouncement(false, "")).toBeNull();
  });
});