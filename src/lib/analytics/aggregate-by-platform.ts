import {
  formatEngagementRate,
  supportsMetric,
  type AnalyticsMetric,
} from "./metric-support";

/**
 * Minimal shape of an analytics row needed for platform-level aggregation.
 * The dashboard's `AnalyticsRecord` is structurally compatible.
 */
export type PlatformAnalyticsRow = {
  post_id: string;
  post_platform_id: string | null;
  impressions: number;
  engagements: number;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  clicks: number | null;
  saves: number | null;
  comment_likes: number | null;
};

export type PlatformTarget = {
  id: string;
  platform: string;
};

export type PlatformSummary = {
  platform: string;
  /** Distinct posts with at least one analytics row for this platform. */
  posts: number;
  reach: number;
  engagements: number;
  likes: number;
  comments: number;
  commentLikes: number;
  shares: number;
  clicks: number;
  saves: number;
};

/**
 * Narrows analytics rows to the selected platforms. An empty selection means
 * "all platforms". Rows without a resolvable platform target are dropped when
 * a filter is active (they cannot match a platform chip).
 */
export function filterRowsByPlatforms<T extends PlatformAnalyticsRow>(
  rows: T[],
  targetsById: Map<string, PlatformTarget>,
  selected: readonly string[],
): T[] {
  if (selected.length === 0) return rows;

  const allowed = new Set(selected);
  return rows.filter((row) => {
    if (!row.post_platform_id) return false;
    const target = targetsById.get(row.post_platform_id);
    return !!target && allowed.has(target.platform);
  });
}

/**
 * Sums per-target analytics rows into one summary per platform.
 *
 * Pure (no Supabase) so the comparison section can be unit-tested. Rows whose
 * `post_platform_id` is missing or not present in `targetsById` are skipped.
 * Result is sorted by engagements (desc), then platform name — deterministic.
 */
export function aggregateByPlatform(
  rows: PlatformAnalyticsRow[],
  targetsById: Map<string, PlatformTarget>,
): PlatformSummary[] {
  const byPlatform = new Map<
    string,
    { summary: PlatformSummary; postIds: Set<string> }
  >();

  for (const row of rows) {
    if (!row.post_platform_id) continue;
    const target = targetsById.get(row.post_platform_id);
    if (!target) continue;

    let entry = byPlatform.get(target.platform);
    if (!entry) {
      entry = {
        summary: {
          platform: target.platform,
          posts: 0,
          reach: 0,
          engagements: 0,
          likes: 0,
          comments: 0,
          commentLikes: 0,
          shares: 0,
          clicks: 0,
          saves: 0,
        },
        postIds: new Set<string>(),
      };
      byPlatform.set(target.platform, entry);
    }

    entry.summary.reach += row.impressions ?? 0;
    entry.summary.engagements += row.engagements ?? 0;
    entry.summary.likes += row.likes ?? 0;
    entry.summary.comments += row.comments ?? 0;
    entry.summary.commentLikes += row.comment_likes ?? 0;
    entry.summary.shares += row.shares ?? 0;
    entry.summary.clicks += row.clicks ?? 0;
    entry.summary.saves += row.saves ?? 0;
    entry.postIds.add(row.post_id);
  }

  return [...byPlatform.values()]
    .map(({ summary, postIds }) => ({ ...summary, posts: postIds.size }))
    .sort(
      (a, b) =>
        b.engagements - a.engagements || a.platform.localeCompare(b.platform),
    );
}

/**
 * Engagement rate across platforms where BOTH reach and engagements are
 * supported. Platforms without support are excluded from numerator and
 * denominator, so e.g. YouTube views never skew the rate. "—" when nothing
 * can be computed or total reach is zero.
 */
export function engagementRateForPlatforms(summaries: PlatformSummary[]): string {
  let reach = 0;
  let engagements = 0;
  let anySupported = false;

  for (const summary of summaries) {
    if (!supportsMetric(summary.platform, "engagementRate")) continue;
    anySupported = true;
    reach += summary.reach;
    engagements += summary.engagements;
  }

  return formatEngagementRate(reach, engagements, anySupported);
}

/** Engagement-rate label for one platform row of the comparison table. */
export function engagementRateForPlatform(summary: PlatformSummary): string {
  return formatEngagementRate(
    summary.reach,
    summary.engagements,
    supportsMetric(summary.platform, "engagementRate"),
  );
}

/** Reads a metric value from a platform summary (all values are numbers). */
export function platformMetricValue(
  summary: PlatformSummary,
  metric: Exclude<AnalyticsMetric, "engagementRate">,
): number {
  switch (metric) {
    case "reach":
      return summary.reach;
    case "engagements":
      return summary.engagements;
    case "likes":
      return summary.likes;
    case "comments":
      return summary.comments;
    case "commentLikes":
      return summary.commentLikes;
    case "shares":
      return summary.shares;
    case "clicks":
      return summary.clicks;
    case "saves":
      return summary.saves;
  }
}