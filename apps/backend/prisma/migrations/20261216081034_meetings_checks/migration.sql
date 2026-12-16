-- Meetings: the database also refuses impossible rows.
ALTER TABLE "meetings"
  ADD CONSTRAINT "meetings_ends_after_start" CHECK ("ends_at" > "starts_at"),
  ADD CONSTRAINT "meetings_title_not_blank" CHECK (length(btrim("title")) > 0),
  ADD CONSTRAINT "meetings_video_url_https" CHECK ("video_url" IS NULL OR "video_url" LIKE 'https://%');

ALTER TABLE "meeting_action_items"
  ADD CONSTRAINT "meeting_action_items_text_not_blank" CHECK (length(btrim("text")) > 0);
