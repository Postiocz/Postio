import { supportsMetric, type AnalyticsMetric } from "./metric-support";

/**
 * Pure helpers for the "Posts Performance" section.
 *
 * They decide, per post, which metrics any of its platform targets actually
 * supports (the UI shows "—" otherwise) and derive the per-platform share and
 * the "Best platform" badge. No Supabase, no React — unit-tested separately.
 */

/** Metrics shown in the per-post summary and the per-target breakdown. */
export type PostMetricKey = Exclude<AnalyticsMetric, "engagementRate">;

export const POST_METRICS: PostMetricKey[] = [
  "reach",
  "engagements",
  "likes",
  "comments",
  "commentLikes",
  "shares",
  "clicks",
  "saves",
];

export type PostPerformanceTarget = {
  id: string;
  platform: string;
};

export type PostPerformanceRow = {
  impressions: number;
  engagements: number;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  clicks: number | null;
  saves: number | null;
  comment_likes: number | null;
};

export type PostSummary = {
  totals: Record<PostMetricKey, number>;
  /** True when at least one target platform's fetcher provides the metric. */
  supported: Record<PostMetricKey, boolean>;
};

function emptyRecord(): Record<PostMetricKey, number> {
  return {
    reach: 0,
    engagements: 0,
    likes: 0,
    comments: 0,
    commentLikes: 0,
    shares: 0,
    clicks: 0,
    saves: 0,
  };
}

function emptySupport(): Record<PostMetricKey, boolean> {
  return {
    reach: false,
    engagements: false,
    likes: false,
    comments: false,
    commentLikes: false,
    shares: false,
    clicks: false,
    saves: false,
  };
}

function rowValue(row: PostPerformanceRow, metric: PostMetricKey): number {
  switch (metric) {
    case "reach":
      return row.impressions ?? 0;
    case "engagements":
      return row.engagements ?? 0;
    case "likes":
      return row.likes ?? 0;
    case "comments":
      return row.comments ?? 0;
    case "commentLikes":
      return row.comment_likes ?? 0;
    case "shares":
      return row.shares ?? 0;
    case "clicks":
      return row.clicks ?? 0;
    case "saves":
      return row.saves ?? 0;
  }
}

/**
 * Sums the post's per-target analytics rows and tracks metric support.
 *
 * Support comes from the platform registry, not from the data: a platform that
 * provides a metric still counts as supported when its row is missing (the
 * value is then 0). A metric no target supports must be rendered as "—".
 */
export function summarizePostPerformance(
  targets: PostPerformanceTarget[],
  analyticsByTarget: Map<string, PostPerformanceRow | null | undefined>,
): PostSummary {
  const totals = emptyRecord();
  const supported = emptySupport();

  for (const target of targets) {
    const row = analyticsByTarget.get(target.id);
    for (const metric of POST_METRICS) {
      if (!supportsMetric(target.platform, metric)) continue;
      supported[metric] = true;
      if (row) totals[metric] += rowValue(row, metric);
    }
  }

  return { totals, supported };
}

/**
 * Share of one target's engagements on the post total, as a whole percentage.
 * Returns null ("—") when the platform does not provide engagements or the
 * post total is zero/unknown.
 */
export function targetShare(
  platform: string,
  engagements: number,
  postEngagements: number,
): number | null {
  if (!supportsMetric(platform, "engagements")) return null;
  if (!Number.isFinite(postEngagements) || postEngagements <= 0) return null;
  if (!Number.isFinite(engagements) || engagements < 0) return null;
  return Math.min(100, Math.round((engagements / postEngagements) * 100));
}

/**
 * Platform with the highest total engagements for this post, or null.
 *
 * Rules (per the product spec):
 * - only platforms whose fetcher supports engagements are compared (YouTube
 *   is excluded today),
 * - at least two such platforms must exist,
 * - the winning value must be > 0,
 * - ties produce no badge.
 */
export function pickBestPlatform(
  targets: PostPerformanceTarget[],
  analyticsByTarget: Map<string, PostPerformanceRow | null | undefined>,
): string | null {
  const totalsByPlatform = new Map<string, number>();

  for (const target of targets) {
    if (!supportsMetric(target.platform, "engagements")) continue;
    const row = analyticsByTarget.get(target.id);
    totalsByPlatform.set(
      target.platform,
      (totalsByPlatform.get(target.platform) ?? 0) + (row?.engagements ?? 0),
    );
  }

  if (totalsByPlatform.size < 2) return null;

  let best: string | null = null;
  let bestValue = 0;
  let tied = false;

  for (const [platform, value] of totalsByPlatform) {
    if (value > bestValue) {
      best = platform;
      bestValue = value;
      tied = false;
    } else if (value === bestValue && value > 0) {
      tied = true;
    }
  }

  if (bestValue <= 0 || tied) return null;
  return best;
}