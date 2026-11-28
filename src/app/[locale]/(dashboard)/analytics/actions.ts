"use server";

import { createClient, createAdminClient } from "@/lib/supabase/server";
import { getValidYouTubeAccessToken } from "@/lib/actions/publish-youtube";
import { logger } from "@/lib/logger";
import {
  buildFacebookMetrics,
  isThrottled,
  sumCommentLikes,
  type CommentLikeNode,
} from "@/lib/analytics-sync-logic";

/**
 * Fetch a breakdown of posts by internal tags for the analytics page.
 *
 * Returns an array of `{ tag, count, percentage, statusBreakdown }` sorted by
 * count descending. Limited to top 10 tags; the rest are aggregated into "Other".
 *
 * @param days - number of days to look back (7 | 30 | 90 | undefined = all)
 */
export async function getTagBreakdown(days?: number): Promise<{
  success: boolean;
  data?: {
    tags: {
      id: string;
      name: string;
      color: string;
      count: number;
      percentage: number;
      statusBreakdown: Record<string, number>;
      platformBreakdown: Record<string, number>;
    }[];
    total: number;
  };
  error?: string;
}> {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return { success: false, error: "Unauthorized" };
  }

  // Step 1: Get post_ids created within the time window
  let postQuery = supabase
    .from("posts")
    .select("id, created_at")
    .eq("user_id", user.id);

  if (days) {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);
    postQuery = postQuery.gte("created_at", cutoff.toISOString());
  }

  const { data: postsInWindow, error: postsErr } = await postQuery;

  if (postsErr || !postsInWindow) {
    return { success: false, error: postsErr?.message ?? "Failed to fetch posts" };
  }

  const postIds = postsInWindow.map((p) => p.id);

  if (postIds.length === 0) {
    return { success: true, data: { tags: [], total: 0 } };
  }

  // Step 2: Get all post_tags for these posts (with tag info via join)
  const { data: postTagRows, error: ptErr } = await supabase
    .from("post_tags")
    .select("post_id, tag_id")
    .eq("user_id", user.id)
    .in("post_id", postIds);

  if (ptErr || !postTagRows) {
    return { success: false, error: ptErr?.message ?? "Failed to fetch post_tags" };
  }

  // Step 3: Get tag details for all unique tag_ids
  const uniqueTagIds = [...new Set(postTagRows.map((r) => r.tag_id))];

  if (uniqueTagIds.length === 0) {
    return { success: true, data: { tags: [], total: 0 } };
  }

  const { data: tagDetails, error: tagsErr } = await supabase
    .from("tags")
    .select("id, name, color")
    .eq("user_id", user.id)
    .in("id", uniqueTagIds);

  if (tagsErr || !tagDetails) {
    return { success: false, error: tagsErr?.message ?? "Failed to fetch tags" };
  }

  const tagMap = new Map(tagDetails.map((t) => [t.id, t]));

  // Step 4: Aggregate counts per tag
  const countMap = new Map<string, number>();
  for (const row of postTagRows) {
    countMap.set(row.tag_id, (countMap.get(row.tag_id) ?? 0) + 1);
  }

  // Total = unique posts that have at least one tag (a post with 2 tags counts once per tag
  // for the tag breakdown, but total is sum of all tag assignments for percentage calc)
  const totalTagAssignments = postTagRows.length;

  // Step 5: Get status + platform breakdown per tag
  // For each tag, get the posts and their post_platforms data
  const tagPostIds = new Map<string, string[]>();
  for (const row of postTagRows) {
    const ids = tagPostIds.get(row.tag_id) ?? [];
    ids.push(row.post_id);
    tagPostIds.set(row.tag_id, ids);
  }

  const statusBreakdowns = new Map<string, Record<string, number>>();
  const platformBreakdowns = new Map<string, Record<string, number>>();

  // Fetch post_platforms for all posts in window (single query).
  // post_platforms has no user_id column — filter by post_ids (already scoped to user above).
  const { data: ppRows, error: ppErr } = await supabase
    .from("post_platforms")
    .select("post_id, status, platform")
    .in("post_id", postIds);

  if (!ppErr && ppRows) {
    // Build lookup: postId → Set<status>, postId → Set<platform>
    const postStatuses = new Map<string, Set<string>>();
    const postPlatforms = new Map<string, Set<string>>();

    for (const pp of ppRows) {
      postStatuses.set(pp.post_id, (postStatuses.get(pp.post_id) ?? new Set()).add(pp.status));
      postPlatforms.set(pp.post_id, (postPlatforms.get(pp.post_id) ?? new Set()).add(pp.platform));
    }

    // Aggregate per tag
    for (const [tagId, ids] of tagPostIds) {
      const statusCounts: Record<string, number> = {};
      const platformCounts: Record<string, number> = {};

      for (const postId of ids) {
        const statuses = postStatuses.get(postId);
        if (statuses) {
          for (const s of statuses) {
            statusCounts[s] = (statusCounts[s] ?? 0) + 1;
          }
        } else {
          statusCounts["draft"] = (statusCounts["draft"] ?? 0) + 1;
        }

        const platforms = postPlatforms.get(postId);
        if (platforms) {
          for (const p of platforms) {
            platformCounts[p] = (platformCounts[p] ?? 0) + 1;
          }
        }
      }

      statusBreakdowns.set(tagId, statusCounts);
      platformBreakdowns.set(tagId, platformCounts);
    }
  }

  // Step 6: Build result array sorted by count desc, top 10 + "Other"
  const entries = [...countMap.entries()]
    .filter(([tagId]) => tagMap.has(tagId)) // only tags that exist
    .sort((a, b) => b[1] - a[1]);

  const topN = 10;
  const topEntries = entries.slice(0, topN);
  const otherCount = entries.slice(topN).reduce((sum, [, c]) => sum + c, 0);

  const resultTags = topEntries.map(([tagId, count]) => {
    const tag = tagMap.get(tagId)!;
    return {
      id: tag.id,
      name: tag.name,
      color: tag.color,
      count,
      percentage: totalTagAssignments > 0 ? (count / totalTagAssignments) * 100 : 0,
      statusBreakdown: statusBreakdowns.get(tagId) ?? {},
      platformBreakdown: platformBreakdowns.get(tagId) ?? {},
    };
  });

  if (otherCount > 0) {
    resultTags.push({
      id: "__other__",
      name: "Other", // will be translated in component
      color: "#71717A",
      count: otherCount,
      percentage: totalTagAssignments > 0 ? (otherCount / totalTagAssignments) * 100 : 0,
      statusBreakdown: {},
      platformBreakdown: {},
    });
  }

  return { success: true, data: { tags: resultTags, total: totalTagAssignments } };
}

