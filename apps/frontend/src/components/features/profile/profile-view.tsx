'use client';

import { useState } from 'react';
import { ROLE_LABELS } from '@inteflow/shared';
import { ChangePasswordForm } from '@/components/features/change-password-form';
import { NotificationPreferencesCard } from './notification-preferences';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/field';
import { useAuth } from '@/contexts/auth-context';
import { formatDate, formatDateTime, timezones } from '@/lib/format';
import { errorMessage } from '@/services/api-client';
import { updateProfile } from '@/services/users.api';

export function ProfileView() {
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [timezone, setTimezone] = useState(user?.timezone ?? '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  if (!user) return null;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const updated = await updateProfile({
        name,
        timezone: timezone || null,
      });
      setUser(updated);
      setMessage({ tone: 'success', text: 'Profile saved.' });
    } catch (error) {
      setMessage({ tone: 'error', text: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-navy-900 sm:text-2xl">
          My profile
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Your account details, password and notifications.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Profile"
            description="Your email and role are managed by the Admin."
          />
          <form onSubmit={save} className="space-y-4 px-5 py-4">
            {message && <Alert tone={message.tone}>{message.text}</Alert>}
            <Field label="Name">
              {(id) => (
                <Input
                  id={id}
                  required
                  minLength={2}
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              )}
            </Field>
            <Field label="Email">
              {(id) => <Input id={id} value={user.email} disabled readOnly />}
            </Field>
            <Field
              label="Timezone"
              hint="Dates and deadlines are shown in this timezone."
            >
              {(id, hint) => (
                <Select
                  id={id}
                  aria-describedby={hint}
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                >
                  <option value="">Organisation default</option>
                  {timezones(timezone).map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <dl className="grid grid-cols-2 gap-3 rounded-lg bg-surface px-3 py-3 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Role</dt>
                <dd className="font-medium text-navy-900">
                  {ROLE_LABELS[user.role]}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Joined</dt>
                <dd className="font-medium text-navy-900">
                  {formatDate(user.joinedAt, user.timezone)}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-slate-500">Last sign-in</dt>
                <dd className="font-medium text-navy-900">
                  {formatDateTime(user.lastLoginAt, user.timezone)}
                </dd>
              </div>
            </dl>
            <Button type="submit" loading={saving}>
              Save profile
            </Button>
          </form>
        </Card>

        <Card>
          <CardHeader
            title="Change password"
            description="You will stay signed in here; other devices are signed out."
          />
          <div className="px-5 py-4">
            <ChangePasswordForm />
          </div>
        </Card>
      </div>

      <NotificationPreferencesCard />
    </div>
  );
}
