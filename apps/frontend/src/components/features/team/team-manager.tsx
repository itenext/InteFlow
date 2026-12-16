'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  KeyRound,
  Pencil,
  Search,
  UserCheck,
  UserPlus,
  UserX,
} from 'lucide-react';
import {
  ROLE_LABELS,
  type AccountUsage,
  type PaginationMeta,
  type PublicUser,
  type UserWithTemporaryPassword,
} from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/field';
import { StatusBadge } from '@/components/ui/status-badge';
import { useAuth } from '@/contexts/auth-context';
import { PresenceDot } from '@/components/features/collaboration/presence';
import { cn } from '@/lib/cn';
import { formatDate, formatDateTime, avatarTone, initials } from '@/lib/format';
import { errorMessage } from '@/services/api-client';
import * as usersApi from '@/services/users.api';
import { MemberForm, type MemberFormValues } from './member-form';
import { TemporaryPasswordNotice } from './temporary-password-notice';

type StatusFilter = 'active' | 'inactive' | 'all';

type DialogState =
  | { kind: 'create' }
  | { kind: 'edit'; user: PublicUser }
  | {
      kind: 'confirm';
      action: 'deactivate' | 'reactivate' | 'reset';
      user: PublicUser;
    }
  | { kind: 'password'; result: UserWithTemporaryPassword }
  | null;

const PAGE_SIZE = 20;