// ============================================================
// Types
// ============================================================

type AnalyticsMetrics = {
  impressions: number;
  engagements: number;
  likes: number;
  comments: number;
  shares: number;
  clicks: number;
  saves: number;
  /**
   * Sum of likes on the post/media comments. Optional on purpose: `undefined`
   * means the comment-likes request failed or is not supported yet, and the
   * upsert must keep the existing value instead of writing a false zero.
   */
  comment_likes?: number;
};

const ZERO_METRICS: AnalyticsMetrics = {
  impressions: 0, engagements: 0, likes: 0, comments: 0, shares: 0, clicks: 0, saves: 0, comment_likes: 0,
};

type SocialAccountRow = {
  id: string;
  user_id: string;
  platform: string;
  access_token: string | null;
  token_expires_at: string | null;
  metadata: Record<string, unknown> | null;
  platform_id: string | null;
};

type PostPlatformRow = {
  id: string;
  post_id: string;
  platform: string;
  status: string;
  account_id: string | null;
  external_id: string | null;
  last_sync_at: string | null;
};

/** True when every metric is zero (used by the zero-overwrite guard). */
function isEmptyMetrics(m: AnalyticsMetrics): boolean {
  return (
    m.impressions === 0 &&
    m.engagements === 0 &&
    m.likes === 0 &&
    m.comments === 0 &&
    m.shares === 0 &&
    m.clicks === 0 &&
    m.saves === 0 &&
    (m.comment_likes ?? 0) === 0
  );
}

/**
 * True when an existing analytics row (per-target, keyed by post_platform_id)
 * already contains non-zero data. Overwriting such a row with zeros would
 * destroy real engagement numbers, so these rows are guarded.
 */
