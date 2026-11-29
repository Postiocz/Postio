-- ============================================================
-- 063 – Analytics: comment-level likes (reactions on comments)
-- ============================================================
-- Stores the sum of likes/reactions on the comments of a post/media.
-- This is metadata only: the app never stores comment text or authors.
--
-- Kept platform-agnostic so future platforms can populate the same
-- column (Facebook and Instagram are implemented in the sync today).

ALTER TABLE public.analytics
  ADD COLUMN IF NOT EXISTS comment_likes INT NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.analytics.comment_likes IS
  'Sum of likes/reactions on the post/media comments (no comment text stored). Added in migration 063.';