import { describe, expect, it } from "vitest";
import { aggregateAnalyticsRows, type AnalyticsSummaryRow } from "./analytics-summary";

function row(overrides: Partial<AnalyticsSummaryRow> & { post_id: string }): AnalyticsSummaryRow {
  return {
    impressions: 0,
    engagements: 0,
    likes: 0,
    comments: 0,
    shares: 0,
    comment_likes: 0,
    ...overrides,
  };
}

describe("aggregateAnalyticsRows", () => {
  it("returns an empty map for no rows", () => {
    expect(aggregateAnalyticsRows([]).size).toBe(0);
  });

  it("sums per-target rows into one summary per post", () => {
    const result = aggregateAnalyticsRows([
      row({ post_id: "p1", impressions: 10, engagements: 2, likes: 1, comments: 1, shares: 1, comment_likes: 1 }),
      row({ post_id: "p1", impressions: 5, engagements: 3, likes: 2, comments: 1, shares: 2, comment_likes: 0 }),
    ]);

    expect(result.get("p1")).toEqual({
      impressions: 15,
      engagements: 5,
      likes: 3,
      comments: 2,
      shares: 3,
      comment_likes: 1,
    });
  });

  it("keeps different posts separate", () => {
    const result = aggregateAnalyticsRows([
      row({ post_id: "p1", likes: 1 }),
      row({ post_id: "p2", likes: 7 }),
    ]);

    expect(result.get("p1")?.likes).toBe(1);
    expect(result.get("p2")?.likes).toBe(7);
  });

  it("treats null and missing comment_likes as 0", () => {
    const result = aggregateAnalyticsRows([
      row({ post_id: "p1", likes: 2, comments: 1, shares: null, comment_likes: null }),
      { post_id: "p1", impressions: null, engagements: null, likes: null, comments: null, shares: null, comment_likes: null },
    ]);

    expect(result.get("p1")).toEqual({
      impressions: 0,
      engagements: 0,
      likes: 2,
      comments: 1,
      shares: 0,
      comment_likes: 0,
    });
  });
});