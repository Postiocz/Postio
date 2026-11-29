import { describe, it, expect } from "vitest";
import {
  pickBestPlatform,
  summarizePostPerformance,
  targetShare,
  type PostPerformanceRow,
} from "./post-performance";

function row(overrides: Partial<PostPerformanceRow> = {}): PostPerformanceRow {
  return {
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

describe("summarizePostPerformance", () => {
  it("sums metrics across targets and marks support per registry", () => {
    const targets = [
      { id: "fb1", platform: "facebook" },
      { id: "ig1", platform: "instagram" },
    ];
    const rows = new Map([
      ["fb1", row({ impressions: 10, engagements: 3, likes: 2, comments: 1, comment_likes: 1, clicks: 4 })],
      ["ig1", row({ impressions: 40, engagements: 5, likes: 4, comments: 1, shares: 2, saves: 3 })],
    ]);

    const summary = summarizePostPerformance(targets, rows);
    expect(summary.totals.reach).toBe(50);
    expect(summary.totals.engagements).toBe(8);
    expect(summary.totals.likes).toBe(6);
    expect(summary.totals.comments).toBe(2);
    expect(summary.totals.commentLikes).toBe(1);
    expect(summary.totals.shares).toBe(2); // only Instagram provides shares
    expect(summary.totals.saves).toBe(3); // only Instagram provides saves
    expect(summary.totals.clicks).toBe(4); // only Facebook provides clicks

    expect(summary.supported.shares).toBe(true);
    expect(summary.supported.saves).toBe(true);
    expect(summary.supported.clicks).toBe(true);
    expect(summary.supported.commentLikes).toBe(true);
  });

  it("marks metrics unsupported when no target platform provides them", () => {
    const summary = summarizePostPerformance(
      [{ id: "fb1", platform: "facebook" }],
      new Map([["fb1", row({ shares: 0, saves: 0 })]]),
    );
    expect(summary.supported.shares).toBe(false);
    expect(summary.supported.saves).toBe(false);
    expect(summary.totals.shares).toBe(0);
  });

  it("excludes YouTube engagements and its hardcoded zeros", () => {
    const summary = summarizePostPerformance(
      [{ id: "yt1", platform: "youtube" }],
      new Map([["yt1", row({ impressions: 100, engagements: 0, likes: 3, comments: 2 })]]),
    );
    expect(summary.supported.engagements).toBe(false);
    expect(summary.supported.shares).toBe(false);
    expect(summary.supported.clicks).toBe(false);
    expect(summary.totals.engagements).toBe(0);
    expect(summary.totals.likes).toBe(3);
    expect(summary.totals.comments).toBe(2);
  });

  it("keeps support when a target has no analytics row yet", () => {
    const summary = summarizePostPerformance(
      [{ id: "fb1", platform: "facebook" }],
      new Map(),
    );
    expect(summary.supported.likes).toBe(true);
    expect(summary.totals.likes).toBe(0);
  });

  it("returns zeroed values for a post without targets", () => {
    const summary = summarizePostPerformance([], new Map());
    expect(summary.totals).toEqual({
      reach: 0,
      engagements: 0,
      likes: 0,
      comments: 0,
      commentLikes: 0,
      shares: 0,
      clicks: 0,
      saves: 0,
    });
    expect(summary.supported.shares).toBe(false);
  });
});

describe("targetShare", () => {
  it("returns a rounded percentage", () => {
    expect(targetShare("facebook", 4, 10)).toBe(40);
    expect(targetShare("instagram", 3, 10)).toBe(30);
  });

  it("returns 0 for a supported platform with no engagements", () => {
    expect(targetShare("facebook", 0, 10)).toBe(0);
  });

  it("returns null when the post total is zero or unknown", () => {
    expect(targetShare("facebook", 4, 0)).toBeNull();
    expect(targetShare("facebook", 4, Number.NaN)).toBeNull();
  });

  it("returns null when the platform does not support engagements", () => {
    expect(targetShare("youtube", 4, 10)).toBeNull();
    expect(targetShare("x", 4, 10)).toBeNull();
  });

  it("never exceeds 100%", () => {
    expect(targetShare("facebook", 20, 10)).toBe(100);
  });
});

describe("pickBestPlatform", () => {
  const targets = [
    { id: "fb1", platform: "facebook" },
    { id: "ig1", platform: "instagram" },
  ];

  it("picks the platform with the highest engagements", () => {
    const rows = new Map([
      ["fb1", row({ engagements: 5 })],
      ["ig1", row({ engagements: 9 })],
    ]);
    expect(pickBestPlatform(targets, rows)).toBe("instagram");
  });

  it("returns null on a tie", () => {
    const rows = new Map([
      ["fb1", row({ engagements: 5 })],
      ["ig1", row({ engagements: 5 })],
    ]);
    expect(pickBestPlatform(targets, rows)).toBeNull();
  });

  it("returns null with only one supported platform", () => {
    const rows = new Map([["fb1", row({ engagements: 5 })]]);
    expect(pickBestPlatform([{ id: "fb1", platform: "facebook" }], rows)).toBeNull();
  });

  it("returns null when the highest value is zero", () => {
    const rows = new Map([
      ["fb1", row({ engagements: 0 })],
      ["ig1", row({ engagements: 0 })],
    ]);
    expect(pickBestPlatform(targets, rows)).toBeNull();
  });

  it("ignores YouTube even when its raw value is highest", () => {
    const rows = new Map([
      ["fb1", row({ engagements: 5 })],
      ["ig1", row({ engagements: 3 })],
      ["yt1", row({ engagements: 100 })],
    ]);
    const result = pickBestPlatform(
      [...targets, { id: "yt1", platform: "youtube" }],
      rows,
    );
    expect(result).toBe("facebook");
  });

  it("returns null when YouTube is the only other platform", () => {
    const rows = new Map([
      ["fb1", row({ engagements: 5 })],
      ["yt1", row({ engagements: 100 })],
    ]);
    const result = pickBestPlatform(
      [{ id: "fb1", platform: "facebook" }, { id: "yt1", platform: "youtube" }],
      rows,
    );
    expect(result).toBeNull();
  });

  it("sums multiple targets of the same platform", () => {
    const rows = new Map([
      ["fb1", row({ engagements: 3 })],
      ["fb2", row({ engagements: 4 })],
      ["ig1", row({ engagements: 6 })],
    ]);
    const result = pickBestPlatform(
      [
        { id: "fb1", platform: "facebook" },
        { id: "fb2", platform: "facebook" },
        { id: "ig1", platform: "instagram" },
      ],
      rows,
    );
    expect(result).toBe("facebook");
  });
});