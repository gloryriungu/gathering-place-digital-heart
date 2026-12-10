import { describe, expect, it } from "vitest";
import { isPublicWatchSectionVisible } from "@/lib/watchVisibility";

describe("public Watch section visibility", () => {
  it("hides an offline stream without a posted YouTube link", () => {
    expect(isPublicWatchSectionVisible(false, "")).toBe(false);
  });

  it("hides an offline stream even when a link remains posted", () => {
    expect(isPublicWatchSectionVisible(false, "https://www.youtube.com/watch?v=abcdefghijk")).toBe(false);
  });

  it("hides a live stream until a YouTube link is posted", () => {
    expect(isPublicWatchSectionVisible(true, "")).toBe(false);
    expect(isPublicWatchSectionVisible(true, "   ")).toBe(false);
  });

  it("shows a live stream with a posted YouTube link", () => {
    expect(isPublicWatchSectionVisible(true, "https://www.youtube.com/watch?v=abcdefghijk")).toBe(true);
  });
});