# Meta App Review – Scope Justifications (v2.4)

> **Purpose**: Ready-to-paste justification paragraphs for the **Permissions & Features**
> section of the Meta App Review (Facebook Login → Advanced Access).
>
> **v2.5 (this submission) requests three analytics permissions** required to render real
> metrics for the user's own accounts:
>
> - `read_insights` — Facebook Page post insights (reach, clicks)
> - `instagram_manage_insights` — Instagram media insights (reach, engagements, saves)
> - `pages_read_user_content` — reads **only the aggregate number of likes** on comments
>   left by users under the user's own Facebook Page posts published through Postio
>   (no comment text, no author data, no moderation)
>
> **Already approved / basic scopes** (present in the Login Config, not part of this
> review): `pages_manage_posts`, `pages_read_engagement`, `instagram_content_publish`,
> `instagram_basic`, `pages_show_list`, `business_management`.
>
> **Not requested: `instagram_manage_comments`.** Postio therefore does **not** display
> Instagram comment likes anywhere — the Instagram row shows "—" for that metric.
>
> **App**: Postio (postio-app.cz) — a web-based social media scheduler that lets creators
> compose, schedule, and publish posts across their social networks from one dashboard.
> Facebook and Instagram are two of the supported platforms alongside LinkedIn, YouTube,
> TikTok, and X. Each user connects their **own** Facebook Page and Instagram Business
> account and publishes content they created themselves; the app never posts on behalf of
> accounts the user does not own.
>
> **What changed in v2.1**: previous submissions were rejected because the demo video did
> not show the full end-to-end loop. The justifications below now anchor every claim in the
> concrete code paths and UI screens, and each one carries an `[MM:SS]` timestamp pointing to
> the scene in `docs/meta-review-v2.md` where the reviewer can watch the behavior live.
> The video now demonstrates, end-to-end: **connect → create → publish → open the live
> Facebook Page → edit the live post → delete the live post → see the post content in the
> Postio UI → see real engagement metrics rendered in Analytics** — and the separate
> **Instagram block** (create → publish photo → live Instagram feed).

---

## Permission: `pages_manage_posts`

### Use case (anchored in code)

Postio's Facebook publishing lives in `src/lib/actions/publish.ts`. When a user composes a
post in the editor (`/posts/new`) and selects their connected Facebook Page, the action
`publishPost` calls the Graph API **v20.0** server-side with the user's own access token:

- Text/JSON posts → `POST /{page_id}/feed` with the user's message and any link.
- Single photo → `POST /{page_id}/photos` with `caption`.
- Video → `POST /{page_id}/videos`.

The publish can be immediate ("Publish now") or on the schedule the user chose in the app
(queue / scheduled time). The response (Facebook post ID) is stored in the `posts` table,
so the Posts list shows the post as **Published** with a green check and the "Open on
network" link (built in `src/lib/live-url.ts`, `https://www.facebook.com/{post_id}`).

Postio also supports **remote editing and deletion** of already-published Facebook posts —
Meta is the only platform in the app whose API allows this:

- **Edit**: `updateOnPlatformAction` sends `POST /{external_id}` with the new `message`.
  This is wired into the post edit dialog ("Update on networks" button).
- **Delete**: `deleteFromMeta` sends `DELETE /{external_id}`. Integrity testers can see the
  post disappear from the live Page after deleting it in the app.

**User Experience**: The user writes their post once in Postio, picks their Facebook Page,
and clicks **Publish**. The post appears on their Page exactly as written. Later they can
edit the caption or remove the post without ever leaving Postio.

**Data accessed**: Only the user's own Page and the posts the user explicitly creates,
edits, or deletes through the app. No follower data, no other Pages, no reading of the
feed beyond reconciling the status of the user's own published posts.

**Timestamp**: Step 5 (published post and its live Facebook copy) and Step 6 (post with a
test comment and a like on that comment). Editing/deleting are covered by the already
approved `pages_manage_posts` scope and are not repeated in this review.

---

## Permission: `pages_read_engagement`

### Justification (anchored in code)

This permission powers the user's ability to see **what their posts are** and to read the
**post-level likes and comments** — the two sides of a social scheduler that Meta asked us
to demonstrate.

**(1) The app shows the user the content of their published Facebook posts.** The
**Posts** screen (`/posts`) renders each published post with its text (`post.content`),
attached media thumbnails (`post.media_urls`), the platform badges with green **Published**
check, the actual publish date, and the "Open on network" link (`src/lib/live-url.ts`).
To keep this list truthful, Postio also reconciles status against Facebook with
`syncPostStatus` / `syncPublishedPosts` (`GET /{external_id}?fields=id`), so a post that was
deleted on the Page side is flagged in the UI rather than shown as live.

