'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  Bold,
  ChevronRight,
  Code,
  FilePlus2,
  Heading2,
  History,
  Italic,
  Link2,
  List,
  ListChecks,
  Pencil,
  Trash2,
} from 'lucide-react';
import {
  DOC_BODY_MAX,
  DOC_TITLE_MAX,
  type DocPageView,
  type DocRevisionSummary,
  type DocRevisionView,
  type DocTreeItem,
  type MentionCandidate,
} from '@inteflow/shared';
import {
  MentionTextarea,
  mentionIdsIn,
} from '@/components/features/collaboration/mentions';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/field';
import { useAuth } from '@/contexts/auth-context';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { ApiRequestError, errorMessage } from '@/services/api-client';
import * as docsApi from '@/services/docs.api';
import { DocsTree, NewPageDialog } from './docs-tree';
import { Markdown } from './markdown';

/** The doc page route: one keyed view per page, so state resets on navigation. */
export function DocView() {
  const { id } = useParams<{ id: string }>();
  return <DocPage key={id} id={id} />;
}

function DocPage({ id }: { id: string }) {
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [doc, setDoc] = useState<DocPageView | null>(null);
  const [tree, setTree] = useState<DocTreeItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [editing, setEditing] = useState(
    () => searchParams.get('edit') === '1',
  );
  const [historyOpen, setHistoryOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [addingChild, setAddingChild] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const page = await docsApi.getDoc(id);
      setDoc(page);
      setError(null);
      setTree(await docsApi.docTree(page.project.id));
    } catch (err) {
      if ((err as { statusCode?: number }).statusCode === 404)
        setNotFound(true);
      else setError(errorMessage(err));
    }
  }, [id]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  if (notFound) {
    return (
      <div className="space-y-3 py-16 text-center">
        <p className="text-sm text-fg-muted">
          This page does not exist or you are not in its project.
        </p>
        <Link href="/projects" className="text-sm font-medium text-royal-700">
          Back to projects
        </Link>
      </div>
    );
  }
  if (!doc) {
    return error ? (
      <Alert tone="error">{error}</Alert>
    ) : (
      <p className="py-16 text-center text-sm text-fg-subtle">Loading…</p>
    );
  }

  const projectHref = `/projects/${doc.project.id}?tab=docs`;
  const tz = user?.timezone;

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      <aside className="lg:sticky lg:top-4 lg:w-64 lg:shrink-0">
        <Link
          href={projectHref}
          className="mb-3 inline-flex items-center gap-1 text-sm text-fg-muted hover:text-fg"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {doc.project.name}
        </Link>
        <Card className="p-2">
          <p className="px-2 pb-1 pt-1 text-xs font-semibold uppercase tracking-wide text-fg-subtle">
            {doc.project.key} docs
          </p>
          <DocsTree items={tree} currentId={doc.id} />
        </Card>
      </aside>

      <div className="min-w-0 flex-1 space-y-4">
        <nav
          aria-label="Breadcrumb"
          className="flex flex-wrap items-center gap-1 text-sm text-fg-muted"
        >
          <Link href={projectHref} className="hover:text-fg">
            {doc.project.name}
          </Link>
          {doc.path.map((p) => (
            <span key={p.id} className="flex items-center gap-1">
              <ChevronRight
                className="size-3.5 text-fg-subtle"
                aria-hidden="true"
              />
              <Link href={`/docs/${p.id}`} className="hover:text-fg">
                {p.title}
              </Link>
            </span>
          ))}
          <ChevronRight
            className="size-3.5 text-fg-subtle"
            aria-hidden="true"
          />
          <span className="text-fg">{doc.title}</span>
        </nav>

        {doc.project.archived && (
          <Alert tone="info">
            This project is archived, so its pages are read-only.
          </Alert>
        )}

        {editing && doc.canEdit ? (
          <DocEditor
            doc={doc}
            onSaved={(page) => {
              setDoc(page);
              setEditing(false);
              router.replace(`/docs/${page.id}`);
              void docsApi.docTree(page.project.id).then(setTree, () => {});
            }}
            onCancel={(latest) => {
              setDoc(latest);
              setEditing(false);
              router.replace(`/docs/${doc.id}`);
            }}
          />
        ) : (
          <>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <h1 className="text-2xl font-semibold tracking-tight text-fg">
                  {doc.title}
                </h1>
                <p className="mt-1 text-xs text-fg-subtle">
                  Edited by {doc.updatedBy.name} ·{' '}
                  {formatDateTime(doc.updatedAt, tz)} · version {doc.version}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                {doc.canEdit && (
                  <Button size="sm" onClick={() => setEditing(true)}>
                    <Pencil className="size-3.5" aria-hidden="true" />
                    Edit
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setHistoryOpen(true)}
                >
                  <History className="size-3.5" aria-hidden="true" />
                  History
                </Button>
                {doc.canEdit && doc.canAddChild && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setAddingChild(true)}
                  >
                    <FilePlus2 className="size-3.5" aria-hidden="true" />
                    Sub-page
                  </Button>
                )}
                {doc.canDelete && (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Delete page"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </div>
            <Card className="px-6 py-5">
              {doc.body.trim() ? (
                <Markdown body={doc.body} mentions={doc.mentions} />
              ) : (
                <p className="text-sm text-fg-subtle">
                  This page is empty.
                  {doc.canEdit && ' Use Edit to write it.'}
                </p>
              )}
            </Card>
          </>
        )}
      </div>

      {historyOpen && (
        <HistoryDialog
          doc={doc}
          onClose={() => setHistoryOpen(false)}
          onRestored={(page) => {
            setDoc(page);
            setHistoryOpen(false);
          }}
        />
      )}
      {addingChild && (
        <NewPageDialog
          open
          projectId={doc.project.id}
          parentId={doc.id}
          parentTitle={doc.title}
          onClose={() => setAddingChild(false)}
        />
      )}
      <Dialog
        open={confirmDelete}
        title="Delete this page?"
        description="It disappears for everyone in the project. Its history is kept in the audit log."
        onClose={() => setConfirmDelete(false)}
      >
        {error && <Alert tone="error">{error}</Alert>}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await docsApi.deleteDoc(doc.id);
                router.push(projectHref);
              } catch (err) {
                setError(errorMessage(err));
                setBusy(false);
              }
            }}
          >
            Delete page
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

