-- Project docs: sane rows, and history that cannot be rewritten.
ALTER TABLE "doc_pages"
  ADD CONSTRAINT "doc_pages_title_not_blank" CHECK (length(btrim("title")) > 0),
  ADD CONSTRAINT "doc_pages_body_size" CHECK (length("body") <= 100000),
  ADD CONSTRAINT "doc_pages_version_positive" CHECK ("version" >= 1),
  ADD CONSTRAINT "doc_pages_not_own_parent" CHECK ("parent_id" IS NULL OR "parent_id" <> "id"),
  ADD CONSTRAINT "doc_pages_deleted_by" CHECK (("deleted_at" IS NULL) = ("deleted_by_id" IS NULL));

CREATE FUNCTION doc_revisions_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'doc_revisions is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER doc_revisions_no_update_delete
  BEFORE UPDATE OR DELETE ON "doc_revisions"
  FOR EACH ROW EXECUTE FUNCTION doc_revisions_append_only();