**(2) The app reads the post's likes and comments from the post node.** On the **Analytics**
page (`/analytics`) the user explicitly presses **Sync Analytics**, and
`syncAnalyticsInsights` (`src/app/[locale]/(dashboard)/analytics/actions.ts`) calls, with
the user's own Page token:

```
GET /{external_id}?fields=id,likes.summary(total_count).limit(0),comments.summary(total_count).limit(0)
```

These are **post-level** counts. Separately, the app reads the **aggregate number of likes
on the post's comments** (no comment text, no authors) via
`GET /{external_id}/comments?fields=like_count,comments.limit(100){like_count}`. That call
reads user-generated content and therefore also requires `pages_read_user_content`.

Facebook Page **insights** (reach, clicks) are a separate permission (`read_insights`);
Instagram media insights are under `instagram_manage_insights`; Facebook comment like
counts require `pages_read_user_content` — see the sections below. Instagram comment likes
are **not displayed**, because Postio does not request `instagram_manage_comments`.

The returned values are rendered in `analytics-dashboard.tsx` as:

- **Metric cards** — Total Likes and Total Comments (post-level), alongside the other
  networks' metrics.
- **Top Performing Posts** — the user's posts with their post-level likes and comments.

The sync is always triggered by the explicit **Sync Analytics** button; there is no
background polling.

**User Experience**: This is the core value of the app. The creator opens Analytics and
sees which posts resonated and compares periods, instead of publishing into a vacuum.
Without this permission Postio would be a write-only tool with no feedback loop.

**Data accessed**: Read-only post-level likes and comments for the user's own published
Page posts, the aggregate count of likes on those comments, plus the status/content
reconciliation of those same posts. No comment text or author data is stored. No follower
lists, no individual profiles, no messages, no other Pages. Insights metrics are covered by
`read_insights` / `instagram_manage_insights`; Facebook comment likes by
`pages_read_user_content` (Instagram comment likes are not displayed).

**Timestamp**: Steps 7–10 of the screencast outline (Analytics and the expanded post).

---

## Permission: `instagram_content_publish`

### Justification (anchored in code)

Postio publishes to the user's own **Instagram Business account** using the Instagram
Content Publishing API (via Graph API v20.0) in `src/lib/actions/publish.ts`:

1. Create a media container → `POST /{ig_user_id}/media` (image or video, single-photo mode).
2. Publish it → `POST /{ig_user_id}/media_publish`.

The flow is server-side, with the user's own token, and surfaces in the editor (`/posts/new`)
where the user picks their connected Instagram Business account alongside other networks and
clicks **Publish**. After publishing, Postio stores the returned media ID and permalink so
the post shows as **Published** and the "Open on network" link jumps to the live post on
`instagram.com/p/{shortcode}/` (from `src/lib/live-url.ts`).

**Live proof is included in the video**: after publishing, the reviewer opens the live
Instagram Business profile in the same browser and sees the photo post with the attached
image (Step 5). This permission is already approved; it is shown here for context.

**User Experience**: One post, one click, published to Instagram right from the scheduling
dashboard — no re-uploading, no switching tabs.

**Data**: Only the user's own Business Account and the media the user explicitly selects.
Postio never posts to accounts the user does not own and never reads private content.
(For transparency: Instagram's API does not support remote edits/deletes, so the scenario
demonstrates create + publish + live proof for Instagram, and edits/deletes for Facebook.)

---

## Permission: `read_insights`

### Use case (anchored in code)

Postio shows the user how their **own published Facebook Page posts** performed. On the
**Analytics** page (`/analytics`) the user explicitly presses **Sync Analytics**
(`src/app/[locale]/(dashboard)/analytics/analytics-dashboard.tsx`), which calls
`syncAnalyticsInsights` in `src/app/[locale]/(dashboard)/analytics/actions.ts`.

For every published Facebook post the app reads the Page-post insights endpoint with the
user's own Page token:

```
GET /{external_id}/insights?metric=post_clicks,post_total_media_view_unique,post_media_view&period=lifetime
```

The returned values are mapped to the Analytics UI:

- `post_total_media_view_unique` → **Reach / impressions**
- `post_clicks` → **Clicks**
- Likes and comments are read from the post node itself
  (`GET /{external_id}?fields=likes.summary(total_count).limit(0),comments.summary(total_count).limit(0)`),
  not from insights.

The user sees the numbers on the same Analytics dashboard as their other networks, so they
can compare performance. Reads happen only when the user presses the button; there is no
background polling and no bulk/crawling access.

**Data accessed**: read-only Page Insights for posts the user published through Postio on
their own Page. No follower lists, no messages, no other Pages, no ads data.

