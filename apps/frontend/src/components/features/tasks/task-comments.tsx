'use client';

import { useEffect, useRef, useState } from 'react';
import type {
  MentionCandidate,
  TaskCommentView,
  TaskDetail,
} from '@inteflow/shared';
import {
  MentionText,
  MentionTextarea,
  mentionIdsIn,
} from '@/components/features/collaboration/mentions';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/auth-context';
import { cn } from '@/lib/cn';
import { formatDateTime, avatarTone, initials } from '@/lib/format';
import { errorMessage } from '@/services/api-client';
import * as tasksApi from '@/services/tasks.api';

const textareaClass =
  'block w-full rounded-md border border-border-strong bg-panel shadow-sm px-3 py-1.5 text-sm text-fg focus:border-royal-500 focus:outline-none focus:ring-2 focus:ring-royal-500/20';

export function TaskComments({ task }: { task: TaskDetail }) {
  const { user } = useAuth();
  const [comments, setComments] = useState<TaskCommentView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [people, setPeople] = useState<MentionCandidate[]>([]);
  // People picked from the @ list (tells apart two people with one name).
  const picked = useRef(new Set<string>());
  const pick = (person: MentionCandidate) => picked.current.add(person.id);
  const canComment = task.allowedActions.includes('comment');

  useEffect(() => {
    let active = true;
    tasksApi
      .listComments(task.id)
      .then((list) => active && setComments(list))
      .catch((err) => active && setError(errorMessage(err)));
    // Who can be @mentioned (a missing list only turns suggestions off).
    tasksApi
      .taskPeople(task.id)
      .then((list) => active && setPeople(list))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [task.id]);

  async function run(
    call: () => Promise<TaskCommentView[]>,
    after?: () => void,
  ) {
    setBusy(true);
    setError(null);
    try {
      setComments(await call());
      after?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      {comments === null && !error && (
        <p className="py-6 text-center text-sm text-fg-subtle">Loading…</p>
      )}
      {comments?.length === 0 && (
        <p className="py-6 text-center text-sm text-fg-subtle">
          No comments yet.
        </p>
      )}
      <ol className="space-y-4">
        {comments?.map((c) => (
          <li key={c.id} className="flex gap-3">
            <span
              aria-hidden="true"
              className={cn(
                'flex size-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold',
                avatarTone(c.author.name),
              )}
            >
              {initials(c.author.name)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm">
                <span className="font-medium text-fg">{c.author.name}</span>{' '}
                <span className="text-xs text-fg-subtle">
                  {formatDateTime(c.createdAt, user?.timezone)}
                  {c.editedAt && !c.deletedAt && ' · edited'}
                </span>
              </p>
              {editing?.id === c.id ? (
                <form
                  className="mt-1 space-y-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run(
                      () =>
                        tasksApi.editComment(
                          task.id,
                          c.id,
                          editing.body,
                          mentionIdsIn(editing.body, people, picked.current),
                        ),
                      () => setEditing(null),
                    );
                  }}
                >
                  <MentionTextarea
                    aria-label="Edit comment"
                    rows={3}
                    required
                    maxLength={5000}
                    value={editing.body}
                    onValueChange={(value) =>
                      setEditing({ id: c.id, body: value })
                    }
                    candidates={people}
                    onPick={pick}
                    className={textareaClass}
                  />
                  <div className="flex gap-2">
                    <Button type="submit" size="sm" loading={busy}>
                      Save
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setEditing(null)}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              ) : c.deletedAt ? (
                <p className="mt-0.5 text-sm italic text-fg-subtle">
                  This comment was deleted.
                </p>
              ) : (
                <p className="mt-0.5 whitespace-pre-line text-sm text-fg-muted">
                  <MentionText body={c.body ?? ''} mentions={c.mentions} />
                </p>
              )}
              {editing?.id !== c.id && (c.canEdit || c.canDelete) && (
                <div className="mt-1 flex gap-3 text-xs">
                  {c.canEdit && (
                    <button
                      type="button"
                      className="font-medium text-royal-700 hover:underline"
                      onClick={() =>
                        setEditing({ id: c.id, body: c.body ?? '' })
                      }
                    >
                      Edit
                    </button>
                  )}
                  {c.canDelete && (
                    <button
                      type="button"
                      className="font-medium text-red-700 hover:underline"
                      disabled={busy}
                      onClick={() =>
                        run(() => tasksApi.deleteComment(task.id, c.id))
                      }
                    >
                      Delete
                    </button>
                  )}
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
      {canComment && (
        <form
          className="space-y-2 border-t border-border pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            void run(
              () =>
                tasksApi.addComment(
                  task.id,
                  body,
                  mentionIdsIn(body, people, picked.current),
                ),
              () => setBody(''),
            );
          }}
        >
          <MentionTextarea
            aria-label="Write a comment"
            rows={3}
            required
            maxLength={5000}
            placeholder="Write a comment. Type @ to mention someone"
            value={body}
            onValueChange={setBody}
            candidates={people}
            onPick={pick}
            className={textareaClass}
          />
          <div className="flex justify-end">
            <Button
              type="submit"
              size="sm"
              loading={busy}
              disabled={!body.trim()}
            >
              Comment
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
