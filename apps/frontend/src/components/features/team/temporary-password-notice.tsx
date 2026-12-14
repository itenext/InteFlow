'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { UserWithTemporaryPassword } from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

/** Shows a temporary password once, with a copy button. */
export function TemporaryPasswordNotice({
  result,
  onClose,
}: {
  result: UserWithTemporaryPassword;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(result.temporaryPassword);
    setCopied(true);
  }

  return (
    <div className="space-y-4">
      <Alert tone="info">
        Share this password with {result.user.name} privately. It is shown only
        once. They will choose their own password at first sign-in.
      </Alert>
      <dl className="space-y-3 rounded-lg bg-surface p-4 text-sm">
        <div>
          <dt className="text-xs text-slate-500">Email</dt>
          <dd className="font-medium text-navy-900">{result.user.email}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Temporary password</dt>
          <dd className="mt-1 flex items-center gap-2">
            <code className="rounded-md border border-border bg-white px-2 py-1 font-mono text-base tracking-wide text-navy-900">
              {result.temporaryPassword}
            </code>
            <Button variant="secondary" size="sm" onClick={copy}>
              {copied ? (
                <Check className="size-3.5" aria-hidden="true" />
              ) : (
                <Copy className="size-3.5" aria-hidden="true" />
              )}
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </dd>
        </div>
      </dl>
      <div className="flex justify-end">
        <Button onClick={onClose}>Done</Button>
      </div>
    </div>
  );
}
