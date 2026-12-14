'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { LogIn } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { useAuth } from '@/contexts/auth-context';
import { errorMessage } from '@/services/api-client';

/** Only allow redirects to pages of this app (no open redirects). */
function safeNext(value: string | null): string {
  return value && value.startsWith('/') && !value.startsWith('//')
    ? value
    : '/dashboard';
}

export function LoginForm() {
  const { login, status, user } = useAuth();
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Already signed in (for example a returning visitor): go straight in.
  useEffect(() => {
    if (status === 'authenticated' && user) {
      router.replace(user.mustChangePassword ? '/change-password' : next);
    }
  }, [status, user, next, router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login({ email, password, rememberMe });
      // The effect above redirects once the session is stored.
      // Next.js may keep this page's state for back navigation, so clear
      // it: after signing out, the form must be empty and usable again.
      setEmail('');
      setPassword('');
      setRememberMe(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-6 space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      <Field label="Email">
        {(id) => (
          <Input
            id={id}
            type="email"
            autoComplete="email"
            required
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        )}
      </Field>
      <Field label="Password">
        {(id) => (
          <Input
            id={id}
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        )}
      </Field>
      <label className="flex items-center gap-2 text-sm text-slate-600">
        <input
          type="checkbox"
          checked={rememberMe}
          onChange={(e) => setRememberMe(e.target.checked)}
          className="size-4 rounded border-border accent-royal-600"
        />
        Keep me signed in for 30 days
      </label>
      <Button type="submit" loading={submitting} className="w-full">
        {!submitting && <LogIn className="size-4" aria-hidden="true" />}
        Sign in
      </Button>
    </form>
  );
}
