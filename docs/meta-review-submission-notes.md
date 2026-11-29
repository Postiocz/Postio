# Meta App Review – Submission Notes (copy-paste)

> This is the clean English text to paste into the Meta App Dashboard → **App Review →
> Submission notes / App verification details**. Replace the `[PLACEHOLDERS]` before
> submitting. Sections are split so you can paste "Use case description" and "App
> Verification Details" separately.

---

## Use case description

Postio (https://postio-app.cz) is a web-based social media scheduler. A creator connects
their **own Facebook Page and Instagram Business account** to Postio and composes posts in
one dashboard, mixed with other platforms (LinkedIn, YouTube, TikTok, X). Postio then
publishes for them and shows them how their posts performed. The requested permissions are
used strictly for the user's own accounts:

- **Already approved / basic scopes** (not part of this review): `pages_manage_posts`
  (publish, and for Facebook also edit/delete the user's own posts),
  `pages_read_engagement` (show the user's published post content and post-level
  likes/comments), `instagram_content_publish`, `instagram_basic`, `pages_show_list`,
  `business_management`.
- **`pages_read_user_content`** — read **only the aggregate number of likes** on comments
  left by users under the user's own Facebook Page posts published through Postio
  (`GET /{post_id}/comments?fields=like_count,comments.limit(100){like_count}`).
  The number is displayed as **Comment likes** in the **By platform** table and in the
  expanded post row on **Analytics**. No comment text, no author data, no
  create/delete/hide/reply actions. **Instagram comment likes are not displayed**, because
  `instagram_manage_comments` is not requested.
- **`read_insights`** — read Facebook Page post insights
  (`GET /{external_id}/insights?metric=post_clicks,post_total_media_view_unique,post_media_view&period=lifetime`)
  and render **Total Reach** and **Clicks** on the user's **Analytics** page.
- **`instagram_manage_insights`** — read media-level insights for the user's own
  Instagram posts
  (`GET /{media_id}/insights?metric=reach,likes,comments,shares,saved,total_interactions`)
  and render **Total Reach**, **Engagements**, Likes, Comments, Shares and Saves.

All analytics reads happen only when the user presses **Sync Analytics**; there is no
background polling.

**This review requests three permissions**: `read_insights`, `instagram_manage_insights`
and `pages_read_user_content`. The consent dialog (Facebook Login for Business) also lists
the already-approved/basic scopes (`pages_manage_posts`, `pages_read_engagement`,
`instagram_content_publish`, `instagram_basic`, `pages_show_list`, `business_management`),
which are not part of this review. `instagram_manage_comments` is **not** requested, so
Instagram comment likes are not displayed.

The screencast demonstrates the flow end-to-end: [VIDEO_URL] — login → connect Facebook and
Instagram (consent dialog showing the three permissions) → published post and live proof →
test comment with a like → **Analytics** → **Sync Analytics** → platform chips →
**By platform** (Facebook: Total Reach, Clicks, Comment likes; Instagram: Total Reach,
Engagements) → **Platform comparison** chart with the metric switcher → expanded post with
per-platform rows.

The app is a genuine product with a real account flow: OAuth exchange is server-side, the
access token is stored encrypted and auto-refreshed, and all API calls are authenticated
with the user's own token. No bulk, background, or third-party data processing.

---

## App Verification Details

**App**: Postio — postio-app.cz

**Business Verification**: COMPLETED (verified business on file; domain confirmed in Meta
settings).

**Demo account**

- Email: `[DEMO_EMAIL]`
- Password: `[DEMO_PASSWORD]`
- The review account is on the `postio-app.cz` domain and is pre-authorized for the
  Facebook/Instagram review (BETA reviewer access unlocked).

**How to practise the product**

1. Go to `https://postio-app.cz` and sign in with the demo credentials above.
2. Open **Accounts** (`/accounts`), click **Connect** under the Facebook card, and complete
   the Meta consent dialog. This review requests **three permissions**; the dialog also
   lists already-approved/basic scopes. Grant access for the test Facebook Page and its
   linked Instagram Business account.
3. Connect the Instagram account and confirm **"Access insights for the Instagram
   account"** in the consent dialog.
4. Open **Posts** (`/posts`) and show a post published through Postio plus its live copy on
   the Facebook Page and Instagram profile.
5. On the Facebook post, add one test comment and a like on that comment (test content, no
   third-party names or personal data).
6. Open **Analytics** (`/analytics`) and press **Sync Analytics**. Show the platform chips,
   the **By platform** section (Facebook **Total Reach**, **Clicks**, **Comment likes**;
   Instagram **Total Reach**, **Engagements**, Comment likes "—"), the **Platform
   comparison** chart with the metric switcher, and an expanded post with per-platform
   rows.

**Permissions under review — 3**

| Permission | Shown in the dialog as | Where its use is visible |
|---|---|---|
| `read_insights` | **Access your Page and App Insights** | Facebook **Total Reach** and **Clicks** in **By platform**; **Reach** in the chart |
| `instagram_manage_insights` | **Access insights for the Instagram account** | Instagram **Total Reach** and **Engagements** in **By platform**; chart |
| `pages_read_user_content` | **Read user content on your Page** | Facebook **Comment likes** in **By platform** and in the expanded post row |

The dialog also lists already-approved/basic scopes (`pages_manage_posts`,
`pages_read_engagement`, `instagram_content_publish`, `instagram_basic`, `pages_show_list`,
`business_management`); they are not part of this review.

**Demo video**

- URL: `[VIDEO_URL]`
- Format: MP4, 1080p, 16:9, publicly viewable, ≤ 5 min.
- Permission ↔ timestamp mapping:

| Permission | Demonstrated in | Timestamp |
|---|---|---|
| `read_insights` | Step 8 (Facebook Total Reach/Clicks) and Step 9 (Reach in chart) | `[MM:SS]` |
| `instagram_manage_insights` | Step 8 (Instagram Total Reach/Engagements) and Step 9 (chart) | `[MM:SS]` |
| `pages_read_user_content` | Step 6 (comment + like), Step 8 (Comment likes), Step 10 (expanded row) | `[MM:SS]` |

**Test account requirements**

- A Facebook Page connected in Postio with at least one published post that has real
  engagement (likes/comments) and non-zero reach.
- A linked Instagram professional (Business/Creator) account with at least one published
  media item.
- At least one Facebook comment with a like, so **Comment likes** is non-zero. (Instagram
  comment likes are not displayed — `instagram_manage_comments` is not requested.)
- Both posts must still be visible in Postio's **Posts** list and on the live Page/profile.
- On **Analytics**, after **Sync Analytics**, those posts must appear with real numbers:
  Facebook **Total Reach**, **Clicks** and **Comment likes**; Instagram **Total Reach** and
  **Engagements**.

**Privacy note for the recording**: The footage must not show third-party names or personal
data — use a test Page, a test Instagram profile and a test commenter. No credentials are
stored in this repository; the demo account is provided only in Meta's submission form.

**Contact for this review**: hello@postio-app.cz