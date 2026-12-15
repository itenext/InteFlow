'use client';

import { useEffect, useState } from 'react';
import {
  WORK_LOG_EDIT_WINDOW_DAYS,
  todayInTimezone,
  type ProjectSummary,
  type TaskSummary,
  type WorkLogView,
} from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { useAuth } from '@/contexts/auth-context';
import { errorMessage } from '@/services/api-client';
import * as projectsApi from '@/services/projects.api';
import * as tasksApi from '@/services/tasks.api';
import * as workspaceApi from '@/services/workspace.api';

const textareaClass =
  'block w-full rounded-md border border-border-strong bg-panel shadow-sm px-3 py-1.5 text-sm text-fg focus:border-royal-500 focus:outline-none focus:ring-2 focus:ring-royal-500/20';

function shiftDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Add or edit one of your own work logs. */
export function WorkLogForm({
  log,
  onSaved,
  onCancel,
}: {
  log?: WorkLogView;
  onSaved: (log: WorkLogView) => void;
  onCancel?: () => void;
}) {
  const { user } = useAuth();
  const today = todayInTimezone(user?.timezone);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [tasks, setTasks] = useState<TaskSummary[]>([]);
  const [workDate, setWorkDate] = useState(log?.workDate ?? today);
  const [projectId, setProjectId] = useState(log?.project.id ?? '');
  const [taskId, setTaskId] = useState(log?.task?.id ?? '');
  const [summary, setSummary] = useState(log?.summary ?? '');
  const [completed, setCompleted] = useState(log?.completed ?? '');
  const [nextSteps, setNextSteps] = useState(log?.nextSteps ?? '');
  const [blockers, setBlockers] = useState(log?.blockers ?? '');
  const [hours, setHours] = useState(
    log ? String(Math.floor(log.minutesSpent / 60)) : '',
  );
  const [minutes, setMinutes] = useState(
    log ? String(log.minutesSpent % 60) : '',
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    projectsApi
      .listProjects({ sort: 'name', pageSize: 100 })
      .then((r) => setProjects(r.data))
      .catch((err) => setError(errorMessage(err)));
  }, []);

  useEffect(() => {
    if (!projectId) return;
    let active = true;
    tasksApi
      .listTasks({
        projectId,
        assigneeId: 'me',
        scope: 'all',
        sort: 'due',
        pageSize: 100,
      })
      .then((r) => active && setTasks(r.data))
      .catch(() => active && setTasks([]));
    return () => {
      active = false;
    };
  }, [projectId]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const total = Number(hours || 0) * 60 + Number(minutes || 0);
    if (total < 1) {
      setError('Enter the time you spent.');
      return;
    }
    setSaving(true);
    const input: workspaceApi.WorkLogInput = {
      workDate,
      projectId,
      taskId: taskId || null,
      summary,
      completed: completed.trim() || null,
      nextSteps: nextSteps.trim() || null,
      blockers: blockers.trim() || null,
      minutesSpent: total,
    };
    try {
      const saved = log
        ? await workspaceApi.updateWorkLog(log.id, input)
        : await workspaceApi.createWorkLog(input);
      onSaved(saved);
      if (!log) {
        setSummary('');
        setCompleted('');
        setNextSteps('');
        setBlockers('');
        setHours('');
        setMinutes('');
        setTaskId('');
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field
          label="Date"
          hint={`Today or the last ${WORK_LOG_EDIT_WINDOW_DAYS} days`}
        >
          {(id, hint) => (
            <Input
              id={id}
              type="date"
              required
              aria-describedby={hint}
              min={shiftDays(today, -WORK_LOG_EDIT_WINDOW_DAYS)}
              max={today}
              value={workDate}
              onChange={(e) => setWorkDate(e.target.value)}
            />
          )}
        </Field>
        <Field label="Project">
          {(id) => (
            <Select
              id={id}
              required
              value={projectId}
              onChange={(e) => {
                setProjectId(e.target.value);
                setTaskId('');
              }}
            >
              <option value="" disabled>
                Choose a project
              </option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.key} · {p.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Task (optional)">
          {(id) => (
            <Select
              id={id}
              value={taskId}
              disabled={!projectId}
              onChange={(e) => setTaskId(e.target.value)}
            >
              <option value="">General project work</option>
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.ref} · {t.title}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <Field label="What did you work on?">
        {(id) => (
          <textarea
            id={id}
            rows={3}
            required
            minLength={3}
            maxLength={4000}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            className={textareaClass}
          />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Completed (optional)">
          {(id) => (
            <textarea
              id={id}
              rows={2}
              maxLength={4000}
              value={completed}
              onChange={(e) => setCompleted(e.target.value)}
              className={textareaClass}
            />
          )}
        </Field>
        <Field label="Next steps (optional)">
          {(id) => (
            <textarea
              id={id}
              rows={2}
              maxLength={4000}
              value={nextSteps}
              onChange={(e) => setNextSteps(e.target.value)}
              className={textareaClass}
            />
          )}
        </Field>
        <Field label="Blockers (optional)">
          {(id) => (
            <textarea
              id={id}
              rows={2}
              maxLength={4000}
              value={blockers}
              onChange={(e) => setBlockers(e.target.value)}
              className={textareaClass}
            />
          )}
        </Field>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <fieldset className="flex items-end gap-2">
          <legend className="mb-1 text-sm font-medium text-fg">
            Time spent
          </legend>
          <label className="flex items-center gap-1.5 text-sm text-fg-muted">
            <Input
              type="number"
              min={0}
              max={24}
              className="w-20"
              aria-label="Hours"
              value={hours}
              onChange={(e) => setHours(e.target.value)}
            />
            h
          </label>
          <label className="flex items-center gap-1.5 text-sm text-fg-muted">
            <Input
              type="number"
              min={0}
              max={59}
              step={5}
              className="w-20"
              aria-label="Minutes"
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
            />
            m
          </label>
        </fieldset>
        <div className="flex gap-2">
          {onCancel && (
            <Button variant="secondary" onClick={onCancel}>
              Cancel
            </Button>
          )}
          <Button type="submit" loading={saving}>
            {log ? 'Save changes' : 'Add to my log'}
          </Button>
        </div>
      </div>
    </form>
  );
}
