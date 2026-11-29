/**
 * Analytics metric availability per platform — the single source of truth for
 * the Analytics UI.
 *
 * A metric is rendered as a number only when the platform's fetcher actually
 * returns it. `false` means the sync has no source for that metric (the UI
 * shows "—" with an explanation), NOT that the value is zero. Platforms whose
 * analytics fetcher is not implemented yet are "soon".
 *
 * Derived from the fetchers in `analytics/actions.ts` (verified against the
 * code, not guessed):
 *
 * - Facebook: likes/comments from the post node; `post_total_media_view_unique`
 *   (= the reach-like value stored in `impressions`) and `post_clicks` from
 *   post insights; comment likes from the comments edge (requires
 *   `pages_read_user_content`). Shares and saves have no source.
 * - Instagram: insight metrics reach/likes/comments/shares/saved/
 *   total_interactions. Clicks are not available at media level. Comment likes
 *   would require `instagram_manage_comments`, which Postio does not request,
 *   so the UI treats them as unavailable even though the fetcher still reads
 *   them (sync is intentionally unchanged).
 * - YouTube: Data API v3 statistics only — viewCount (stored as impressions /
 *   reach-like value, but it is views, not unique reach), likeCount,
 *   commentCount. No shares/clicks/saves/comment likes and no direct
 *   engagement metric.
 * - X / LinkedIn / TikTok: analytics fetcher is a TODO placeholder → "soon".
 */

export type AnalyticsPlatform =
  | "facebook"
  | "instagram"
  | "youtube"
  | "x"
  | "linkedin"
  | "tiktok";

export type AnalyticsMetric =
  | "reach"
  | "engagements"
  | "engagementRate"
  | "likes"
  | "comments"
  | "commentLikes"
  | "shares"
  | "clicks"
  | "saves";

export type MetricState = "value" | "unavailable" | "soon";

/** Fixed display order for platform chips and the breakdown table. */
export const PLATFORM_ORDER: AnalyticsPlatform[] = [
  "facebook",
  "instagram",
  "youtube",
  "x",
  "linkedin",
  "tiktok",
];

export const PLATFORM_ANALYTICS_STATUS: Record<AnalyticsPlatform, "ready" | "soon"> = {
  facebook: "ready",
  instagram: "ready",
  youtube: "ready",
  x: "soon",
  linkedin: "soon",
  tiktok: "soon",
};

type SupportMap = Record<AnalyticsMetric, boolean>;

const NO_SUPPORT: SupportMap = {
  reach: false,
  engagements: false,
  engagementRate: false,
  likes: false,
  comments: false,
  commentLikes: false,
  shares: false,
  clicks: false,
  saves: false,
};

const READY_SUPPORT: Record<"facebook" | "instagram" | "youtube", SupportMap> = {
  facebook: {
    reach: true,
    engagements: true,
    engagementRate: true, // derived: reach && engagements
    likes: true,
    comments: true,
    commentLikes: true,
    shares: false,
    clicks: true,
    saves: false,
  },
  instagram: {
    reach: true,
    engagements: true,
    engagementRate: true, // derived: reach && engagements
    likes: true,
    comments: true,
    commentLikes: false, // needs instagram_manage_comments (not requested)
    shares: true,
    clicks: false,
    saves: true,
  },
  youtube: {
    reach: true, // viewCount — views, not unique reach (note shown in UI)
    engagements: false, // fetcher hardcodes 0 ("no direct engagement metric")
    engagementRate: false,
    likes: true,
    comments: true,
    commentLikes: false,
    shares: false,
    clicks: false,
    saves: false,
  },
};

export const METRIC_SUPPORT: Record<AnalyticsPlatform, SupportMap> = {
  facebook: READY_SUPPORT.facebook,
  instagram: READY_SUPPORT.instagram,
  youtube: READY_SUPPORT.youtube,
  x: NO_SUPPORT,
  linkedin: NO_SUPPORT,
  tiktok: NO_SUPPORT,
};

export function isKnownPlatform(platform: string): platform is AnalyticsPlatform {
  return Object.prototype.hasOwnProperty.call(PLATFORM_ANALYTICS_STATUS, platform);
}

/**
 * True when the platform's fetcher provides the metric. `engagementRate` is
 * derived from reach + engagements, so it is supported only when both are.
 */
export function supportsMetric(platform: string, metric: AnalyticsMetric): boolean {
  if (!isKnownPlatform(platform)) return false;
  if (PLATFORM_ANALYTICS_STATUS[platform] === "soon") return false;

  if (metric === "engagementRate") {
    return METRIC_SUPPORT[platform].reach && METRIC_SUPPORT[platform].engagements;
  }
  return METRIC_SUPPORT[platform][metric];
}

export function metricState(platform: string, metric: AnalyticsMetric): MetricState {
  if (!isKnownPlatform(platform)) return "soon";
  if (PLATFORM_ANALYTICS_STATUS[platform] === "soon") return "soon";
  return supportsMetric(platform, metric) ? "value" : "unavailable";
}

/**
 * Formats an engagement rate, or "—" when it cannot be computed honestly:
 * unsupported metric, zero/missing reach, or a non-finite result. Never shows
 * "0.0 %" for missing reach and never Infinity/NaN.
 */
export function formatEngagementRate(
  reach: number,
  engagements: number,
  supported: boolean,
): string {
  if (!supported || !Number.isFinite(reach) || reach <= 0) return "—";
  const rate = (engagements / reach) * 100;
  if (!Number.isFinite(rate)) return "—";
  return `${rate.toFixed(1)}%`;
}