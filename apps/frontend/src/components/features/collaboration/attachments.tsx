'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download,
  FileText,
  Image as ImageIcon,
  Paperclip,
  Trash2,
  X,
} from 'lucide-react';
import {
  ALLOWED_FILE_ACCEPT,
  MAX_FILE_SIZE_BYTES,
  allowedMimeType,
  formatBytes,
  type AttachmentView,
} from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/auth-context';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/services/api-client';
import * as api from '@/services/collaboration.api';

/** A reason a file cannot be uploaded, checked before asking the server. */
export function fileProblem(file: File): string | null {
  if (!allowedMimeType(file.name)) {
    return `${file.name}: this file type is not allowed.`;
  }
  if (file.size === 0) return `${file.name} is empty.`;
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return `${file.name} is larger than 25 MB.`;
  }
  return null;
}

/** Fetches a 5-minute link and starts the download. */
export async function downloadAttachment(id: string): Promise<void> {
  const { url } = await api.downloadLink(id);
  const link = document.createElement('a');
  link.href = url;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function FileIcon({ mimeType }: { mimeType: string }) {
  const Icon = mimeType.startsWith('image/') ? ImageIcon : FileText;
  return <Icon className="size-4 shrink-0 text-slate-500" aria-hidden="true" />;
}

/** One file with download (and delete when allowed). */
export function AttachmentChip({
  file,
  onDeleted,
  compact,
}: {
  file: AttachmentView;
  onDeleted?: (id: string) => void;
  compact?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className={cn(
        'flex min-w-0 items-center gap-2 rounded-lg border border-border bg-white',
        compact ? 'px-2 py-1' : 'px-3 py-2',
      )}
    >
      <FileIcon mimeType={file.mimeType} />
      <button
        type="button"
        onClick={() => run(() => downloadAttachment(file.id))}
        disabled={busy}
        className="min-w-0 flex-1 truncate text-left text-sm font-medium text-royal-700 hover:underline"
        title={`Download ${file.name}`}
      >
        {file.name}
      </button>
      <span className="shrink-0 text-xs text-slate-500">
        {formatBytes(file.sizeBytes)}
      </span>
      <button
        type="button"
        onClick={() => run(() => downloadAttachment(file.id))}
        disabled={busy}
        aria-label={`Download ${file.name}`}
        className="rounded p-1 text-slate-500 hover:bg-surface"
      >
        <Download className="size-4" aria-hidden="true" />
      </button>
      {file.canDelete && onDeleted && (
        <button
          type="button"
          onClick={() =>
            run(async () => {
              await api.deleteAttachment(file.id);
              onDeleted(file.id);
            })
          }
          disabled={busy}
          aria-label={`Delete ${file.name}`}
          className="rounded p-1 text-slate-500 hover:bg-red-50 hover:text-red-700"
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </button>
      )}
      {error && (
        <span role="alert" className="sr-only">
          {error}
        </span>
      )}
    </div>
  );
}

/** Files of a task, project or announcement, with upload. */
export function FilesPanel({
  ownerType,
  ownerId,
  canUpload,
  emptyText = 'No files yet.',
}: {
  ownerType: 'TASK' | 'PROJECT' | 'ANNOUNCEMENT';
  ownerId: string;
  canUpload: boolean;
  emptyText?: string;
}) {
  const { user } = useAuth();
  const [files, setFiles] = useState<AttachmentView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      setFiles(await api.listAttachments(ownerType, ownerId));
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [ownerType, ownerId]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  async function upload(list: FileList | null) {
    if (!list?.length) return;
    setError(null);
    const chosen = [...list];
    const problems = chosen.map(fileProblem).filter(Boolean);
    if (problems.length) {
      setError(problems.join(' '));
    }
    const ok = chosen.filter((f) => !fileProblem(f));
    setUploading(ok.map((f) => f.name));
    const failures: string[] = [];
    for (const file of ok) {
      try {
        await api.uploadFile(file, ownerType, ownerId);
      } catch (err) {
        failures.push(`${file.name}: ${errorMessage(err)}`);
      }
      setUploading((names) => names.filter((n) => n !== file.name));
    }
    if (failures.length) setError([...problems, ...failures].join(' '));
    if (input.current) input.current.value = '';
    await load();
  }

  return (
    <div className="space-y-3">
      {error && <Alert tone="error">{error}</Alert>}
      {canUpload && (
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={input}
            type="file"
            multiple
            accept={ALLOWED_FILE_ACCEPT}
            className="sr-only"
            id={`upload-${ownerType}-${ownerId}`}
            onChange={(e) => void upload(e.target.files)}
          />
          <Button
            variant="secondary"
            size="sm"
            loading={uploading.length > 0}
            onClick={() => input.current?.click()}
          >
            <Paperclip className="size-4" aria-hidden="true" />
            Upload files
          </Button>
          <span className="text-xs text-slate-500">
            PDF, images, Office, TXT, CSV or ZIP. Up to 25 MB each.
          </span>
        </div>
      )}
      {uploading.length > 0 && (
        <p className="text-sm text-slate-500" role="status">
          Uploading {uploading.join(', ')}…
        </p>
      )}
      {files === null && !error && (
        <p className="py-4 text-center text-sm text-slate-500">Loading…</p>
      )}
      {files?.length === 0 && uploading.length === 0 && (
        <p className="py-4 text-center text-sm text-slate-500">{emptyText}</p>
      )}
      <ul className="space-y-2">
        {files?.map((file) => (
          <li key={file.id}>
            <AttachmentChip
              file={file}
              onDeleted={(id) =>
                setFiles((list) => list?.filter((f) => f.id !== id) ?? null)
              }
            />
            <p className="mt-0.5 pl-1 text-[11px] text-slate-500">
              {file.uploadedBy.name} ·{' '}
              {formatDateTime(file.createdAt, user?.timezone)}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface DraftFile {
  key: string;
  name: string;
  sizeBytes: number;
  /** Set once uploaded. */
  id: string | null;
  error: string | null;
}

/**
 * Files picked for a message or progress update: uploaded straight away,
 * attached when the message or update is sent.
 */
export function useDraftUploads(ownerType: 'MESSAGE' | 'TASK_UPDATE') {
  const [files, setFiles] = useState<DraftFile[]>([]);

  const add = useCallback(
    async (list: FileList | null) => {
      if (!list?.length) return;
      for (const file of [...list]) {
        const key = `${file.name}-${file.size}-${Math.random()}`;
        const problem = fileProblem(file);
        setFiles((current) => [
          ...current,
          {
            key,
            name: file.name,
            sizeBytes: file.size,
            id: null,
            error: problem,
          },
        ]);
        if (problem) continue;
        try {
          const saved = await api.uploadFile(file, ownerType);
          setFiles((current) =>
            current.map((f) => (f.key === key ? { ...f, id: saved.id } : f)),
          );
        } catch (err) {
          setFiles((current) =>
            current.map((f) =>
              f.key === key ? { ...f, error: errorMessage(err) } : f,
            ),
          );
        }
      }
    },
    [ownerType],
  );

  const remove = useCallback((key: string) => {
    setFiles((current) => current.filter((f) => f.key !== key));
  }, []);

  const clear = useCallback(() => setFiles([]), []);

  const ready = files.filter((f) => f.id && !f.error).map((f) => f.id!);
  const busy = files.some((f) => !f.id && !f.error);
  return { files, add, remove, clear, ready, busy };
}

/** The picked files under a composer, with upload state. */
export function DraftFileList({
  files,
  onRemove,
}: {
  files: DraftFile[];
  onRemove: (key: string) => void;
}) {
  if (files.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {files.map((f) => (
        <li
          key={f.key}
          className={cn(
            'flex max-w-full items-center gap-2 rounded-lg border px-2 py-1 text-xs',
            f.error
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-border bg-surface text-slate-700',
          )}
        >
          <Paperclip className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{f.name}</span>
          <span className="shrink-0 text-slate-500">
            {f.error ? f.error : f.id ? formatBytes(f.sizeBytes) : 'Uploading…'}
          </span>
          <button
            type="button"
            onClick={() => onRemove(f.key)}
            aria-label={`Remove ${f.name}`}
            className="rounded p-0.5 hover:bg-white"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}