export function TeamManager() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [usage, setUsage] = useState<AccountUsage | null>(null);
  const [status, setStatus] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [acting, setActing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [list, accountUsage] = await Promise.all([
        usersApi.listUsers({ status, search, page, pageSize: PAGE_SIZE }),
        usersApi.getAccountUsage(),
      ]);
      setUsers(list.data);
      setMeta(list.meta ?? null);
      setUsage(accountUsage);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [status, search, page]);

  useEffect(() => {
    // Small delay so typing in search does not send a request per key.
    const timer = setTimeout(load, search ? 250 : 0);
    return () => clearTimeout(timer);
  }, [load, search]);

  const limitReached = usage
    ? usage.activeUsers >= usage.maxActiveUsers
    : false;

  async function create(values: MemberFormValues) {
    try {
      const result = await usersApi.createUser({
        name: values.name,
        email: values.email,
        timezone: values.timezone || undefined,
        joinedAt: values.joinedAt || undefined,
      });
      setDialog({ kind: 'password', result });
      await load();
    } catch (err) {
      throw new Error(errorMessage(err));
    }
  }

  async function edit(user: PublicUser, values: MemberFormValues) {
    try {
      await usersApi.updateUser(user.id, {
        name: values.name,
        email: values.email,
        timezone: values.timezone || null,
        ...(values.joinedAt ? { joinedAt: values.joinedAt } : {}),
      });
      setDialog(null);
      await load();
    } catch (err) {
      throw new Error(errorMessage(err));
    }
  }

  async function confirmAction() {
    if (dialog?.kind !== 'confirm') return;
    setActing(true);
    setActionError(null);
    try {
      if (dialog.action === 'deactivate') {
        await usersApi.deactivateUser(dialog.user.id);
        setDialog(null);
      } else if (dialog.action === 'reactivate') {
        await usersApi.reactivateUser(dialog.user.id);
        setDialog(null);
      } else {
        const result = await usersApi.resetCredentials(dialog.user.id);
        setDialog({ kind: 'password', result });
      }
      await load();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setActing(false);
    }
  }

  function closeDialog() {
    setDialog(null);
    setActionError(null);
  }

  const actionsFor = (user: PublicUser) => {
    if (user.role === 'ADMIN' || user.id === me?.id) return null;
    return (
      <div className="flex flex-wrap gap-1.5 md:flex-nowrap md:justify-end">
        <Button
          variant="secondary"
          size="sm"
          title="Edit"
          onClick={() => setDialog({ kind: 'edit', user })}
        >
          <Pencil className="size-3.5" aria-hidden="true" />
          <span className="md:max-2xl:sr-only">Edit</span>
        </Button>
        {user.isActive ? (
          <>
            <Button
              variant="secondary"
              size="sm"
              title="Reset password"
              onClick={() =>
                setDialog({ kind: 'confirm', action: 'reset', user })
              }
            >
              <KeyRound className="size-3.5" aria-hidden="true" />
              <span className="md:max-2xl:sr-only">Reset password</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className="text-red-700"
              title="Deactivate"
              onClick={() =>
                setDialog({ kind: 'confirm', action: 'deactivate', user })
              }
            >
              <UserX className="size-3.5" aria-hidden="true" />
              <span className="md:max-2xl:sr-only">Deactivate</span>
            </Button>
          </>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            disabled={limitReached}
            title={
              limitReached
                ? 'The active-account limit is reached'
                : 'Reactivate'
            }
            onClick={() =>
              setDialog({ kind: 'confirm', action: 'reactivate', user })
            }
          >
            <UserCheck className="size-3.5" aria-hidden="true" />
            <span className="md:max-2xl:sr-only">Reactivate</span>
          </Button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-fg">
            Team
          </h1>
          <p className="mt-1 text-sm text-fg-muted">
            {usage
              ? `${usage.activeUsers} of ${usage.maxActiveUsers} active accounts in use`
              : 'Manage Team Member accounts'}
          </p>
        </div>
        <Button
          onClick={() => setDialog({ kind: 'create' })}
          disabled={limitReached}
          title={
            limitReached ? 'Deactivate an account to add a new one' : undefined
          }
        >
          <UserPlus className="size-4" aria-hidden="true" />
          Add member
        </Button>
      </div>

      {limitReached && (
        <Alert tone="info">
          All {usage?.maxActiveUsers} active accounts are in use. Deactivate an
          account before adding a new member.
        </Alert>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-subtle"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Search by name or email"
            placeholder="Search by name or email"
            className="pl-9"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <Select
          aria-label="Account status"
          className="sm:w-44"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as StatusFilter);
            setPage(1);
          }}
        >
          <option value="all">All accounts</option>
          <option value="active">Active</option>
          <option value="inactive">Deactivated</option>
        </Select>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      <Card className="overflow-hidden">
        {/* Desktop table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-xs font-medium text-fg-subtle">
              <tr>
                <th className="px-5 py-3 font-medium">Name</th>
                <th className="px-5 py-3 font-medium">Role</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">Joined</th>
                <th className="px-5 py-3 font-medium">Last sign-in</th>
                <th className="px-5 py-3 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border [&>tr]:transition-colors [&>tr:hover]:bg-hover/50">
              {users.map((user) => (
                <tr key={user.id} className="align-middle">
                  <td className="px-5 py-3">
                    <PersonCell user={user} />
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 text-fg-muted">
                    {ROLE_LABELS[user.role]}
                  </td>
                  <td className="px-5 py-3">
                    <AccountStatus user={user} />
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 text-fg-muted">
                    {formatDate(user.joinedAt, me?.timezone)}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 text-fg-muted">
                    {formatDateTime(user.lastLoginAt, me?.timezone)}
                  </td>
                  <td className="px-5 py-3">{actionsFor(user)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile cards */}
        <ul className="divide-y divide-border md:hidden">
          {users.map((user) => (
            <li key={user.id} className="space-y-3 px-4 py-4">
              <div className="flex items-start justify-between gap-3">
                <PersonCell user={user} />
                <AccountStatus user={user} />
              </div>
              <dl className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <dt className="text-fg-subtle">Role</dt>
                  <dd className="text-fg">{ROLE_LABELS[user.role]}</dd>
                </div>
                <div>
                  <dt className="text-fg-subtle">Last sign-in</dt>
                  <dd className="text-fg">
                    {formatDateTime(user.lastLoginAt, me?.timezone)}
                  </dd>
                </div>
              </dl>
              {actionsFor(user)}
            </li>
          ))}
        </ul>

        {!loading && users.length === 0 && (
          <p className="px-5 py-10 text-center text-sm text-fg-subtle">
            No accounts match these filters.
          </p>
        )}
        {loading && users.length === 0 && (
          <p className="px-5 py-10 text-center text-sm text-fg-subtle">
            Loading…
          </p>
        )}

        {meta && meta.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-border px-5 py-3 text-sm">
            <span className="text-fg-subtle">
              Page {meta.page} of {meta.totalPages}
            </span>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= meta.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </Card>

      <Dialog
        open={dialog?.kind === 'create'}
        title="Add a Team Member"
        description="InteFlow creates a temporary password for them."
        onClose={closeDialog}
      >
        <MemberForm
          submitLabel="Create account"
          onSubmit={create}
          onCancel={closeDialog}
        />
      </Dialog>

      <Dialog
        open={dialog?.kind === 'edit'}
        title="Edit member"
        onClose={closeDialog}
      >
        {dialog?.kind === 'edit' && (
          <MemberForm
            initial={dialog.user}
            submitLabel="Save changes"
            onSubmit={(values) => edit(dialog.user, values)}
            onCancel={closeDialog}
          />
        )}
      </Dialog>

      <Dialog
        open={dialog?.kind === 'confirm'}
        title={
          dialog?.kind === 'confirm'
            ? {
                deactivate: `Deactivate ${dialog.user.name}?`,
                reactivate: `Reactivate ${dialog.user.name}?`,
                reset: `Reset ${dialog.user.name}'s password?`,
              }[dialog.action]
            : ''
        }
        onClose={closeDialog}
      >
        {dialog?.kind === 'confirm' && (
          <div className="space-y-4">
            {actionError && <Alert tone="error">{actionError}</Alert>}
            <p className="text-sm text-fg-muted">
              {
                {
                  deactivate:
                    'They are signed out immediately and cannot sign in. Their work history is kept, and you can reactivate them later.',
                  reactivate:
                    'They can sign in again with their existing password.',
                  reset:
                    'They are signed out everywhere and get a new temporary password, which you share with them.',
                }[dialog.action]
              }
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={closeDialog}>
                Cancel
              </Button>
              <Button
                variant={dialog.action === 'deactivate' ? 'danger' : 'primary'}
                loading={acting}
                onClick={confirmAction}
              >
                {
                  {
                    deactivate: 'Deactivate',
                    reactivate: 'Reactivate',
                    reset: 'Reset password',
                  }[dialog.action]
                }
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      <Dialog
        open={dialog?.kind === 'password'}
        title="Account ready"
        onClose={closeDialog}
      >
        {dialog?.kind === 'password' && (
          <TemporaryPasswordNotice
            result={dialog.result}
            onClose={closeDialog}
          />
        )}
      </Dialog>
    </div>
  );
}

function PersonCell({ user }: { user: PublicUser }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="relative block size-9 shrink-0">
        <span
          className={cn(
            'flex size-9 items-center justify-center rounded-full text-xs font-semibold',
            avatarTone(user.name),
          )}
        >
          {initials(user.name)}
        </span>
        <PresenceDot userId={user.id} />
      </span>
      <div className="min-w-0">
        <p className="truncate font-medium text-fg">{user.name}</p>
        <p className="truncate text-xs text-fg-subtle">{user.email}</p>
      </div>
    </div>
  );
}

function AccountStatus({ user }: { user: PublicUser }) {
  if (!user.isActive)
    return <StatusBadge tone="neutral">Deactivated</StatusBadge>;
  if (user.mustChangePassword)
    return <StatusBadge tone="neutral">Invited</StatusBadge>;
  return <StatusBadge tone="good">Active</StatusBadge>;
}
