/**
 * Pure decision helpers for the analytics sync.
 *
 * Kept free of Supabase/Graph imports so they can be unit-tested without a
 * database or network. `analytics/actions.ts` is the only consumer.
 */

/** Minimum time between two syncs of the same post_platform target. */
export const ANALYTICS_THROTTLE_MS = 60 * 60 * 1000;

/** Post-level engagement counts read from the Facebook post node. */
export type FacebookEngagement = {
  likes: number;
  comments: number;
};

/** Shape of one analytics row for a Facebook target. */
export type FacebookMetrics = {
  impressions: number;
  engagements: number;
  likes: number;
  comments: number;
  shares: number;
  clicks: number;
  saves: number;
};

/**
 * Returns true when a target was synced less than `throttleMs` ago and the
 * caller did not explicitly force a sync.
 *
 * - `force` (manual "Sync Analytics" button) always bypasses the throttle.
 * - A missing/invalid `lastSyncAt` means "never synced" → not throttled.
 */
export function isThrottled(
  lastSyncAt: string | null | undefined,
  nowMs: number,
  force: boolean,
  throttleMs: number = ANALYTICS_THROTTLE_MS,
): boolean {
  if (force) return false;
  if (!lastSyncAt) return false;

  const lastMs = new Date(lastSyncAt).getTime();
  if (Number.isNaN(lastMs)) return false;

  return nowMs - lastMs < throttleMs;
}

/**
 * Builds the Facebook metrics payload from the post-node engagement counts.
 *
 * Returns `null` when the likes/comments request failed. The caller must skip
 * the write in that case: a failed engagement request must never be stored as
 * false zeros that overwrite real numbers.
 *
 * `shares` and `saves` are not exposed by the current Facebook post node, so
 * they stay at 0 (documented behaviour, not a failed read).
 */
export function buildFacebookMetrics(
  engagement: FacebookEngagement | null,
  impressions: number,
  clicks: number,
): FacebookMetrics | null {
  if (!engagement) return null;

  const likes = engagement.likes;
  const comments = engagement.comments;

  return {
    impressions,
    engagements: likes + comments,
    likes,
    comments,
    shares: 0,
    clicks,
    saves: 0,
  };
}

/** One Graph API comment node (Facebook `comments` or Instagram `replies`). */
export type CommentLikeNode = {
  like_count?: number | null;
  comments?: { data?: CommentLikeNode[] | null } | null;
  replies?: { data?: CommentLikeNode[] | null } | null;
};

/**
 * Recursively sums `like_count` over a Graph API comments page, including
 * nested replies. Missing, invalid or negative counts are ignored.
 */
export function sumCommentLikes(nodes: CommentLikeNode[] | null | undefined): number {
  if (!Array.isArray(nodes)) return 0;

  let total = 0;
  for (const node of nodes) {
    const likes = Number(node?.like_count ?? 0);
    if (Number.isFinite(likes) && likes > 0) total += likes;

    total += sumCommentLikes(node?.comments?.data);
    total += sumCommentLikes(node?.replies?.data);
  }
  return total;
}