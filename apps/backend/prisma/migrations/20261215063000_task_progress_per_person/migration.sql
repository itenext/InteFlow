-- A shared task has no single overall percentage: each assignee reports their
-- own progress in task_updates. Drop the averaged column.
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_progress_range";
ALTER TABLE "tasks" DROP COLUMN "progress_pct";