function hasNonZeroData(existing: AnalyticsMetrics): boolean {
  return (
    existing.impressions > 0 ||
    existing.engagements > 0 ||
    existing.likes > 0 ||
    existing.comments > 0 ||
    existing.shares > 0 ||
    existing.clicks > 0 ||
    existing.saves > 0 ||
    (existing.comment_likes ?? 0) > 0
  );
}

// ============================================================
// Orchestrator — syncAnalyticsInsights
// ============================================================

/**
 * Main orchestrator that fetches real analytics from social APIs and
 * upserts them into the `analytics` table.
 *
 * Per-target model (migration 060/061): EVERY post_platforms row is stored
 * as its OWN analytics row, keyed by `post_platform_id` — no more summing
 * FB+IG into a single per-post row. Each target is fetched with the exact
 * social account it was published to (`pp.account_id`), which also fixes
 * the previous multi-account bug where all posts of one platform shared the
 * first active account's token.
 *
 * Zero-overwrite guard (per-target): if a target already has non-zero
 * analytics data and the fresh fetch returns all zeros, the write is SKIPPED
 * so a flaky API response never wipes real numbers. Fresh targets (no row
 * yet) are always written, even with zeros.
 */
export async function syncAnalyticsInsights(force = false): Promise<{
  success: boolean;
  data?: { synced: number; skipped: number; errors: number };
  error?: string;
}> {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return { success: false, error: "Unauthorized" };
  }

  // Use admin client for DB writes (bypasses RLS in server actions)
  const admin = createAdminClient();

  // Get this user's post_ids first (post_platforms has no user_id column)
  const { data: userPosts, error: userPostsErr } = await admin
    .from("posts")
    .select("id")
    .eq("user_id", user.id);

  if (userPostsErr || !userPosts) {
    return { success: false, error: userPostsErr?.message ?? "Failed to fetch user posts" };
  }

  const userPostIds = userPosts.map((p) => p.id);
  if (userPostIds.length === 0) {
    return { success: true, data: { synced: 0, skipped: 0, errors: 0 } };
  }

  // B2: Load published post_platforms with external_id for this user's posts
  const { data: ppRows, error: ppErr } = await admin
    .from("post_platforms")
    .select("id, post_id, platform, status, account_id, external_id, last_sync_at")
    .in("post_id", userPostIds)
    .eq("status", "published")
    .not("external_id", "is", null);

  if (ppErr || !ppRows) {
    return { success: false, error: ppErr?.message ?? "Failed to fetch post_platforms" };
  }

  if (ppRows.length === 0) {
    return { success: true, data: { synced: 0, skipped: 0, errors: 0 } };
  }

  // Load all social accounts for this user once
  const { data: accounts, error: accErr } = await admin
    .from("social_accounts")
    .select("id, user_id, platform, access_token, token_expires_at, metadata, platform_id")
    .eq("user_id", user.id)
    .eq("is_active", true);

  if (accErr || !accounts) {
    return { success: false, error: accErr?.message ?? "Failed to fetch social accounts" };
  }

  // Account lookup by exact id — per-target fetch uses the account the row
  // was actually published to (`pp.account_id`), not a per-platform guess.
  const accountById = new Map<string, SocialAccountRow>();
  for (const acc of accounts) {
    accountById.set(acc.id, acc as SocialAccountRow);
  }

  // B3: Throttle — skip items synced < 60 min ago unless the user forced a
  // manual sync from the "Sync Analytics" button (force = true).

  let synced = 0;
  let skipped = 0;
  let errors = 0;

  // Per-target fetched metrics: post_platform_id → { post_id, platform, metrics }
  const fetchedTargets = new Map<
    string,
    { post_id: string; platform: string; metrics: AnalyticsMetrics }
  >();
  // Track which post_platform rows need last_sync_at update
  const updatedRows = new Set<string>();

  for (const pp of ppRows as PostPlatformRow[]) {
    // B3: Throttle check (manual sync passes force=true and bypasses it)
    if (isThrottled(pp.last_sync_at, Date.now(), force)) {
      skipped++;
      continue;
    }

    // Get access token for THIS target's account. Legacy rows without
    // account_id fall back to the first active account of the platform.
    const account =
      (pp.account_id ? accountById.get(pp.account_id) : undefined) ??
      accounts.find((a) => a.platform === pp.platform) ??
      undefined;

    if (!account || !account.access_token) {
      logger.debug(`[Analytics] Skipping ${pp.platform} for post_platform ${pp.id}: no active account or token`);
      skipped++;
      continue;
    }

    // Fetch metrics based on platform
    let metrics: AnalyticsMetrics | null = null;

    try {
      if (pp.platform === "facebook" || pp.platform === "instagram") {
        metrics = await fetchMetaInsights({
          accessToken: account.access_token!,
          externalId: pp.external_id!,
          platform: pp.platform as "facebook" | "instagram",
        });
      } else if (pp.platform === "youtube") {
        metrics = await fetchYouTubeInsights({
          account,
          videoId: pp.external_id!,
        });
      } else {
        // X / LinkedIn / TikTok placeholders
        logger.debug(`[Analytics] TODO: ${pp.platform} insights not implemented — skipping post_platform ${pp.id}`);
        skipped++;
        continue;
      }
    } catch (err) {
      logger.error(`[Analytics] Error fetching ${pp.platform} for post_platform ${pp.id}:`, err);
      errors++;
      continue;
    }

    if (!metrics) {
      // Nothing readable for this target — logged in detail by the fetcher above.
      logger.error(
        `[Analytics] No metrics returned for ${pp.platform} post_platform ${pp.id} — row skipped (see the API log line above for the exact cause).`
      );
      skipped++;
      continue;
    }

    fetchedTargets.set(pp.id, { post_id: pp.post_id, platform: pp.platform, metrics });
    updatedRows.add(pp.id);
  }

  const now = new Date().toISOString();

  // Per-target zero-overwrite guard: load existing analytics rows for all
  // targets we just fetched, then skip writes that would replace non-zero
  // data with all-zero values.
  if (fetchedTargets.size > 0) {
    const targetIds = [...fetchedTargets.keys()];

    const { data: existingRows } = await admin
      .from("analytics")
      .select("post_platform_id, impressions, engagements, likes, comments, shares, clicks, saves, comment_likes")
      .in("post_platform_id", targetIds);

    const existingByTarget = new Map<string, AnalyticsMetrics>();
    for (const row of existingRows ?? []) {
      if (!row.post_platform_id) continue;
      existingByTarget.set(row.post_platform_id, {
        impressions: row.impressions,
        engagements: row.engagements,
        likes: row.likes ?? 0,
        comments: row.comments ?? 0,
        shares: row.shares ?? 0,
        clicks: row.clicks ?? 0,
        saves: row.saves ?? 0,
        comment_likes: row.comment_likes ?? 0,
      });
    }

    for (const [ppId, { post_id, metrics }] of fetchedTargets) {
      const existing = existingByTarget.get(ppId);

      // Guard: skip when fresh data is all zeros but the target already has
      // real (non-zero) numbers — a broken API call must not wipe them.
      if (existing && isEmptyMetrics(metrics) && hasNonZeroData(existing)) {
        logger.debug(
          `[Analytics] Guard: existing non-zero analytics for post_platform ${ppId}, fetched metrics are all zeros — skip overwrite`,
        );
        skipped++;
        updatedRows.delete(ppId);
        continue;
      }

      // Upsert one row per target (per-target model).
      const { error: upsertErr } = await admin
        .from("analytics")
        .upsert(
          {
            post_id,
            post_platform_id: ppId,
            impressions: metrics.impressions,
            engagements: metrics.engagements,
            likes: metrics.likes,
            comments: metrics.comments,
            shares: metrics.shares,
            clicks: metrics.clicks,
            saves: metrics.saves,
            // Undefined = comment-likes request failed / not supported:
            // omit the column so an upsert keeps the existing value.
            ...(metrics.comment_likes !== undefined
              ? { comment_likes: metrics.comment_likes }
              : {}),
            recorded_at: now,
          },
          { onConflict: "post_platform_id" }
        );

      if (upsertErr) {
        logger.error(`[Analytics] Upsert failed for post_platform ${ppId}:`, upsertErr.message);
        errors++;
      } else {
        synced++;
      }
    }
  }

  // B10: Update last_sync_at in post_platforms for synced rows
  if (updatedRows.size > 0) {
    const { error: syncUpdateErr } = await admin
      .from("post_platforms")
      .update({ last_sync_at: now })
      .in("id", [...updatedRows]);

    if (syncUpdateErr) {
      logger.error("[Analytics] Failed to update last_sync_at:", syncUpdateErr.message);
    }
  }

  return { success: true, data: { synced, skipped, errors } };
}

