-- Checklist items have text, a position and a consistent "done" state.
ALTER TABLE "task_checklist_items"
  ADD CONSTRAINT "task_checklist_items_text_not_blank" CHECK (btrim("text") <> ''),
  ADD CONSTRAINT "task_checklist_items_position_check" CHECK ("position" >= 0),
  ADD CONSTRAINT "task_checklist_items_done_consistent"
    CHECK (("done_at" IS NULL) = ("done_by_id" IS NULL));

-- A task cannot block itself.
ALTER TABLE "task_dependencies"
  ADD CONSTRAINT "task_dependencies_not_self" CHECK ("task_id" <> "blocked_by_id");

-- Label names are not blank and unique per project (ignoring case);
-- colours come from a fixed set.
ALTER TABLE "project_labels"
  ADD CONSTRAINT "project_labels_name_not_blank" CHECK (btrim("name") <> ''),
  ADD CONSTRAINT "project_labels_color_check"
    CHECK ("color" IN ('gray', 'red', 'orange', 'amber', 'emerald', 'sky', 'royal', 'violet'));
CREATE UNIQUE INDEX "project_labels_project_id_name_key"
  ON "project_labels" ("project_id", lower("name"));

-- A repeating task needs a due date to plan the next one; and a task does
-- not repeat from itself.
ALTER TABLE "tasks"
  ADD CONSTRAINT "tasks_recurrence_needs_due_date"
    CHECK ("recurrence" IS NULL OR "due_date" IS NOT NULL),
  ADD CONSTRAINT "tasks_recurred_from_not_self"
    CHECK ("recurred_from_id" IS NULL OR "recurred_from_id" <> "id");
