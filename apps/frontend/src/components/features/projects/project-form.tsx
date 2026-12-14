'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  PRIORITY_LABELS,
  PROJECT_KEY_PATTERN,
  PROJECT_STATUS_LABELS,
  type Priority,
  type ProjectDetail,
  type ProjectStatus,
  type PublicUser,
} from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/field';
import { errorMessage } from '@/services/api-client';
import * as projectsApi from '@/services/projects.api';
import * as usersApi from '@/services/users.api';

const STATUSES = ['PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED'] as const;
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;

/** "Website Redesign" -> "WR"; "Payroll" -> "PAYROLL" (max 10). */
function suggestKey(name: string): string {
  const words = name
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '';
  const key = words.length === 1 ? words[0]! : words.map((w) => w[0]).join('');
  return key.replace(/^[0-9]+/, '').slice(0, 10);
}

interface Values {
  name: string;
  key: string;
  description: string;
  ownerId: string;
  priority: Priority;
  status: ProjectStatus;
  startDate: string;
  targetDate: string;
  memberIds: string[];
}

/** Create a project, or edit one (`project` given). Admin only. */
export function ProjectForm({ project }: { project?: ProjectDetail }) {
  const router = useRouter();
  const editing = Boolean(project);
  const [people, setPeople] = useState<PublicUser[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [keyTouched, setKeyTouched] = useState(editing);
  const [values, setValues] = useState<Values>({
    name: project?.name ?? '',
    key: project?.key ?? '',
    description: project?.description ?? '',
    ownerId: project?.owner.id ?? '',
    priority: project?.priority ?? 'MEDIUM',
    status:
      project && project.status !== 'ARCHIVED' ? project.status : 'PLANNED',
    startDate: project?.startDate ?? '',
    targetDate: project?.targetDate ?? '',
    memberIds: [],
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    usersApi
      .listUsers({ status: 'active', pageSize: 100 })
      .then((result) => setPeople(result.data))
      .catch((err) => setLoadError(errorMessage(err)));
  }, []);

  const set =
    (key: keyof Values) =>
    (
      event: React.ChangeEvent<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >,
    ) =>
      setValues((v) => ({ ...v, [key]: event.target.value }));

  function onName(event: React.ChangeEvent<HTMLInputElement>) {
    const name = event.target.value;
    setValues((v) => ({
      ...v,
      name,
      ...(keyTouched ? {} : { key: suggestKey(name) }),
    }));
  }

  function toggleMember(id: string) {
    setValues((v) => ({
      ...v,
      memberIds: v.memberIds.includes(id)
        ? v.memberIds.filter((m) => m !== id)
        : [...v.memberIds, id],
    }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!editing && !PROJECT_KEY_PATTERN.test(values.key)) {
      setError(
        'The key must be 2-10 letters or digits and start with a letter (e.g. WEB).',
      );
      return;
    }
    if (
      values.startDate &&
      values.targetDate &&
      values.targetDate < values.startDate
    ) {
      setError('The target date cannot be before the start date.');
      return;
    }
    setSaving(true);
    const input: projectsApi.ProjectInput = {
      name: values.name,
      description: values.description.trim() || null,
      ownerId: values.ownerId,
      priority: values.priority,
      status: values.status,
      startDate: values.startDate || null,
      targetDate: values.targetDate || null,
    };
    try {
      const saved = project
        ? await projectsApi.updateProject(project.id, input)
        : await projectsApi.createProject({
            ...input,
            key: values.key,
            memberIds: values.memberIds.filter((id) => id !== values.ownerId),
          });
      router.push(`/projects/${saved.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  const cancelHref = project ? `/projects/${project.id}` : '/projects';
  // The Admin sees every project, so only Team Members are offered here.
  const others = people.filter(
    (p) => p.id !== values.ownerId && p.role === 'MEMBER',
  );

  return (
    <Card className="p-5 sm:p-6">
      <form onSubmit={submit} className="space-y-5">
        {loadError && <Alert tone="error">{loadError}</Alert>}
        {error && <Alert tone="error">{error}</Alert>}

        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
          <Field label="Project name">
            {(id) => (
              <Input
                id={id}
                required
                minLength={2}
                maxLength={120}
                value={values.name}
                onChange={onName}
              />
            )}
          </Field>
          <Field
            label="Key"
            hint={
              editing
                ? 'The key cannot be changed.'
                : 'Used in task IDs (WEB-12).'
            }
          >
            {(id, hint) => (
              <Input
                id={id}
                required
                disabled={editing}
                aria-describedby={hint}
                maxLength={10}
                className="font-mono uppercase"
                value={values.key}
                onChange={(e) => {
                  setKeyTouched(true);
                  setValues((v) => ({
                    ...v,
                    key: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                  }));
                }}
              />
            )}
          </Field>
        </div>

        <Field label="Description" hint="Optional. What is this project for?">
          {(id, hint) => (
            <textarea
              id={id}
              aria-describedby={hint}
              rows={4}
              maxLength={5000}
              value={values.description}
              onChange={set('description')}
              className="block w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-royal-500 focus:outline-none focus:ring-2 focus:ring-royal-500/20"
            />
          )}
        </Field>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Owner">
            {(id) => (
              <Select
                id={id}
                required
                value={values.ownerId}
                onChange={set('ownerId')}
              >
                <option value="" disabled>
                  Choose an owner
                </option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.role === 'ADMIN'
                      ? `${p.name} (Admin)`
                      : `${p.name} · ${p.email}`}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Status">
            {(id) => (
              <Select id={id} value={values.status} onChange={set('status')}>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {PROJECT_STATUS_LABELS[s]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Priority">
            {(id) => (
              <Select
                id={id}
                value={values.priority}
                onChange={set('priority')}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABELS[p]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Start date">
            {(id) => (
              <Input
                id={id}
                type="date"
                value={values.startDate}
                onChange={set('startDate')}
              />
            )}
          </Field>
          <Field label="Target date">
            {(id) => (
              <Input
                id={id}
                type="date"
                min={values.startDate || undefined}
                value={values.targetDate}
                onChange={set('targetDate')}
              />
            )}
          </Field>
        </div>

        {!editing && (
          <fieldset>
            <legend className="text-sm font-medium text-navy-900">
              Members
            </legend>
            <p className="mt-0.5 text-xs text-slate-500">
              The owner is added automatically. You can change members later.
            </p>
            {others.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">
                No other active accounts yet.
              </p>
            ) : (
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {others.map((p) => (
                  <label
                    key={p.id}
                    className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm hover:bg-surface"
                  >
                    <input
                      type="checkbox"
                      className="size-4 accent-royal-600"
                      checked={values.memberIds.includes(p.id)}
                      onChange={() => toggleMember(p.id)}
                    />
                    <span className="min-w-0">
                      <span className="block truncate">{p.name}</span>
                      <span className="block truncate text-xs text-slate-500">
                        {p.email}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        )}

        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Link
            href={cancelHref}
            className="inline-flex items-center rounded-lg border border-border bg-white px-4 py-2 text-sm font-medium text-navy-800 hover:bg-surface"
          >
            Cancel
          </Link>
          <Button type="submit" loading={saving}>
            {editing ? 'Save changes' : 'Create project'}
          </Button>
        </div>
      </form>
    </Card>
  );
}