**Why the narrower permission is sufficient**: `read_insights` is the smallest permission
that grants Page post insights. The app does not request `ads_read`, `ads_management`, or
any domain/App insights.

**Timestamp**: Step 8 — the Facebook row in **By platform** shows **Total Reach** and
**Clicks** after **Sync Analytics**; Step 9 — **Reach** selected in the **Platform
comparison** chart.

---

## Permission: `instagram_manage_insights`

### Use case (anchored in code)

Postio shows the user how their **own published Instagram posts** performed. The same
explicit **Sync Analytics** action calls `syncAnalyticsInsights`, which reads media-level
insights for each published IG media node (the app stores `"shortcode|media_id"` and uses the
`media_id`):

```
GET /{media_id}/insights?metric=reach,likes,comments,shares,saved,total_interactions
```

Mapping in the Analytics UI:

- `reach` → **Reach / impressions**
- `total_interactions` → **Engagements**
- `likes`, `comments`, `shares`, `saved` → the corresponding cards
- `clicks` is not available on the media-level endpoint and stays empty (not a fake zero).

**Data accessed**: read-only insights for the user's own Instagram Business/Creator media.
No direct messages, no follower lists, no other accounts.

**Why the narrower permission is sufficient**: `instagram_manage_insights` is the documented
permission for media insights with Facebook Login; `instagram_basic` alone only returns
profile/media content. The app does not request `instagram_manage_messages`,
`instagram_manage_comments`, or ads permissions. Because `instagram_manage_comments` is not
requested, Instagram comment likes are **not displayed** (the metric shows "—").

**Timestamp**: Step 8 — the Instagram row in **By platform** shows **Total Reach** and
**Engagements**; Step 9 — the **Platform comparison** chart with Instagram selected.

---

## Permission: `pages_read_user_content`

### Use case (anchored in code)

Postio displays **one aggregate number**: the count of likes on comments that users left
under the user's own Facebook Page posts published through Postio. The number appears next
to **Comment likes** in the **By platform** table and in the expanded post row in
**Analytics**. No comment text, author names or other user data are stored or displayed.

When the user presses **Sync Analytics**, `syncAnalyticsInsights`
(`src/app/[locale]/(dashboard)/analytics/actions.ts`) calls, with the user's own Page token:

```
GET /{post-id}/comments?fields=like_count,comments.limit(100){like_count}&limit=100
```

and sums the `like_count` values of the post's comments and replies. The result is stored as
a single aggregate integer (`analytics.comment_likes`). Pagination follows `paging.next`
with a safety cap.

**Scope**: only comments under posts the user published through Postio on their own Page.
Instagram comment likes are **not displayed**, because Postio does not request
`instagram_manage_comments` (the Instagram row shows "—" for that metric).

**What the app does NOT do with this permission:**
- it never creates, deletes, hides or moderates comments;
- it never stores comment text, usernames or author data;
- it never replies to comments;
- it never reads content from Pages the user does not own.

**Why this permission is required**: `pages_read_engagement` covers the Page's own content
and post-level engagement, but reading **user-generated comments** on the Page requires
`pages_read_user_content`. The app uses only the read part of the permission.

**Data accessed**: read-only comment like counts for the user's own Page posts, aggregated
into one number. No comment content or author data.

**Timestamp**: Step 6 (test comment with a like), Step 8 (Facebook row in **By platform**:
**Comment likes**), Step 10 (expanded post row in **Posts Performance**).

---

## Supporting details for the reviewer

- The app is a sandbox that has a genuine account flow: OAuth exchange is server-side, the
  access token is stored encrypted and auto-refreshed, every API call is authenticated with
  the user's own token.
- No background or bulk processing. Publishing, editing, deleting and analytics reads all
  happen only on explicit, single user action.
- End-to-end flow demonstrated in the screencast: connect → publish → comment with a like →
  **Sync Analytics** → **By platform** → **Platform comparison** chart → expanded post.
- Contact for this review: hello@postio-app.cz

---

## Screencast outline

1. Sign in to Postio with the review account (no permission is used here).
2. Open **Accounts** and click **Connect** under the Facebook card. Show the Meta consent
   dialog with **"Access your Page and App Insights"** (`read_insights`) and **"Read user
   content on your Page"** (`pages_read_user_content`). Grant access.
3. Connect the linked Instagram account and show **"Access insights for the Instagram
   account"** (`instagram_manage_insights`) in the consent dialog. Grant access. (The dialog
   also lists already-approved/basic scopes; they are not part of this review.)
4. Show the connected test Facebook Page and Instagram profile on the **Accounts** page.
5. Open **Posts**, show a post published through Postio and its live copy on the Page and
   Instagram profile.