const editorClass =
  'block min-h-[420px] w-full resize-y rounded-b-md border border-t-0 border-border-strong bg-panel px-3 py-2 font-mono text-sm leading-6 text-fg placeholder:text-fg-subtle focus:border-royal-500 focus:outline-none focus:ring-2 focus:ring-royal-500/25';

type Tool = {
  label: string;
  icon: typeof Bold;
  /** Wraps the selection, or prefixes each selected line. */
  apply: { wrap: [string, string, string] } | { prefix: string };
};

const TOOLS: Tool[] = [
  { label: 'Bold', icon: Bold, apply: { wrap: ['**', '**', 'bold text'] } },
  { label: 'Italic', icon: Italic, apply: { wrap: ['_', '_', 'italic text'] } },
  { label: 'Heading', icon: Heading2, apply: { prefix: '## ' } },
  { label: 'Bulleted list', icon: List, apply: { prefix: '- ' } },
  { label: 'Checklist', icon: ListChecks, apply: { prefix: '- [ ] ' } },
  {
    label: 'Link',
    icon: Link2,
    apply: { wrap: ['[', '](https://)', 'link text'] },
  },
  { label: 'Code', icon: Code, apply: { wrap: ['`', '`', 'code'] } },
];

function DocEditor({
  doc,
  onSaved,
  onCancel,
}: {
  doc: DocPageView;
  onSaved: (page: DocPageView) => void;
  /** With the newest version seen (it may have been reloaded). */
  onCancel: (latest: DocPageView) => void;
}) {
  const [base, setBase] = useState(doc);
  const [title, setTitle] = useState(doc.title);
  const [body, setBody] = useState(doc.body);
  const [preview, setPreview] = useState(false);
  const [people, setPeople] = useState<MentionCandidate[]>([]);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [copied, setCopied] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  const dirty = title !== base.title || body !== base.body;

  useEffect(() => {
    let active = true;
    docsApi
      .docPeople(doc.project.id)
      .then((list) => active && setPeople(list))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [doc.project.id]);

  // Warn before leaving the page with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const previewMentions = useMemo(() => {
    const ids = new Set(mentionIdsIn(body, people, picked));
    return people.filter((p) => ids.has(p.id));
  }, [body, people, picked]);

  function applyTool(tool: Tool) {
    const el = boxRef.current?.querySelector('textarea');
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    let next: string;
    let selStart: number;
    let selEnd: number;
    if ('wrap' in tool.apply) {
      const [before, after, placeholder] = tool.apply.wrap;
      const inner = body.slice(start, end) || placeholder;
      next = body.slice(0, start) + before + inner + after + body.slice(end);
      selStart = start + before.length;
      selEnd = selStart + inner.length;
    } else {
      const prefix = tool.apply.prefix;
      const lineStart = body.lastIndexOf('\n', start - 1) + 1;
      const block = body.slice(lineStart, end);
      const prefixed = block
        .split('\n')
        .map((line) => prefix + line)
        .join('\n');
      next = body.slice(0, lineStart) + prefixed + body.slice(end);
      selStart = lineStart + prefixed.length;
      selEnd = selStart;
    }
    if (next.length > DOC_BODY_MAX) return;
    setBody(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(selStart, selEnd);
    });
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const page = await docsApi.saveDoc(base.id, {
        version: base.version,
        title,
        body,
        mentionIds: mentionIdsIn(body, people, picked),
      });
      onSaved(page);
    } catch (err) {
      setConflict(err instanceof ApiRequestError && err.statusCode === 409);
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  /** After a conflict: take the latest version (the draft is replaced). */
  async function reload() {
    setBusy(true);
    try {
      const latest = await docsApi.getDoc(base.id);
      setBase(latest);
      setTitle(latest.title);
      setBody(latest.body);
      setConflict(false);
      setError(null);
      setCopied(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {error && (
        <Alert tone="error">
          <div className="space-y-2">
            <p>{error}</p>
            {conflict && (
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    await navigator.clipboard.writeText(body);
                    setCopied(true);
                  }}
                >
                  {copied ? 'Copied' : 'Copy my text'}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  loading={busy}
                  onClick={() => void reload()}
                >
                  Load the latest version
                </Button>
              </div>
            )}
          </div>
        </Alert>
      )}
      <Input
        aria-label="Title"
        required
        maxLength={DOC_TITLE_MAX}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className="h-10 text-lg font-semibold"
      />
      <div>
        <div className="flex flex-wrap items-center gap-1 rounded-t-md border border-border-strong bg-surface px-1.5 py-1">
          {TOOLS.map((tool) => (
            <button
              key={tool.label}
              type="button"
              title={tool.label}
              aria-label={tool.label}
              disabled={preview}
              onClick={() => applyTool(tool)}
              className="flex size-7 items-center justify-center rounded text-fg-muted hover:bg-hover hover:text-fg disabled:opacity-40"
            >
              <tool.icon className="size-4" aria-hidden="true" />
            </button>
          ))}
          <div
            role="tablist"
            aria-label="Editor mode"
            className="ml-auto flex rounded-md bg-hover p-0.5 text-xs"
          >
            {(['Write', 'Preview'] as const).map((label) => {
              const on = (label === 'Preview') === preview;
              return (
                <button
                  key={label}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setPreview(label === 'Preview')}
                  className={cn(
                    'rounded px-2.5 py-1 font-medium',
                    on ? 'bg-panel text-fg shadow-sm' : 'text-fg-muted',
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
        {preview ? (
          <div className="min-h-[420px] rounded-b-md border border-t-0 border-border-strong bg-panel px-6 py-5">
            {body.trim() ? (
              <Markdown body={body} mentions={previewMentions} />
            ) : (
              <p className="text-sm text-fg-subtle">Nothing to preview yet.</p>
            )}
          </div>
        ) : (
          <div ref={boxRef}>
            <MentionTextarea
              aria-label="Page text"
              value={body}
              onValueChange={setBody}
              candidates={people}
              onPick={(p) => setPicked((s) => new Set(s).add(p.id))}
              maxLength={DOC_BODY_MAX}
              placeholder={
                'Write in Markdown: # Heading, **bold**, - list, - [ ] checklist, | tables |.\nType @ to mention someone in the project.'
              }
              className={editorClass}
            />
          </div>
        )}
        <p className="mt-1 text-xs text-fg-subtle">
          Markdown is supported. People you @mention are notified when you save.
        </p>
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={() => onCancel(base)}>
          {dirty ? 'Discard changes' : 'Cancel'}
        </Button>
        <Button
          type="submit"
          loading={busy && !conflict}
          disabled={!dirty || !title.trim() || conflict}
        >
          Save
        </Button>
      </div>
    </form>
  );
}

function HistoryDialog({
  doc,
  onClose,
  onRestored,
}: {
  doc: DocPageView;
  onClose: () => void;
  onRestored: (page: DocPageView) => void;
}) {
  const { user } = useAuth();
  const [list, setList] = useState<DocRevisionSummary[] | null>(null);
  const [selected, setSelected] = useState<DocRevisionView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    docsApi
      .docRevisions(doc.id)
      .then((items) => active && setList(items))
      .catch((err) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, [doc.id]);

  async function open(version: number) {
    setError(null);
    try {
      setSelected(await docsApi.docRevision(doc.id, version));
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <Dialog
      open
      title="Page history"
      description="Every saved version. Restoring one saves it again as the newest version."
      onClose={onClose}
    >
      {error && <Alert tone="error">{error}</Alert>}
      {!selected ? (
        <ul className="max-h-[60vh] divide-y divide-border overflow-y-auto">
          {list === null && !error && (
            <li className="py-6 text-center text-sm text-fg-subtle">
              Loading…
            </li>
          )}
          {list?.map((rev) => (
            <li key={rev.version}>
              <button
                type="button"
                onClick={() => void open(rev.version)}
                className="flex w-full items-center gap-3 px-1 py-2 text-left hover:bg-hover"
              >
                <span className="w-10 shrink-0 text-xs font-medium text-fg-subtle">
                  v{rev.version}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-fg">
                    {rev.title}
                  </span>
                  <span className="block text-xs text-fg-subtle">
                    {rev.editedBy.name} ·{' '}
                    {formatDateTime(rev.createdAt, user?.timezone)}
                  </span>
                </span>
                {rev.version === doc.version && (
                  <span className="shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-xs font-medium text-emerald-700">
                    Current
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setSelected(null)}
            className="inline-flex items-center gap-1 text-sm text-fg-muted hover:text-fg"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            All versions
          </button>
          <div>
            <p className="text-sm font-semibold text-fg">
              v{selected.version}: {selected.title}
            </p>
            <p className="text-xs text-fg-subtle">
              {selected.editedBy.name} ·{' '}
              {formatDateTime(selected.createdAt, user?.timezone)}
            </p>
          </div>
          <div className="max-h-[50vh] overflow-y-auto rounded-md border border-border px-4 py-3">
            {selected.body.trim() ? (
              <Markdown body={selected.body} mentions={[]} />
            ) : (
              <p className="text-sm text-fg-subtle">Empty in this version.</p>
            )}
          </div>
          {doc.canEdit && selected.version !== doc.version && (
            <div className="flex justify-end">
              <Button
                loading={busy}
                onClick={async () => {
                  setBusy(true);
                  setError(null);
                  try {
                    onRestored(
                      await docsApi.restoreDoc(doc.id, selected.version),
                    );
                  } catch (err) {
                    setError(errorMessage(err));
                    setBusy(false);
                  }
                }}
              >
                Restore this version
              </Button>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}