// ============================================================
// B4 — Meta Graph API fetcher (Facebook + Instagram)
// ============================================================

/**
 * Mask any access token that Meta echoes back inside error bodies / paging URLs,
 * so we never write a live credential into the logs.
 */
function redactAccessTokenInBody(raw: string): string {
  return raw.replace(/access_token=[^&\s"'\\]+/g, "access_token=***REDACTED***");
}

/**
 * Facebook Page-post engagement counts (likes / comments).
 *
 * These are NOT insights metrics and the `/{post-id}/insights` endpoint can NOT
 * deliver them — verified live against Graph API v26.0 (2026-09-27, Postio Page
 * token) with these exact results:
 *
 *   GET /{post-id}?fields=likes.summary(total_count).limit(0)
 *     → 200 {"likes":{"data":[],"summary":{"total_count":2}}}   ✅ real likes
 *   GET /{post-id}?fields=comments.summary(total_count).limit(0)
 *     → 200 {"comments":{"data":[],"summary":{"total_count":2}}} ✅ real comments
 *   GET /{post-id}?fields=reactions...  → 400 (#100) nonexisting field (reactions)
 *   GET /{post-id}?fields=shares        → 400 (#100) nonexisting field (shares)
 *   GET /{post-id}?fields=sharedposts…  → 400 (#100) nonexisting field (sharedposts)
 *
 * IMPORTANT: a single unknown field makes Meta fail the WHOLE request with 400,
 * so only the two verified fields are requested here. Adding `shares`/`reactions`
 * next to them silently killed the likes/comments numbers before.
 */
async function fetchFacebookPostEngagement(params: {
  accessToken: string;
  nodeId: string;
}): Promise<{ likes: number; comments: number } | null> {
  const { accessToken, nodeId } = params;

  const fields =
    "id,likes.summary(total_count).limit(0),comments.summary(total_count).limit(0)";
  const url = `https://graph.facebook.com/v26.0/${encodeURIComponent(
    nodeId
  )}?fields=${fields}&access_token=${accessToken}`;

  try {
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    const rawBody = await response.text();

    if (!response.ok) {
      // logger.error (not warn) on purpose — logger suppresses warn/debug in
      // production, and a silent zero here is exactly the bug we are fixing.
      logger.error(
        `[Analytics] Facebook engagement fields ${response.status} for ${nodeId}: ${redactAccessTokenInBody(rawBody)}`
      );
      return null;
    }

    const body = (() => {
      try {
        return JSON.parse(rawBody) as {
          likes?: { summary?: { total_count?: number } };
          comments?: { summary?: { total_count?: number } };
        };
      } catch {
        return null;
      }
    })();

    if (!body) {
      logger.error(`[Analytics] Facebook engagement fields: unparsable body for ${nodeId}`);
      return null;
    }

    const likes = Number(body.likes?.summary?.total_count ?? 0);
    const comments = Number(body.comments?.summary?.total_count ?? 0);

    logger.debug(
      `[Analytics] Facebook engagement for ${nodeId}: likes=${likes} comments=${comments}`
    );

    return { likes, comments };
  } catch (err) {
    logger.error(`[Analytics] Facebook engagement fields request failed for ${nodeId}:`, err);
    return null;
  }
}

/** Hard cap on comment pagination per post/media (10 × 100 = 1000 comments). */
const COMMENT_LIKES_MAX_PAGES = 10;

type MetaCommentsPage = {
  data?: CommentLikeNode[];
  paging?: { next?: string };
};

/**
 * Sums likes on the comments of a Facebook post or Instagram media.
 *
 * Facebook comments expose `like_count`; Instagram comments expose
 * `like_count` plus `replies`. Both are paginated, so we follow
 * `paging.next` up to a safety cap. Returns null on failure so the caller can
 * omit the column instead of writing a false zero.
 */
async function fetchMetaCommentLikes(params: {
  accessToken: string;
  nodeId: string;
  platform: "facebook" | "instagram";
}): Promise<number | null> {
  const { accessToken, nodeId, platform } = params;
  const fields =
    platform === "facebook"
      ? "like_count,comments.limit(100){like_count}"
      : "like_count,replies.limit(100){like_count}";

  let url: string | null =
    `https://graph.facebook.com/v26.0/${encodeURIComponent(nodeId)}/comments` +
    `?fields=${fields}&limit=100&access_token=${encodeURIComponent(accessToken)}`;

  let total = 0;
  let pages = 0;

  try {
    while (url && pages < COMMENT_LIKES_MAX_PAGES) {
      const response = await fetch(url, { headers: { Accept: "application/json" } });
      const rawBody = await response.text();

      if (!response.ok) {
        logger.error(
          `[Analytics] ${platform} comment likes ${response.status} for ${nodeId}: ${redactAccessTokenInBody(rawBody)}`
        );
        return null;
      }

      let body: MetaCommentsPage | null = null;
      try {
        body = JSON.parse(rawBody) as MetaCommentsPage;
      } catch {
        body = null;
      }

      if (!body) {
        logger.error(`[Analytics] ${platform} comment likes: unparsable body for ${nodeId}`);
        return null;
      }

      total += sumCommentLikes(body.data ?? []);
      url = body.paging?.next ?? null;
      pages++;
    }
  } catch (err) {
    logger.error(`[Analytics] ${platform} comment likes request failed for ${nodeId}:`, err);
    return null;
  }

  if (url) {
    logger.info(
      `[Analytics] ${platform} comment likes: pagination capped at ${COMMENT_LIKES_MAX_PAGES} pages for ${nodeId}`
    );
  }

  return total;
}

async function fetchMetaInsights(params: {
  accessToken: string;
  externalId: string;
  platform: "facebook" | "instagram";
}): Promise<AnalyticsMetrics | null> {
  const { accessToken, externalId, platform } = params;

  // IG external_id = "shortcode|media_id" (new posts) → /insights needs the media_id.
  // Mirrors resolveMetaReconcileId (posts.ts) / deleteFromMeta (publish.ts).
  const nodeId = (() => {
    if (platform === "instagram") {
      const pipeIdx = externalId.indexOf("|");
      if (pipeIdx > 0) {
        const mediaId = externalId.slice(pipeIdx + 1).trim();
        if (mediaId) return mediaId;
      }
    }
    return externalId;
  })();

  // IG: media-level insights metrics (verified 200 OK on a live media node for
  // v26.0): reach, likes, comments, shares, saved, total_interactions.
  // FB: Page-post insights metrics for v26.0 — post_clicks,
  // post_total_media_view_unique, post_media_view (need period=lifetime).
  // NOTE (verified live 2026-09-27): for the Postio Page/token these FB metrics
  // come back as HTTP 200 + `{"data":[]}` (empty dataset = no insight access),
  // so FB reach/clicks are best-effort only. FB likes/comments are therefore
  // read from the post node in fetchFacebookPostEngagement, not from insights.
  const metricNames =
    platform === "instagram"
      ? ["reach", "likes", "comments", "shares", "saved", "total_interactions"]
      : ["post_clicks", "post_total_media_view_unique", "post_media_view"];

  const periodParam = platform === "facebook" ? "&period=lifetime" : "";
  const url = `https://graph.facebook.com/v26.0/${encodeURIComponent(nodeId)}/insights?metric=${metricNames.join(",")}${periodParam}&access_token=${accessToken}`;

  // Insights are read best-effort: Meta answers HTTP 200 with `{"data":[]}` when
  // the app/token has no access to post insights (documented: "An empty dataset
  // is returned…"), which used to end up as silent zeros in the UI. Every
  // failure mode is now logged with status + body instead.
  let insightsOk = false;
  const metricMap = new Map<string, number>();

  try {
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    const rawBody = await response.text();

    if (!response.ok) {
      logger.error(
        `[Analytics] Meta insights ${response.status} for ${platform}/${nodeId}: ${redactAccessTokenInBody(rawBody)}`
      );
    } else {
      insightsOk = true;
      const body = (() => {
        try {
          return JSON.parse(rawBody) as {
            data?: { name?: string; values?: { value?: unknown }[] }[];
          };
        } catch {
          return null;
        }
      })();
      const values = body?.data ?? [];

      for (const item of values) {
        const rawValue = item.values?.[0]?.value ?? 0;
        const val = typeof rawValue === "number" ? rawValue : Number(rawValue) || 0;
        if (item.name) metricMap.set(item.name, val);
      }

      if (values.length === 0) {
        logger.error(
          `[Analytics] Meta insights returned an EMPTY dataset (HTTP 200, data: []) for ${platform}/${nodeId}` +
            ` — the app or token has no access to post insights, so reach/clicks stay 0. This is NOT a valid zero.`
        );
      }
    }
  } catch (err) {
    logger.error(`[Analytics] Meta insights request failed for ${platform}/${nodeId}:`, err);
  }

  if (platform === "instagram") {
    // IG has no second source for likes/comments — without insights there is
    // nothing to report, so skip the write instead of storing fake zeros.
    if (!insightsOk) {
      logger.error(
        `[Analytics] Instagram: no insights readable for media ${nodeId} — write skipped (no fallback source).`
      );
      return null;
    }

    const comments = metricMap.get("comments") ?? 0;
    const commentLikes = comments > 0
      ? await fetchMetaCommentLikes({ accessToken, nodeId, platform: "instagram" })
      : 0;

    return {
      // Media-level IG insights have no separate "impressions" metric —
      // Reach (unique accounts) is the only reach-like value we request.
      impressions: metricMap.get("reach") ?? 0,
      engagements: metricMap.get("total_interactions") ?? 0,
      likes: metricMap.get("likes") ?? 0,
      comments,
      shares: metricMap.get("shares") ?? 0,
      // link_clicks is not available on the media-level endpoint, so clicks
      // are 0 for Instagram (account-level only).
      clicks: 0,
      saves: metricMap.get("saved") ?? 0,
      ...(commentLikes !== null ? { comment_likes: commentLikes } : {}),
    };
  }

  // Facebook: likes/comments come from the post node (NOT from insights — see
  // fetchFacebookPostEngagement above, verified live against v26.0).
  const engagement = await fetchFacebookPostEngagement({ accessToken, nodeId });

  // A failed likes/comments request must not be stored as false zeros. If the
  // post node is unreadable, skip the whole target and leave existing data
  // untouched (the caller logs the skip).
  const facebookMetrics = buildFacebookMetrics(
    engagement,
    metricMap.get("post_total_media_view_unique") ?? 0,
    metricMap.get("post_clicks") ?? 0,
  );

  if (!facebookMetrics) {
    logger.error(
      `[Analytics] Facebook: engagement (likes/comments) unreadable for post ${nodeId}` +
        ` — row skipped so real numbers are never overwritten with zeros.`
    );
    return null;
  }

  const commentLikes = facebookMetrics.comments > 0
    ? await fetchMetaCommentLikes({ accessToken, nodeId, platform: "facebook" })
    : 0;

  return {
    ...facebookMetrics,
    ...(commentLikes !== null ? { comment_likes: commentLikes } : {}),
  };
}

// ============================================================
// B5 — YouTube Data API v3 fetcher
// ============================================================

async function fetchYouTubeInsights(params: {
  account: SocialAccountRow;
  videoId: string;
}): Promise<AnalyticsMetrics | null> {
  const { account, videoId } = params;

  // Get valid (possibly refreshed) access token
  const tokenResult = await getValidYouTubeAccessToken({ account });
  if (!tokenResult.success || !tokenResult.accessToken) {
    logger.warn(`[Analytics] YouTube token error: ${(tokenResult as { error: string }).error}`);
    return null;
  }

  const url = `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${encodeURIComponent(videoId)}&maxResults=1`;

  try {
    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${tokenResult.accessToken}`,
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      logger.warn(`[Analytics] YouTube API ${response.status} for video ${videoId}`);
      return null;
    }

    const body = await response.json();
    const item = body.items?.[0];
    const stats = item?.statistics ?? {};

    return {
      impressions: Number(stats.viewCount ?? 0),
      engagements: 0, // YouTube doesn't have a direct "engagement" metric in this endpoint
      likes: Number(stats.likeCount ?? 0),
      comments: Number(stats.commentCount ?? 0),
      shares: 0, // Not available via YouTube Data API v3
      clicks: 0,
      saves: 0,
    };
  } catch (err) {
    logger.error(`[Analytics] YouTube API error for video ${videoId}:`, err);
    return null;
  }
}
