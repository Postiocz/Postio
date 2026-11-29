import { describe, it, expect } from "vitest";
import {
  aggregateByPlatform,
  engagementRateForPlatform,
  engagementRateForPlatforms,
  filterRowsByPlatforms,
  platformMetricValue,
  type PlatformAnalyticsRow,
  type PlatformTarget,
} from "./aggregate-by-platform";

function row(overrides: Partial<PlatformAnalyticsRow> = {}): PlatformAnalyticsRow {
  return {
    post_id: "p1",
    post_platform_id: "pp1",
    impressions: 0,
    engagements: 0,
    likes: 0,
    comments: 0,
    shares: 0,
    clicks: 0,
    saves: 0,
    comment_likes: 0,
    ...overrides,
  };
}

function targets(entries: Array<[string, string]>): Map<string, PlatformTarget> {
  return new Map(entries.map(([id, platform]) => [id, { id, platform }]));
}

describe("filterRowsByPlatforms", () => {
  const rows = [
    row({ post_platform_id: "fb1" }),
    row({ post_platform_id: "ig1" }),
    row({ post_platform_id: null }),
    row({ post_platform_id: "missing" }),
  ];
  const map = targets([
    ["fb1", "facebook"],
    ["ig1", "instagram"],
  ]);

  it("returns every row when the selection is empty (all platforms)", () => {
    expect(filterRowsByPlatforms(rows, map, [])).toHaveLength(4);
  });

  it("keeps only rows of the selected platforms", () => {
    const result = filterRowsByPlatforms(rows, map, ["facebook"]);
    expect(result).toHaveLength(1);
    expect(result[0].post_platform_id).toBe("fb1");
  });

  it("supports multiple selected platforms", () => {
    expect(filterRowsByPlatforms(rows, map, ["facebook", "instagram"])).toHaveLength(2);
  });

  it("drops rows without a resolvable target when filtering", () => {
    const result = filterRowsByPlatforms(rows, map, ["instagram"]);
    expect(result.every((r) => r.post_platform_id === "ig1")).toBe(true);
  });
});

describe("aggregateByPlatform", () => {
  it("returns an empty array without rows", () => {
    expect(aggregateByPlatform([], targets([["pp1", "facebook"]]))).toEqual([]);
  });

  it("sums metrics and counts distinct posts per platform", () => {
    const map = targets([
      ["fb1", "facebook"],
      ["fb2", "facebook"],
    ]);
    const result = aggregateByPlatform(
      [
        row({ post_id: "p1", post_platform_id: "fb1", impressions: 10, engagements: 3, likes: 2, comments: 1, comment_likes: 1, clicks: 2 }),
        row({ post_id: "p2", post_platform_id: "fb2", impressions: 5, engagements: 1, likes: 1, comments: 0, shares: 4 }),
      ],
      map,
    );

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      platform: "facebook",
      posts: 2,
      reach: 15,
      engagements: 4,
      likes: 3,
      comments: 1,
      commentLikes: 1,
      shares: 4,
      clicks: 2,
    });
  });

  it("treats null and missing metric values as zero", () => {
    const map = targets([["fb1", "facebook"]]);
    const result = aggregateByPlatform(
      [row({ post_platform_id: "fb1", likes: null, comments: null, shares: null, clicks: null, saves: null, comment_likes: null })],
      map,
    );
    expect(result[0].likes).toBe(0);
    expect(result[0].comments).toBe(0);
    expect(result[0].commentLikes).toBe(0);
  });

  it("skips rows without post_platform_id or without a target", () => {
    const map = targets([["fb1", "facebook"]]);
    const result = aggregateByPlatform(
      [row({ post_platform_id: null }), row({ post_platform_id: "missing" }), row({ post_platform_id: "fb1", engagements: 2 })],
      map,
    );
    expect(result).toHaveLength(1);
    expect(result[0].engagements).toBe(2);
  });

  it("sorts platforms by engagements descending, then by name", () => {
    const map = targets([
      ["fb1", "facebook"],
      ["ig1", "instagram"],
      ["yt1", "youtube"],
    ]);
    const result = aggregateByPlatform(
      [
        row({ post_platform_id: "fb1", engagements: 2 }),
        row({ post_platform_id: "ig1", engagements: 9 }),
        row({ post_platform_id: "yt1", engagements: 9 }),
      ],
      map,
    );
    expect(result.map((r) => r.platform)).toEqual(["instagram", "youtube", "facebook"]);
  });
});

describe("engagement rate", () => {
  const summary = (platform: string, reach: number, engagements: number) => ({
    platform,
    posts: 1,
    reach,
    engagements,
    likes: 0,
    comments: 0,
    commentLikes: 0,
    shares: 0,
    clicks: 0,
    saves: 0,
  });

  it("uses only platforms where reach and engagements are supported", () => {
    // YouTube reach must not inflate the denominator.
    const rate = engagementRateForPlatforms([
      summary("facebook", 10, 2),
      summary("instagram", 10, 3),
      summary("youtube", 500, 0),
    ]);
    expect(rate).toBe("25.0%");
  });

  it("returns a dash when no platform supports the rate", () => {
    expect(engagementRateForPlatforms([summary("youtube", 100, 0)])).toBe("—");
  });

  it("returns a dash when total reach is zero", () => {
    expect(engagementRateForPlatforms([summary("facebook", 0, 4)])).toBe("—");
  });

  it("returns a dash for a single unsupported platform", () => {
    expect(engagementRateForPlatform(summary("youtube", 10, 1))).toBe("—");
  });

  it("computes a single platform rate", () => {
    expect(engagementRateForPlatform(summary("facebook", 40, 7))).toBe("17.5%");
  });
});

describe("platformMetricValue", () => {
  it("reads the requested metric from a summary", () => {
    const value = {
      platform: "facebook",
      posts: 1,
      reach: 1,
      engagements: 2,
      likes: 3,
      comments: 4,
      commentLikes: 5,
      shares: 6,
      clicks: 7,
      saves: 8,
    };
    expect(platformMetricValue(value, "reach")).toBe(1);
    expect(platformMetricValue(value, "commentLikes")).toBe(5);
    expect(platformMetricValue(value, "saves")).toBe(8);
  });
});