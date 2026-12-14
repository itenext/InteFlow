-- CreateTable
CREATE TABLE "work_logs" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "work_date" DATE NOT NULL,
    "project_id" UUID NOT NULL,
    "task_id" UUID,
    "summary" TEXT NOT NULL,
    "completed" TEXT,
    "next_steps" TEXT,
    "blockers" TEXT,
    "minutes_spent" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "work_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "work_logs_user_id_work_date_idx" ON "work_logs"("user_id", "work_date");

-- CreateIndex
CREATE INDEX "work_logs_work_date_idx" ON "work_logs"("work_date");

-- CreateIndex
CREATE INDEX "work_logs_project_id_work_date_idx" ON "work_logs"("project_id", "work_date");

-- AddForeignKey
ALTER TABLE "work_logs" ADD CONSTRAINT "work_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_logs" ADD CONSTRAINT "work_logs_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_logs" ADD CONSTRAINT "work_logs_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------
-- Safeguards
-- ---------------------------------------------------------------------

-- Time spent: 1 minute to 24 hours per entry.
ALTER TABLE "work_logs" ADD CONSTRAINT "work_logs_minutes_range" CHECK ("minutes_spent" BETWEEN 1 AND 1440);
