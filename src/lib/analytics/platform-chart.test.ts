import { describe, it, expect } from "vitest";
import { buildPlatformChartData } from "./platform-chart";
import type { PlatformSummary } from "./aggregate-by-platform";

function summary(overrides: Partial<PlatformSummary> = {}): PlatformSummary {
  return {
    platform: "facebook",
    posts: 1,
    reach: 10,
    engagements: 5,
    likes: 3,
    comments: 2,
    commentLikes: 1,
    shares: 0,
    clicks: 4,
    saves: 0,
    ...overrides,
  };
}

describe("buildPlatformChartData", () => {
  it("returns supported values for the selected metric", () => {
    const data = buildPlatformChartData(
      [
        summary({ platform: "facebook", likes: 3 }),
        summary({ platform: "instagram", likes: 7 }),
      ],
      "likes",
    );

    expect(data.rows).toEqual([
      { platform: "facebook", value: 3, state: "value" },
      { platform: "instagram", value: 7, state: "value" },
    ]);
    expect(data.anySupported).toBe(true);
    expect(data.youtubeReachNote).toBe(false);
  });

  it("keeps a supported real zero as a value (not unavailable)", () => {
    const data = buildPlatformChartData(
      [summary({ platform: "instagram", shares: 0 })],
      "shares",
    );
    expect(data.rows[0]).toEqual({ platform: "instagram", value: 0, state: "value" });
    expect(data.anySupported).toBe(true);
  });

  it("marks an unsupported metric with null and no bar", () => {
    const data = buildPlatformChartData(
      [summary({ platform: "facebook", shares: 2 })],
      "shares",
    );
    expect(data.rows[0]).toEqual({
      platform: "facebook",
      value: null,
      state: "unavailable",
    });
    expect(data.anySupported).toBe(false);
  });

  it("respects the platform filter", () => {
    const summaries = [
      summary({ platform: "facebook", likes: 3 }),
      summary({ platform: "instagram", likes: 7 }),
    ];
    const data = buildPlatformChartData(summaries, "likes", ["instagram"]);
    expect(data.rows).toEqual([
      { platform: "instagram", value: 7, state: "value" },
    ]);
  });

  it("returns no rows when there is no data", () => {
    const data = buildPlatformChartData([], "engagements");
    expect(data.rows).toEqual([]);
    expect(data.anySupported).toBe(false);
    expect(data.youtubeReachNote).toBe(false);
  });

  it("reports when no visible platform supports the metric", () => {
    const data = buildPlatformChartData(
      [summary({ platform: "facebook" }), summary({ platform: "youtube" })],
      "shares",
    );
    expect(data.anySupported).toBe(false);
    expect(data.rows.every((row) => row.state === "unavailable")).toBe(true);
  });

  it("omits 'soon' platforms entirely", () => {
    const data = buildPlatformChartData(
      [summary({ platform: "x" }), summary({ platform: "facebook" })],
      "likes",
    );
    expect(data.rows.map((row) => row.platform)).toEqual(["facebook"]);
  });

  it("orders platforms by the fixed platform order", () => {
    const data = buildPlatformChartData(
      [
        summary({ platform: "youtube", reach: 100 }),
        summary({ platform: "facebook", reach: 10 }),
        summary({ platform: "instagram", reach: 20 }),
      ],
      "reach",
    );
    expect(data.rows.map((row) => row.platform)).toEqual([
      "facebook",
      "instagram",
      "youtube",
    ]);
  });

  it("adds the YouTube views note only for the reach metric", () => {
    const reach = buildPlatformChartData(
      [summary({ platform: "youtube", reach: 100 })],
      "reach",
    );
    expect(reach.youtubeReachNote).toBe(true);

    const likes = buildPlatformChartData(
      [summary({ platform: "youtube", likes: 4 })],
      "likes",
    );
    expect(likes.youtubeReachNote).toBe(false);
  });

  it("marks YouTube engagements unavailable (no direct metric)", () => {
    const data = buildPlatformChartData(
      [summary({ platform: "youtube", engagements: 0 })],
      "engagements",
    );
    expect(data.rows[0]).toEqual({
      platform: "youtube",
      value: null,
      state: "unavailable",
    });
  });
});