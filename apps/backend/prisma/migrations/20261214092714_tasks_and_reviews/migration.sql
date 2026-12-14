-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('TODO', 'IN_PROGRESS', 'ON_HOLD', 'IN_REVIEW', 'REVISION_REQUIRED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "TaskReviewType" AS ENUM ('SUBMISSION', 'APPROVE', 'REQUEST_CHANGES', 'REOPEN');

-- CreateEnum
CREATE TYPE "AssignmentAction" AS ENUM ('ADDED', 'REMOVED');

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "task_sequence" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "tasks" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "milestone_id" UUID,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "status" "TaskStatus" NOT NULL DEFAULT 'TODO',
    "status_before_hold" "TaskStatus",
    "priority" "Priority" NOT NULL DEFAULT 'MEDIUM',
    "start_date" DATE,
    "due_date" DATE,
    "estimate_hours" DECIMAL(6,2),
    "progress_pct" INTEGER NOT NULL DEFAULT 0,
    "submitted_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "completed_by_review_id" UUID,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_assignees" (
    "task_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "assigned_by_id" UUID NOT NULL,
    "assigned_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_assignees_pkey" PRIMARY KEY ("task_id","user_id")
);

-- CreateTable
CREATE TABLE "task_assignment_history" (
    "id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "action" "AssignmentAction" NOT NULL,
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_assignment_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_updates" (
    "id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "summary" TEXT NOT NULL,
    "progress_pct" INTEGER NOT NULL,
    "blocker" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_updates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_comments" (
    "id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "edited_at" TIMESTAMPTZ(3),
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_reviews" (
    "id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "type" "TaskReviewType" NOT NULL,
    "actor_id" UUID NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tasks_completed_by_review_id_key" ON "tasks"("completed_by_review_id");

-- CreateIndex
CREATE INDEX "tasks_status_idx" ON "tasks"("status");

-- CreateIndex
CREATE INDEX "tasks_due_date_idx" ON "tasks"("due_date");

-- CreateIndex
CREATE INDEX "tasks_project_id_status_idx" ON "tasks"("project_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "tasks_project_id_number_key" ON "tasks"("project_id", "number");

-- CreateIndex
CREATE INDEX "task_assignees_user_id_idx" ON "task_assignees"("user_id");

-- CreateIndex
CREATE INDEX "task_assignment_history_task_id_created_at_idx" ON "task_assignment_history"("task_id", "created_at");

-- CreateIndex
CREATE INDEX "task_updates_task_id_created_at_idx" ON "task_updates"("task_id", "created_at");

-- CreateIndex
CREATE INDEX "task_comments_task_id_created_at_idx" ON "task_comments"("task_id", "created_at");

-- CreateIndex
CREATE INDEX "task_reviews_task_id_created_at_idx" ON "task_reviews"("task_id", "created_at");

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_milestone_id_fkey" FOREIGN KEY ("milestone_id") REFERENCES "milestones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_completed_by_review_id_fkey" FOREIGN KEY ("completed_by_review_id") REFERENCES "task_reviews"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_assignees" ADD CONSTRAINT "task_assignees_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_assignees" ADD CONSTRAINT "task_assignees_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_assignees" ADD CONSTRAINT "task_assignees_assigned_by_id_fkey" FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_assignment_history" ADD CONSTRAINT "task_assignment_history_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_assignment_history" ADD CONSTRAINT "task_assignment_history_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_assignment_history" ADD CONSTRAINT "task_assignment_history_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_updates" ADD CONSTRAINT "task_updates_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_updates" ADD CONSTRAINT "task_updates_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_comments" ADD CONSTRAINT "task_comments_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_comments" ADD CONSTRAINT "task_comments_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_reviews" ADD CONSTRAINT "task_reviews_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_reviews" ADD CONSTRAINT "task_reviews_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------
-- Safeguards
-- ---------------------------------------------------------------------

-- Only an Admin review completes a task: COMPLETED needs the approving
-- review and a completion time; any other status has neither.
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_completed_by_review" CHECK (
  ("status" = 'COMPLETED') = ("completed_by_review_id" IS NOT NULL)
  AND ("status" = 'COMPLETED') = ("completed_at" IS NOT NULL)
);

-- Progress is a percentage.
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_progress_range" CHECK ("progress_pct" BETWEEN 0 AND 100);
ALTER TABLE "task_updates" ADD CONSTRAINT "task_updates_progress_range" CHECK ("progress_pct" BETWEEN 0 AND 100);

-- The due date cannot be before the start date.
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_dates_order" CHECK ("start_date" IS NULL OR "due_date" IS NULL OR "due_date" >= "start_date");

-- Task numbers start at 1; estimates are positive.
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_number_positive" CHECK ("number" > 0);
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_estimate_positive" CHECK ("estimate_hours" IS NULL OR "estimate_hours" > 0);

-- On Hold remembers the status to return to; other statuses do not.
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_hold_consistent" CHECK (("status" = 'ON_HOLD') = ("status_before_hold" IS NOT NULL));

-- The approving review must be an APPROVE review of the same task
-- (checked by trigger, since a CHECK cannot read another table).
CREATE FUNCTION tasks_check_completing_review() RETURNS trigger AS $$
BEGIN
  IF NEW."completed_by_review_id" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "task_reviews" r
    WHERE r."id" = NEW."completed_by_review_id"
      AND r."task_id" = NEW."id"
      AND r."type" = 'APPROVE'
  ) THEN
    RAISE EXCEPTION 'A task can only be completed by an APPROVE review of the same task';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER tasks_completing_review
  BEFORE INSERT OR UPDATE OF "completed_by_review_id" ON "tasks"
  FOR EACH ROW EXECUTE FUNCTION tasks_check_completing_review();

-- Review history is append-only.
CREATE FUNCTION task_reviews_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'task_reviews is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER task_reviews_no_update_delete
  BEFORE UPDATE OR DELETE ON "task_reviews"
  FOR EACH ROW EXECUTE FUNCTION task_reviews_append_only();

CREATE TRIGGER task_reviews_no_truncate
  BEFORE TRUNCATE ON "task_reviews"
  FOR EACH STATEMENT EXECUTE FUNCTION task_reviews_append_only();
