'use client';

import { useState } from 'react';
import type { PublicUser } from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { timezones } from '@/lib/format';

export interface MemberFormValues {
  name: string;
  email: string;
  timezone: string;
  joinedAt: string;
}

/** Create or edit a Team Member. */
export function MemberForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: PublicUser;
  submitLabel: string;
  onSubmit: (values: MemberFormValues) => Promise<void>;
  onCancel: () => void;
}) {
  const [values, setValues] = useState<MemberFormValues>({
    name: initial?.name ?? '',
    email: initial?.email ?? '',
    timezone: initial?.timezone ?? '',
    joinedAt: initial?.joinedAt.slice(0, 10) ?? '',
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set =
    (key: keyof MemberFormValues) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setValues((v) => ({ ...v, [key]: event.target.value }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await onSubmit(values);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      <Field label="Full name">
        {(id) => (
          <Input
            id={id}
            required
            minLength={2}
            maxLength={100}
            value={values.name}
            onChange={set('name')}
          />
        )}
      </Field>
      <Field label="Work email" hint="They sign in with this email.">
        {(id, hint) => (
          <Input
            id={id}
            type="email"
            required
            aria-describedby={hint}
            value={values.email}
            onChange={set('email')}
          />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Joining date">
          {(id) => (
            <Input
              id={id}
              type="date"
              value={values.joinedAt}
              onChange={set('joinedAt')}
            />
          )}
        </Field>
        <Field label="Timezone">
          {(id) => (
            <Select id={id} value={values.timezone} onChange={set('timezone')}>
              <option value="">Organisation default</option>
              {timezones(values.timezone).map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
