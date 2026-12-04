import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { markPageDataReady, waitPageData } from "@/lib/pageReadiness";

let keyId = 0;
const nextKey = () => `page-readiness-test-${++keyId}`;

describe("homepage data readiness", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("resolves as soon as the data is ready instead of waiting for the safety timeout", async () => {
    const key = nextKey();
    let settled = false;
    const waiting = waitPageData([key], 8000, 0).then(() => {
      settled = true;
    });

    markPageDataReady(key);
    await vi.advanceTimersByTimeAsync(0);

    expect(settled).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("resolves at the safety timeout when data never arrives", async () => {
    let settled = false;
    const waiting = waitPageData([nextKey()], 8000, 0).then(() => {
      settled = true;
    });

    await vi.advanceTimersByTimeAsync(7999);
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toBe(true);
    await waiting;
  });

  it("keeps the minimum display time on the first visit", async () => {
    const key = nextKey();
    let settled = false;
    const waiting = waitPageData([key], 8000, 1800).then(() => {
      settled = true;
    });

    markPageDataReady(key);
    await vi.advanceTimersByTimeAsync(1799);
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toBe(true);
    await waiting;
  });

  it("skips both waits when the data was ready on an earlier visit", async () => {
    const key = nextKey();
    markPageDataReady(key);
    let settled = false;

    const waiting = waitPageData([key], 8000, 1800).then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(0);

    expect(settled).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    await waiting;
  });
});