6. On the Facebook post, show one test comment and a like on that comment. No real names or
   personal data are visible (use test content).
7. Open **Analytics** and press **Sync Analytics**.
8. Show the platform chips and the **By platform** section: the Facebook row contains
   **Total Reach**, **Clicks** and **Comment likes**; the Instagram row contains **Total
   Reach** and **Engagements**, with **Comment likes** showing "—" (not requested).
9. Show the **Platform comparison** chart and switch metrics (Engagements → Likes → Shares →
   Reach).
10. Expand a post in **Posts Performance** and show one row per platform with the account
    name, metrics and the **Share** bar.
11. Return to **By platform** and keep the numbers on screen so the reviewer can compare
    them with the live Page/Instagram.
12. Close on the Analytics page with the metrics visible.

**Where each requested permission appears in the footage**

- `read_insights` — Step 2 (consent row), Step 8 (Facebook **Total Reach** and **Clicks**),
  Step 9 (**Reach** selected in the chart).
- `instagram_manage_insights` — Step 3 (consent row), Step 8 (Instagram **Total Reach** and
  **Engagements**), Step 9 (Instagram bar in the chart).
- `pages_read_user_content` — Step 2 (consent row), Step 6 (comment with a like), Step 8
  (Facebook **Comment likes**), Step 10 (expanded post row).

**Test-account and privacy note**: The footage must not show third-party names or personal
data — use a test Page, a test Instagram profile and a test commenter. No credentials are
stored in this repository; the demo account is provided only in Meta's submission form.

---

# Submission notes — App Verification (paste into Meta App Review)

> This block is meant for the **App Review → Submission notes** / **App verification details**
> field. Replace the bracketed placeholders with your demo values.

**Demo account**

- Email: `[DEMO_EMAIL]`
  Password: `[DEMO_PASSWORD]`
- The review account is on the `postio-app.cz` domain (BETA reviewer access unlocked).

**How to practise the product**

1. Go to `https://postio-app.cz`, sign in with the demo credentials above.
2. On **Accounts** (`/accounts`) click **Connect** under the Facebook card and complete the
   Meta consent dialog. This review requests **three permissions**; the dialog also shows
   already-approved/basic scopes. Grant access for the test Facebook Page and its linked
   Instagram Business account.
3. Connect the Instagram account and confirm **"Access insights for the Instagram account"**
   in the consent dialog.
4. Open **Posts** and show a post published through Postio plus its live copy on the Page
   and Instagram profile.
5. On the Facebook post, add one test comment and a like on that comment (test content, no
   third-party personal data).
6. Open **Analytics** (`/analytics`) and press **Sync Analytics**. The platform chips and
   **By platform** section show Facebook **Total Reach**, **Clicks**, **Comment likes**;
   Instagram **Total Reach** and **Engagements** (Comment likes shows "—"). Switch metrics
   in **Platform comparison** and expand a post in **Posts Performance**.

**Permissions under review — 3**

| Permission | What is shown in the consent dialog | Where its use is visible |
|---|---|---|
| `read_insights` | **Access your Page and App Insights** | Analytics → **By platform** → Facebook **Total Reach** and **Clicks**; **Platform comparison** chart with Reach |
| `instagram_manage_insights` | **Access insights for the Instagram account** | Analytics → **By platform** → Instagram **Total Reach** and **Engagements**; chart |
| `pages_read_user_content` | **Read user content on your Page** | Facebook **Comment likes** in **By platform** and in the expanded post row |

The same dialog also lists already-approved/basic scopes (`pages_manage_posts`,
`pages_read_engagement`, `instagram_content_publish`, `instagram_basic`, `pages_show_list`,
`business_management`); they are not part of this review. `instagram_manage_comments` is
**not** requested, so Instagram comment likes are not displayed.

**Verification status**

- Business Verification: **COMPLETED**. (Verified business on file; DNS + ownership
  confirmed.)
- Domain used by the app: `postio-app.cz` (also the App domain in Meta settings).

**Video – permission ↔ timestamp mapping (to fill after recording)**

| Permission | Screencast step | Timestamp |
|---|---|---|
| `read_insights` | Step 8 (Facebook Total Reach/Clicks) and Step 9 (Reach in chart) | `[MM:SS]` |
| `instagram_manage_insights` | Step 8 (Instagram Total Reach/Engagements) and Step 9 (chart) | `[MM:SS]` |
| `pages_read_user_content` | Step 6 (comment + like), Step 8 (Comment likes), Step 10 (expanded row) | `[MM:SS]` |

**Demo video URL** (to paste in the submission): `https://youtube.com/...` (replace
after upload; must be publicly viewable, 1080p, MP4, with the narrated flow above).