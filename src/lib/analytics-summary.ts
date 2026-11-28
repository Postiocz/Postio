import type { SupabaseClient } from "@supabase/supabase-js";

export type AnalyticsSummary = {
  impressions: number;
  engagements: number;
  likes: number;
  comments: number;
  shares: number;
  comment_likes: number;
};

export type AnalyticsSummaryRow = {
  post_id: string;
  impressions: number | null;
  engagements: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  comment_likes: number | null;
};

/**
 * Aggregates per-target analytics rows into one summary per post.
 *
 * Pure (no Supabase) so the card data can be unit-tested without a database.
 * Missing columns (e.g. `comment_likes` before migration 063 is applied) are
 * treated as 0.
 */
export function aggregateAnalyticsRows(
  rows: AnalyticsSummaryRow[],
): Map<string, AnalyticsSummary> {
  const result = new Map<string, AnalyticsSummary>();

  for (const row of rows) {
    const impressions = row.impressions ?? 0;
    const engagements = row.engagements ?? 0;
    const likes = row.likes ?? 0;
    const comments = row.comments ?? 0;
    const shares = row.shares ?? 0;
    const commentLikes = row.comment_likes ?? 0;

    const cur = result.get(row.post_id);
    if (cur) {
      result.set(row.post_id, {
        impressions: cur.impressions + impressions,
        engagements: cur.engagements + engagements,
        likes: cur.likes + likes,
        comments: cur.comments + comments,
        shares: cur.shares + shares,
        comment_likes: cur.comment_likes + commentLikes,
      });
    } else {
      result.set(row.post_id, {
        impressions,
        engagements,
        likes,
        comments,
        shares,
        comment_likes: commentLikes,
      });
    }
  }

  return result;
}

/**
 * Fetch the per-target analytics snapshot aggregated per post.
 * The analytics table is not a time-series (each post_platform_id is UNIQUE),
 * so summing rows by post_id yields the correct total across multi-target
 * posts (FB+IG = both rows).
 *
 * `select("*")` is intentional: if migration 063 (comment_likes) has not been
 * applied yet, the query still succeeds and the missing column defaults to 0.
 */
export async function fetchAnalyticsByPost(
  supabase: SupabaseClient,
  postIds: string[],
): Promise<Map<string, AnalyticsSummary>> {
  if (postIds.length === 0) return new Map();

  const { data: analyticsRows, error } = await supabase
    .from("analytics")
    .select("*")
    .in("post_id", postIds);

  if (error || !analyticsRows) return new Map();

  return aggregateAnalyticsRows(analyticsRows as AnalyticsSummaryRow[]);
}