import { describe, expect, it } from "vitest";
import {
  ANALYTICS_THROTTLE_MS,
  buildFacebookMetrics,
  isThrottled,
  sumCommentLikes,
} from "./analytics-sync-logic";

describe("isThrottled", () => {
  const now = Date.parse("2026-11-28T12:00:00Z");

  it("skips a target synced less than 60 minutes ago", () => {
    const lastSyncAt = new Date(now - 30 * 60 * 1000).toISOString();
    expect(isThrottled(lastSyncAt, now, false)).toBe(true);
  });

  it("does not skip when the manual sync forces a refresh", () => {
    const lastSyncAt = new Date(now - 30 * 60 * 1000).toISOString();
    expect(isThrottled(lastSyncAt, now, true)).toBe(false);
  });

  it("does not skip once the throttle window has passed", () => {
    const lastSyncAt = new Date(now - ANALYTICS_THROTTLE_MS).toISOString();
    expect(isThrottled(lastSyncAt, now, false)).toBe(false);
  });

  it("still throttles just before the window expires", () => {
    const lastSyncAt = new Date(now - ANALYTICS_THROTTLE_MS + 1).toISOString();
    expect(isThrottled(lastSyncAt, now, false)).toBe(true);
  });

  it("does not skip a target that has never been synced", () => {
    expect(isThrottled(null, now, false)).toBe(false);
    expect(isThrottled(undefined, now, false)).toBe(false);
  });

  it("does not skip on an invalid timestamp", () => {
    expect(isThrottled("not-a-date", now, false)).toBe(false);
  });
});

describe("buildFacebookMetrics", () => {
  it("returns null when the engagement request failed", () => {
    expect(buildFacebookMetrics(null, 10, 2)).toBeNull();
  });

  it("keeps real post-level likes and comments", () => {
    expect(buildFacebookMetrics({ likes: 0, comments: 1 }, 120, 3)).toEqual({
      impressions: 120,
      engagements: 1,
      likes: 0,
      comments: 1,
      shares: 0,
      clicks: 3,
      saves: 0,
    });
  });

  it("sums likes and comments into engagements", () => {
    expect(buildFacebookMetrics({ likes: 5, comments: 2 }, 0, 0)).toMatchObject({
      engagements: 7,
      likes: 5,
      comments: 2,
    });
  });
});

describe("sumCommentLikes", () => {
  it("returns 0 for empty or missing pages", () => {
    expect(sumCommentLikes([])).toBe(0);
    expect(sumCommentLikes(null)).toBe(0);
    expect(sumCommentLikes(undefined)).toBe(0);
  });

  it("sums top-level comment likes", () => {
    expect(sumCommentLikes([{ like_count: 1 }, { like_count: 2 }])).toBe(3);
  });

  it("includes nested Facebook comments and Instagram replies", () => {
    expect(
      sumCommentLikes([
        { like_count: 1, comments: { data: [{ like_count: 2 }] } },
        { like_count: 0, replies: { data: [{ like_count: 3 }] } },
      ]),
    ).toBe(6);
  });

  it("ignores missing, invalid and negative counts", () => {
    expect(
      sumCommentLikes([
        {},
        { like_count: null },
        { like_count: Number.NaN },
        { like_count: -5 },
        { like_count: 1 },
      ]),
    ).toBe(1);
  });
});