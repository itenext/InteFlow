'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  PRIORITY_LABELS,
  type MilestoneView,
  type Priority,
  type ProjectMemberView,
  type ProjectSummary,
  type TaskDetail,
} from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/field';
import { errorMessage } from '@/services/api-client';
import * as projectsApi from '@/services/projects.api';
import * as tasksApi from '@/services/tasks.api';

const PRIORITIES: Priority[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const textareaClass =
  'block w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-slate-900 focus:border-royal-500 focus:outline-none focus:ring-2 focus:ring-royal-500/20';

/** Create a task (Admin), or edit one (`task` given). */
export function TaskForm({
  task,
  initialProjectId,
}: {
  task?: TaskDetail;
  initialProjectId?: string;
}) {
  const router = useRouter();
  const editing = Boolean(task);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [projectId, setProjectId] = useState(
    task?.project.id ?? initialProjectId ?? '',
  );
  const [members, setMembers] = useState<ProjectMemberView[]>([]);
  const [milestones, setMilestones] = useState<MilestoneView[]>([]);
  const [title, setTitle] = useState(task?.title ?? '');
  const [description, setDescription] = useState(task?.description ?? '');
  const [priority, setPriority] = useState<Priority>(
    task?.priority ?? 'MEDIUM',
  );
  const [startDate, setStartDate] = useState(task?.startDate ?? '');
  const [dueDate, setDueDate] = useState(task?.dueDate ?? '');
  const [estimate, setEstimate] = useState(
    task?.estimateHours != null ? String(task.estimateHours) : '',
  );
  const [milestoneId, setMilestoneId] = useState(task?.milestone?.id ?? '');
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (editing) return;
    projectsApi
      .listProjects({ sort: 'name', pageSize: 100 })
      .then((r) => setProjects(r.data))
      .catch((err) => setError(errorMessage(err)));
  }, [editing]);

  useEffect(() => {
    if (!projectId) return;
    let active = true;
    Promise.all([
      projectsApi.listMilestones(projectId),
      editing ? Promise.resolve([]) : projectsApi.listMembers(projectId),
    ])
      .then(([m, people]) => {
        if (!active) return;
        setMilestones(m);
        setMembers(people.filter((p) => p.role === 'MEMBER' && p.isActive));
      })
      .catch((err) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, [projectId, editing]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (startDate && dueDate && dueDate < startDate) {
      setError('The due date cannot be before the start date.');
      return;
    }
    setSaving(true);
    const input: tasksApi.TaskInput = {
      title,
      description: description.trim() || null,
      priority,
      startDate: startDate || null,
      dueDate: dueDate || null,
      estimateHours: estimate ? Number(estimate) : null,
      milestoneId: milestoneId || null,
    };
    try {
      const saved = task
        ? await tasksApi.updateTask(task.id, input)
        : await tasksApi.createTask({ ...input, projectId, assigneeIds });
      router.push(`/tasks/${saved.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <Card className="p-5 sm:p-6">
      <form onSubmit={submit} className="space-y-5">
        {error && <Alert tone="error">{error}</Alert>}

        {!editing && (
          <Field label="Project">
            {(id) => (
              <Select
                id={id}
                required
                value={projectId}
                onChange={(e) => {
                  setProjectId(e.target.value);
                  setMilestoneId('');
                  setAssigneeIds([]);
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
        )}

        <Field label="Title">
          {(id) => (
            <Input
              id={id}
              required
              minLength={2}
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          )}
        </Field>

        <Field
          label="Description"
          hint="Optional. What needs to be done, and how will you know it is done?"
        >
          {(id, hint) => (
            <textarea
              id={id}
              aria-describedby={hint}
              rows={5}
              maxLength={10000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={textareaClass}
            />
          )}
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Priority">
            {(id) => (
              <Select
                id={id}
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABELS[p]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Milestone">
            {(id) => (
              <Select
                id={id}
                value={milestoneId}
                disabled={!projectId}
                onChange={(e) => setMilestoneId(e.target.value)}
              >
                <option value="">No milestone</option>
                {milestones.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Start date">
            {(id) => (
              <Input
                id={id}
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            )}
          </Field>
          <Field label="Due date">
            {(id) => (
              <Input
                id={id}
                type="date"
                min={startDate || undefined}
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            )}
          </Field>
          <Field label="Estimate (hours)">
            {(id) => (
              <Input
                id={id}
                type="number"
                min={0.25}
                max={9999}
                step={0.25}
                value={estimate}
                onChange={(e) => setEstimate(e.target.value)}
              />
            )}
          </Field>
        </div>

        {!editing && (
          <fieldset>
            <legend className="text-sm font-medium text-navy-900">
              Assignees
            </legend>
            <p className="mt-0.5 text-xs text-slate-500">
              Team Members of the project. One task can have several assignees.
            </p>
            {!projectId ? (
              <p className="mt-2 text-sm text-slate-500">
                Choose a project first.
              </p>
            ) : members.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">
                This project has no active Team Members yet. Add members on the
                project page.
              </p>
            ) : (
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {members.map((m) => (
                  <label
                    key={m.id}
                    className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm hover:bg-surface"
                  >
                    <input
                      type="checkbox"
                      className="size-4 accent-royal-600"
                      checked={assigneeIds.includes(m.id)}
                      onChange={() =>
                        setAssigneeIds((ids) =>
                          ids.includes(m.id)
                            ? ids.filter((x) => x !== m.id)
                            : [...ids, m.id],
                        )
                      }
                    />
                    <span className="min-w-0">
                      <span className="block truncate">{m.name}</span>
                      {m.email && (
                        <span className="block truncate text-xs text-slate-500">
                          {m.email}
                        </span>
                      )}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        )}

        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Link
            href={task ? `/tasks/${task.id}` : '/tasks'}
            className="inline-flex items-center rounded-lg border border-border bg-white px-4 py-2 text-sm font-medium text-navy-800 hover:bg-surface"
          >
            Cancel
          </Link>
          <Button type="submit" loading={saving} disabled={!projectId}>
            {editing ? 'Save changes' : 'Create task'}
          </Button>
        </div>
      </form>
    </Card>
  );
}
