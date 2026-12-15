'use client';

import { useEffect, useState } from 'react';
import {
  NOTIFICATION_PREFERENCES,
  type NotificationType,
} from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { useAuth } from '@/contexts/auth-context';
import { errorMessage } from '@/services/api-client';
import * as api from '@/services/collaboration.api';

/** Turn notification types on or off (saved on the server, per person). */
export function NotificationPreferencesCard() {
  const { user } = useAuth();
  const [muted, setMuted] = useState<Set<NotificationType> | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    api
      .getNotificationPreferences()
      .then((p) => setMuted(new Set(p.muted)))
      .catch((err) => setMessage({ tone: 'error', text: errorMessage(err) }));
  }, []);

  if (!user) return null;
  const options = NOTIFICATION_PREFERENCES.filter(
    (p) => !p.adminOnly || user.role === 'ADMIN',
  );

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!muted) return;
    setSaving(true);
    setMessage(null);
    try {
      const saved = await api.setNotificationPreferences([...muted]);
      setMuted(new Set(saved.muted));
      setMessage({ tone: 'success', text: 'Notification settings saved.' });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Notifications"
        description="Choose what appears in your bell. Messages and announcements still show their unread counts."
      />
      <form onSubmit={save} className="space-y-4 px-5 py-4">
        {message && <Alert tone={message.tone}>{message.text}</Alert>}
        {muted === null ? (
          <div className="h-40 animate-pulse rounded-lg bg-surface" />
        ) : (
          <fieldset>
            <legend className="sr-only">Notification types</legend>
            <ul className="grid gap-3 sm:grid-cols-2">
              {options.map((o) => {
                const on = !muted.has(o.type);
                return (
                  <li key={o.type}>
                    <label className="flex cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        className="mt-0.5 size-4 accent-royal-600"
                        checked={on}
                        onChange={() => {
                          const next = new Set(muted);
                          if (on) next.add(o.type);
                          else next.delete(o.type);
                          setMuted(next);
                        }}
                      />
                      <span>
                        <span className="block text-sm font-medium text-navy-900">
                          {o.label}
                        </span>
                        <span className="block text-xs text-slate-500">
                          {o.description}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        )}
        <Button type="submit" loading={saving} disabled={muted === null}>
          Save notification settings
        </Button>
      </form>
    </Card>
  );
}
