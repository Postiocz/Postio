import { describe, it, expect } from "vitest";
import {
  METRIC_SUPPORT,
  PLATFORM_ANALYTICS_STATUS,
  PLATFORM_ORDER,
  formatEngagementRate,
  isKnownPlatform,
  metricState,
  supportsMetric,
} from "./metric-support";

describe("platform analytics status", () => {
  it("marks Facebook, Instagram and YouTube as ready", () => {
    expect(PLATFORM_ANALYTICS_STATUS.facebook).toBe("ready");
    expect(PLATFORM_ANALYTICS_STATUS.instagram).toBe("ready");
    expect(PLATFORM_ANALYTICS_STATUS.youtube).toBe("ready");
  });

  it("marks X, LinkedIn and TikTok as coming soon", () => {
    expect(PLATFORM_ANALYTICS_STATUS.x).toBe("soon");
    expect(PLATFORM_ANALYTICS_STATUS.linkedin).toBe("soon");
    expect(PLATFORM_ANALYTICS_STATUS.tiktok).toBe("soon");
  });

  it("recognises known platforms only", () => {
    expect(isKnownPlatform("facebook")).toBe(true);
    expect(isKnownPlatform("myspace")).toBe(false);
  });

  it("keeps a fixed platform order with all six platforms", () => {
    expect(PLATFORM_ORDER).toEqual([
      "facebook",
      "instagram",
      "youtube",
      "x",
      "linkedin",
      "tiktok",
    ]);
  });
});

describe("metricState", () => {
  it("returns value for metrics the fetcher provides", () => {
    expect(metricState("facebook", "reach")).toBe("value");
    expect(metricState("facebook", "clicks")).toBe("value");
    expect(metricState("facebook", "commentLikes")).toBe("value");
    expect(metricState("instagram", "shares")).toBe("value");
    expect(metricState("instagram", "saves")).toBe("value");
    expect(metricState("youtube", "reach")).toBe("value");
    expect(metricState("youtube", "likes")).toBe("value");
  });

  it("returns unavailable when the fetcher has no source", () => {
    expect(metricState("facebook", "shares")).toBe("unavailable");
    expect(metricState("facebook", "saves")).toBe("unavailable");
    expect(metricState("instagram", "clicks")).toBe("unavailable");
    // Needs instagram_manage_comments, which Postio does not request.
    expect(metricState("instagram", "commentLikes")).toBe("unavailable");
    expect(metricState("youtube", "engagements")).toBe("unavailable");
    expect(metricState("youtube", "shares")).toBe("unavailable");
    expect(metricState("youtube", "clicks")).toBe("unavailable");
    expect(metricState("youtube", "saves")).toBe("unavailable");
    expect(metricState("youtube", "commentLikes")).toBe("unavailable");
  });

  it("returns soon for platforms without an analytics fetcher", () => {
    expect(metricState("x", "likes")).toBe("soon");
    expect(metricState("linkedin", "reach")).toBe("soon");
    expect(metricState("tiktok", "comments")).toBe("soon");
    expect(metricState("unknown", "likes")).toBe("soon");
  });

  it("derives engagementRate support from reach and engagements", () => {
    expect(supportsMetric("facebook", "engagementRate")).toBe(true);
    expect(supportsMetric("instagram", "engagementRate")).toBe(true);
    expect(supportsMetric("youtube", "engagementRate")).toBe(false);
  });

  it("exposes raw support flags matching the UI contract", () => {
    expect(METRIC_SUPPORT.facebook.commentLikes).toBe(true);
    expect(METRIC_SUPPORT.instagram.commentLikes).toBe(false);
    expect(METRIC_SUPPORT.facebook.reach).toBe(true);
    expect(METRIC_SUPPORT.facebook.clicks).toBe(true);
  });
});

describe("formatEngagementRate", () => {
  it("formats a real rate with one decimal", () => {
    expect(formatEngagementRate(2, 3, true)).toBe("150.0%");
    expect(formatEngagementRate(40, 7, true)).toBe("17.5%");
  });

  it("returns a dash for unsupported metrics", () => {
    expect(formatEngagementRate(10, 2, false)).toBe("—");
  });

  it("returns a dash instead of 0% or Infinity when reach is zero", () => {
    expect(formatEngagementRate(0, 5, true)).toBe("—");
    expect(formatEngagementRate(-1, 5, true)).toBe("—");
  });

  it("returns a dash for non-finite values", () => {
    expect(formatEngagementRate(Number.NaN, 1, true)).toBe("—");
    expect(formatEngagementRate(10, Number.NaN, true)).toBe("—");
    expect(formatEngagementRate(Number.POSITIVE_INFINITY, 1, true)).toBe("—");
  });
});