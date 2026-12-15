'use client';

import { useCallback, useEffect, useState } from 'react';
import { UserMinus, UserPlus } from 'lucide-react';
import {
  ROLE_LABELS,
  type ProjectDetail,
  type ProjectMemberView,
  type PublicUser,
} from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { useAuth } from '@/contexts/auth-context';
import { cn } from '@/lib/cn';
import { formatDate, avatarTone, initials } from '@/lib/format';
import { errorMessage } from '@/services/api-client';
import * as projectsApi from '@/services/projects.api';
import * as usersApi from '@/services/users.api';

export function ProjectMembers({
  project,
  editable,
  onChanged,
}: {
  project: ProjectDetail;
  editable: boolean;
  onChanged: () => Promise<void>;
}) {
  const { user: me } = useAuth();
  const [members, setMembers] = useState<ProjectMemberView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<ProjectMemberView | null>(null);
  const [candidates, setCandidates] = useState<PublicUser[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setMembers(await projectsApi.listMembers(project.id));
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [project.id]);

  useEffect(() => {
    // Deferred so the effect itself does not set state synchronously.
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  async function openAdd() {
    setDialogError(null);
    setSelected([]);
    setAdding(true);
    try {
      const result = await usersApi.listUsers({
        status: 'active',
        pageSize: 100,
      });
      const current = new Set(members.map((m) => m.id));
      // The Admin sees every project already, so only Team Members are offered.
      setCandidates(
        result.data.filter((u) => u.role === 'MEMBER' && !current.has(u.id)),
      );
    } catch (err) {
      setDialogError(errorMessage(err));
    }
  }

  async function add() {
    setSaving(true);
    setDialogError(null);
    try {
      setMembers(await projectsApi.addMembers(project.id, selected));
      setAdding(false);
      await onChanged();
    } catch (err) {
      setDialogError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!removing) return;
    setSaving(true);
    setDialogError(null);
    try {
      setMembers(await projectsApi.removeMember(project.id, removing.id));
      setRemoving(null);
      await onChanged();
    } catch (err) {
      setDialogError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title={`Members (${members.length})`}
        description="Only members and the Admin can see this project."
        action={
          editable ? (
            <Button size="sm" onClick={openAdd}>
              <UserPlus className="size-3.5" aria-hidden="true" />
              Add members
            </Button>
          ) : undefined
        }
      />
      {error && (
        <div className="p-5">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      {loading && (
        <p className="px-5 py-8 text-center text-sm text-fg-subtle">Loading…</p>
      )}
      <ul className="divide-y divide-border">
        {members.map((member) => (
          <li
            key={member.id}
            className="flex flex-col gap-3 px-5 py-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                  avatarTone(member.name),
                )}
              >
                {initials(member.name)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-fg">
                  {member.name}
                  {member.id === me?.id && (
                    <span className="font-normal text-fg-subtle"> (you)</span>
                  )}
                </p>
                <p className="truncate text-xs text-fg-subtle">
                  {member.email ?? ROLE_LABELS[member.role]}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:justify-end">
              {member.isOwner && (
                <span className="rounded-full bg-inverse px-2 py-0.5 text-xs font-medium text-inverse-fg">
                  Owner
                </span>
              )}
              {!member.isActive && (
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-fg-muted">
                  Deactivated
                </span>
              )}
              <span className="text-xs text-fg-subtle">
                Added {formatDate(member.addedAt, me?.timezone)}
              </span>
              {editable && !member.isOwner && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="text-red-700"
                  onClick={() => {
                    setDialogError(null);
                    setRemoving(member);
                  }}
                >
                  <UserMinus className="size-3.5" aria-hidden="true" />
                  Remove
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>

      <Dialog
        open={adding}
        title="Add members"
        description="Choose active accounts to add to this project."
        onClose={() => setAdding(false)}
      >
        {dialogError && (
          <Alert tone="error" className="mb-4">
            {dialogError}
          </Alert>
        )}
        {candidates.length === 0 ? (
          <p className="text-sm text-fg-subtle">
            Every active Team Member is already in this project.
          </p>
        ) : (
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {candidates.map((person) => (
              <label
                key={person.id}
                className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm hover:bg-hover"
              >
                <input
                  type="checkbox"
                  className="size-4 accent-royal-600"
                  checked={selected.includes(person.id)}
                  onChange={() =>
                    setSelected((s) =>
                      s.includes(person.id)
                        ? s.filter((id) => id !== person.id)
                        : [...s, person.id],
                    )
                  }
                />
                <span className="min-w-0">
                  <span className="block truncate">{person.name}</span>
                  <span className="block truncate text-xs text-fg-subtle">
                    {person.email}
                  </span>
                </span>
              </label>
            ))}
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setAdding(false)}>
            Cancel
          </Button>
          <Button
            loading={saving}
            disabled={selected.length === 0}
            onClick={add}
          >
            Add {selected.length > 0 ? selected.length : ''}
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={removing !== null}
        title={`Remove ${removing?.name ?? 'member'}?`}
        description="They lose access to this project straight away. The project's history keeps their past activity."
        onClose={() => setRemoving(null)}
      >
        {dialogError && (
          <Alert tone="error" className="mb-4">
            {dialogError}
          </Alert>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setRemoving(null)}>
            Cancel
          </Button>
          <Button variant="danger" loading={saving} onClick={remove}>
            Remove
          </Button>
        </div>
      </Dialog>
    </Card>
  );
}
