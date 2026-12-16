'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FileText, FilePlus2 } from 'lucide-react';
import { DOC_TITLE_MAX, type DocTreeItem } from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Field, Input } from '@/components/ui/field';
import { useAuth } from '@/contexts/auth-context';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { errorMessage } from '@/services/api-client';
import * as docsApi from '@/services/docs.api';

/** Children by parent id ('' for top-level pages). */
function byParent(items: DocTreeItem[]) {
  const map = new Map<string, DocTreeItem[]>();
  for (const item of items) {
    const key = item.parentId ?? '';
    map.set(key, [...(map.get(key) ?? []), item]);
  }
  return map;
}

/** The page tree of a project, as nested links. */
export function DocsTree({
  items,
  currentId,
  showMeta = false,
}: {
  items: DocTreeItem[];
  currentId?: string;
  /** Who edited last and when (the project's Docs tab). */
  showMeta?: boolean;
}) {
  const { user } = useAuth();
  const children = useMemo(() => byParent(items), [items]);
  const render = (parentId: string, level: number): React.ReactNode => {
    const list = children.get(parentId);
    if (!list?.length) return null;
    return (
      <ul className={cn(level > 0 && 'ml-4 border-l border-border pl-2')}>
        {list.map((item) => (
          <li key={item.id}>
            <Link
              href={`/docs/${item.id}`}
              aria-current={item.id === currentId ? 'page' : undefined}
              className={cn(
                'flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-hover',
                item.id === currentId
                  ? 'bg-hover font-medium text-fg'
                  : 'text-fg-muted',
              )}
            >
              <FileText
                className="size-4 shrink-0 text-fg-subtle"
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1 truncate">{item.title}</span>
              {showMeta && (
                <span className="hidden shrink-0 text-xs text-fg-subtle sm:inline">
                  {item.updatedBy.name} ·{' '}
                  {formatDateTime(item.updatedAt, user?.timezone)}
                </span>
              )}
            </Link>
            {render(item.id, level + 1)}
          </li>
        ))}
      </ul>
    );
  };
  return <nav aria-label="Pages">{render('', 0)}</nav>;
}

/** Asks for a title, creates the page and opens it in the editor. */
export function NewPageDialog({
  projectId,
  parentId,
  parentTitle,
  open,
  onClose,
}: {
  projectId: string;
  parentId?: string;
  parentTitle?: string;
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog
      open={open}
      title={parentTitle ? 'New sub-page' : 'New page'}
      description={
        parentTitle
          ? `Under "${parentTitle}". Everyone in the project can read and edit it.`
          : 'Everyone in the project can read and edit it.'
      }
      onClose={onClose}
    >
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            const page = await docsApi.createDoc(projectId, {
              title,
              ...(parentId ? { parentId } : {}),
            });
            router.push(`/docs/${page.id}?edit=1`);
          } catch (err) {
            setError(errorMessage(err));
            setBusy(false);
          }
        }}
      >
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="Title">
          {(id) => (
            <Input
              id={id}
              required
              autoFocus
              maxLength={DOC_TITLE_MAX}
              placeholder="Onboarding guide"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy} disabled={!title.trim()}>
            Create and edit
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** The Docs tab of a project. */
export function ProjectDocs({
  projectId,
  editable,
}: {
  projectId: string;
  editable: boolean;
}) {
  const [items, setItems] = useState<DocTreeItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let active = true;
    docsApi
      .docTree(projectId)
      .then((list) => active && setItems(list))
      .catch((err) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, [projectId]);

  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-fg">Docs</h2>
          <p className="text-xs text-fg-subtle">
            Pages everyone in the project can read and edit, with full history.
          </p>
        </div>
        {editable && (
          <Button size="sm" onClick={() => setCreating(true)}>
            <FilePlus2 className="size-4" aria-hidden="true" />
            New page
          </Button>
        )}
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {items === null && !error && (
        <p className="py-6 text-center text-sm text-fg-subtle">Loading…</p>
      )}
      {items?.length === 0 && (
        <EmptyState
          compact
          icon={FileText}
          title="No pages yet"
          description="Write down how things work: onboarding, decisions, specs, meeting notes."
        />
      )}
      {items && items.length > 0 && <DocsTree items={items} showMeta />}
      {creating && (
        <NewPageDialog
          open
          projectId={projectId}
          onClose={() => setCreating(false)}
        />
      )}
    </Card>
  );
}
