'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  FolderKanban,
  Paperclip,
  PenSquare,
  Send,
  Trash2,
} from 'lucide-react';
import {
  ALLOWED_FILE_ACCEPT,
  MESSAGE_MAX_LENGTH,
  ROLE_LABELS,
  type ConversationView,
  type DirectoryUser,
  type MessageView,
} from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { useAuth } from '@/contexts/auth-context';
import { useRealtimeEvent, useUnreadCounts } from '@/contexts/realtime-context';
import { cn } from '@/lib/cn';
import { formatDateTime, avatarTone, initials } from '@/lib/format';
import { errorMessage } from '@/services/api-client';
import * as api from '@/services/collaboration.api';
import { AttachmentChip, DraftFileList, useDraftUploads } from './attachments';

const PAGE = 50;

/** Direct messages and project conversations, side by side. */
export function Messages() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const selectedId = params.get('c');
  const { refreshCounts } = useUnreadCounts();
  const [conversations, setConversations] = useState<ConversationView[] | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  const loadList = useCallback(async () => {
    try {
      setConversations(await api.listConversations());
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void loadList(), 0);
    return () => clearTimeout(timer);
  }, [loadList]);

  useRealtimeEvent('message:new', () => void loadList());
  useRealtimeEvent('message:deleted', () => void loadList());
  useRealtimeEvent('conversation:read', () => void loadList());
  useRealtimeEvent('resync', () => void loadList());

  const select = useCallback(
    (id: string | null) => {
      const next = new URLSearchParams(params.toString());
      if (id) next.set('c', id);
      else next.delete('c');
      router.replace(`${pathname}?${next}`, { scroll: false });
    },
    [params, pathname, router],
  );

  // Stable, so opening a conversation does not re-run its loading effect
  // on every list refresh (that loop caused "too many requests").
  const onActivity = useCallback(() => {
    void loadList();
    refreshCounts();
  }, [loadList, refreshCounts]);

  const selected = conversations?.find((c) => c.id === selectedId) ?? null;

  return (
    <Card className="flex h-[calc(100dvh-14rem)] lg:h-[calc(100dvh-15.5rem)] min-h-[28rem] overflow-hidden">
      {/* List */}
      <div
        className={cn(
          'flex w-full flex-col border-r border-border md:w-80 md:shrink-0',
          selectedId && 'hidden md:flex',
        )}
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold text-fg">Conversations</h2>
          <Button size="sm" onClick={() => setPicking(true)}>
            <PenSquare className="size-4" aria-hidden="true" />
            New message
          </Button>
        </div>
        {error && (
          <div className="p-3">
            <Alert tone="error">{error}</Alert>
          </div>
        )}
        <ul className="flex-1 divide-y divide-border overflow-y-auto">
          {conversations === null && !error && (
            <li className="px-4 py-8 text-center text-sm text-fg-subtle">
              Loading…
            </li>
          )}
          {conversations?.length === 0 && (
            <li className="px-4 py-8 text-center text-sm text-fg-subtle">
              No conversations yet. Start one with “New message”.
            </li>
          )}
          {conversations?.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => select(c.id)}
                aria-current={c.id === selectedId ? 'true' : undefined}
                className={cn(
                  'flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-hover',
                  c.id === selectedId && 'bg-royal-50',
                )}
              >
                <ConversationAvatar conversation={c} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span
                      className={cn(
                        'truncate text-sm',
                        c.unreadCount
                          ? 'font-semibold text-fg'
                          : 'font-medium text-fg',
                      )}
                    >
                      {c.title}
                    </span>
                    {c.unreadCount > 0 && (
                      <span className="shrink-0 rounded-full bg-primary px-1.5 text-[11px] font-semibold leading-5 text-white">
                        {c.unreadCount}
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-fg-subtle">
                    {c.lastMessage
                      ? `${c.lastMessage.senderName}: ${c.lastMessage.preview}`
                      : c.type === 'PROJECT'
                        ? 'Project conversation'
                        : 'No messages yet'}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      {/* Thread */}
      <div
        className={cn(
          'min-w-0 flex-1 flex-col',
          selectedId ? 'flex' : 'hidden md:flex',
        )}
      >
        {selectedId ? (
          <Thread
            key={selectedId}
            conversationId={selectedId}
            summary={selected}
            onBack={() => select(null)}
            onActivity={onActivity}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-fg-subtle">
            Choose a conversation, or start a new one.
          </div>
        )}
      </div>

      <PeoplePicker
        open={picking}
        onClose={() => setPicking(false)}
        onPicked={async (userId) => {
          const conversation = await api.openDirect(userId);
          setPicking(false);
          await loadList();
          select(conversation.id);
        }}
      />
    </Card>
  );
}

function ConversationAvatar({
  conversation,
}: {
  conversation: ConversationView;
}) {
  if (conversation.type === 'PROJECT') {
    return (
      <span
        aria-hidden="true"
        className="flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-fg-subtle"
      >
        <FolderKanban className="size-4" />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
        avatarTone(conversation.title),
      )}
    >
      {initials(conversation.title)}
    </span>
  );
}

function Thread({
  conversationId,
  summary,
  onBack,
  onActivity,
}: {
  conversationId: string;
  summary: ConversationView | null;
  onBack: () => void;
  onActivity: () => void;
}) {
  const { user } = useAuth();
  const [conversation, setConversation] = useState<ConversationView | null>(
    summary,
  );
  const [messages, setMessages] = useState<MessageView[] | null>(null);
  const [hasOlder, setHasOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const drafts = useDraftUploads('MESSAGE');
  const fileInput = useRef<HTMLInputElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  // The latest callback, read when needed: the loading effect below must
  // depend only on the conversation id.
  const onActivityRef = useRef(onActivity);
  useEffect(() => {
    onActivityRef.current = onActivity;
  }, [onActivity]);

  const markRead = useCallback(() => {
    if (document.visibilityState !== 'visible') return;
    api
      .markConversationRead(conversationId)
      .then(() => onActivityRef.current())
      .catch(() => undefined);
  }, [conversationId]);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.getConversation(conversationId),
      api.listMessages(conversationId, { limit: PAGE }),
    ])
      .then(([c, list]) => {
        if (!active) return;
        setConversation(c);
        setMessages(list);
        setHasOlder(list.length === PAGE);
        stickToBottom.current = true;
        markRead();
      })
      .catch((err) => {
        if (!active) return;
        if ((err as { statusCode?: number }).statusCode === 404)
          setNotFound(true);
        else setError(errorMessage(err));
      });
    return () => {
      active = false;
    };
  }, [conversationId, markRead]);

  useEffect(() => {
    if (stickToBottom.current) bottom.current?.scrollIntoView({ block: 'end' });
  }, [messages]);

  const merge = useCallback((incoming: MessageView[]) => {
    setMessages((list) => {
      const byId = new Map((list ?? []).map((m) => [m.id, m]));
      for (const m of incoming) byId.set(m.id, m);
      return [...byId.values()].sort((a, b) =>
        a.createdAt === b.createdAt
          ? a.id.localeCompare(b.id)
          : a.createdAt.localeCompare(b.createdAt),
      );
    });
  }, []);

  useRealtimeEvent('message:new', (m) => {
    if (m.conversationId !== conversationId) return;
    stickToBottom.current = true;
    merge([m]);
    markRead();
  });
  useRealtimeEvent('message:deleted', ({ conversationId: cid, messageId }) => {
    if (cid !== conversationId) return;
    setMessages(
      (list) =>
        list?.map((m) =>
          m.id === messageId
            ? {
                ...m,
                deleted: true,
                body: '',
                attachments: [],
                canDelete: false,
              }
            : m,
        ) ?? null,
    );
  });
  useRealtimeEvent('resync', () => {
    const last = messages?.at(-1);
    if (!last) return;
    api
      .listMessages(conversationId, { after: last.createdAt })
      .then((list) => {
        if (list.length) {
          merge(list);
          markRead();
        }
      })
      .catch(() => undefined);
  });

  async function loadOlder() {
    const first = messages?.[0];
    if (!first) return;
    stickToBottom.current = false;
    try {
      const older = await api.listMessages(conversationId, {
        before: first.id,
        limit: PAGE,
      });
      setHasOlder(older.length === PAGE);
      merge(older);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function send(event?: React.FormEvent) {
    event?.preventDefault();
    const text = body.trim();
    if ((!text && drafts.ready.length === 0) || sending || drafts.busy) return;
    setSending(true);
    setError(null);
    try {
      const message = await api.sendMessage(conversationId, {
        body: text,
        attachmentIds: drafts.ready,
      });
      stickToBottom.current = true;
      merge([message]);
      setBody('');
      drafts.clear();
      onActivity();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSending(false);
    }
  }

  async function remove(id: string) {
    try {
      await api.deleteMessage(id);
      setMessages(
        (list) =>
          list?.map((m) =>
            m.id === id
              ? {
                  ...m,
                  deleted: true,
                  body: '',
                  attachments: [],
                  canDelete: false,
                }
              : m,
          ) ?? null,
      );
      onActivity();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const subtitle = useMemo(() => {
    if (!conversation) return '';
    if (conversation.type === 'PROJECT') {
      return `Project conversation · ${conversation.project?.key ?? ''}`;
    }
    const other = conversation.otherUser;
    if (!other) return '';
    return other.isActive
      ? ROLE_LABELS[other.role]
      : `${ROLE_LABELS[other.role]} · deactivated`;
  }, [conversation]);

  if (notFound) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-sm text-fg-subtle">
        This conversation does not exist or you no longer have access.
        <Button variant="secondary" size="sm" onClick={onBack}>
          Back to conversations
        </Button>
      </div>
    );
  }

  return (
    <>
      <div className="flex items-center gap-3 border-b border-border px-4 py-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to conversations"
          className="-ml-1 rounded-md p-1 text-fg hover:bg-hover md:hidden"
        >
          <ArrowLeft className="size-5" aria-hidden="true" />
        </button>
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-fg">
            {conversation?.title ?? 'Conversation'}
          </h2>
          <p className="truncate text-xs text-fg-subtle">{subtitle}</p>
        </div>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {hasOlder && (
          <div className="text-center">
            <Button variant="ghost" size="sm" onClick={loadOlder}>
              Load earlier messages
            </Button>
          </div>
        )}
        {messages === null && !error && (
          <p className="py-8 text-center text-sm text-fg-subtle">Loading…</p>
        )}
        {messages?.length === 0 && (
          <p className="py-8 text-center text-sm text-fg-subtle">
            No messages yet. Say hello!
          </p>
        )}
        {messages?.map((m) => {
          const mine = m.sender.id === user?.id;
          return (
            <div
              key={m.id}
              className={cn('group flex gap-2', mine && 'flex-row-reverse')}
            >
              {!mine && (
                <span
                  aria-hidden="true"
                  className={cn(
                    'mt-5 flex size-7 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold',
                    avatarTone(m.sender.name),
                  )}
                >
                  {initials(m.sender.name)}
                </span>
              )}
              <div
                className={cn(
                  'max-w-[85%] sm:max-w-[70%]',
                  mine && 'items-end text-right',
                )}
              >
                <p className="mb-1 text-[11px] text-fg-subtle">
                  {mine ? 'You' : m.sender.name} ·{' '}
                  {formatDateTime(m.createdAt, user?.timezone)}
                </p>
                <div
                  className={cn(
                    'inline-block rounded-2xl px-3.5 py-2 text-left text-sm',
                    m.deleted
                      ? 'bg-muted italic text-fg-subtle ring-1 ring-inset ring-border'
                      : mine
                        ? 'bg-primary text-white'
                        : 'bg-surface text-fg',
                  )}
                >
                  {m.deleted ? (
                    'Message deleted'
                  ) : (
                    <>
                      {m.body && (
                        <p className="whitespace-pre-wrap break-words">
                          {m.body}
                        </p>
                      )}
                      {m.attachments.length > 0 && (
                        <div className={cn('space-y-1.5', m.body && 'mt-2')}>
                          {m.attachments.map((a) => (
                            <AttachmentChip key={a.id} file={a} compact />
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
                {m.canDelete && (
                  <div>
                    <button
                      type="button"
                      onClick={() => void remove(m.id)}
                      className="mt-1 inline-flex items-center gap-1 text-[11px] text-fg-subtle opacity-100 hover:text-red-700 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
                    >
                      <Trash2 className="size-3" aria-hidden="true" />
                      Delete
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
        <div ref={bottom} />
      </div>

      <div className="border-t border-border p-3">
        {error && (
          <Alert tone="error" className="mb-2">
            {error}
          </Alert>
        )}
        {conversation && !conversation.canSend ? (
          <p className="py-2 text-center text-sm text-fg-subtle">
            {conversation.type === 'PROJECT'
              ? 'This project is archived, so its conversation is read-only.'
              : 'This person’s account is deactivated, so the conversation is read-only.'}
          </p>
        ) : (
          <form onSubmit={send} className="space-y-2">
            <DraftFileList files={drafts.files} onRemove={drafts.remove} />
            <div className="flex items-end gap-2">
              <input
                ref={fileInput}
                type="file"
                multiple
                accept={ALLOWED_FILE_ACCEPT}
                className="sr-only"
                aria-label="Attach files"
                onChange={(e) => {
                  void drafts.add(e.target.files);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                aria-label="Attach files"
                className="rounded-lg p-2 text-fg-subtle hover:bg-hover hover:text-fg"
              >
                <Paperclip className="size-5" aria-hidden="true" />
              </button>
              <label className="sr-only" htmlFor={`composer-${conversationId}`}>
                Message
              </label>
              <textarea
                id={`composer-${conversationId}`}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void send();
                  }
                }}
                rows={1}
                maxLength={MESSAGE_MAX_LENGTH}
                placeholder="Write a message…"
                title="Enter to send, Shift+Enter for a new line"
                className="block max-h-40 min-h-10 flex-1 resize-y rounded-lg border border-border bg-panel px-3 py-2 text-sm focus:border-royal-500 focus:outline-none focus:ring-2 focus:ring-royal-500/20"
              />
              <Button
                type="submit"
                loading={sending}
                disabled={
                  drafts.busy || (!body.trim() && drafts.ready.length === 0)
                }
                aria-label="Send"
              >
                <Send className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">Send</span>
              </Button>
            </div>
          </form>
        )}
      </div>
    </>
  );
}

function PeoplePicker({
  open,
  onClose,
  onPicked,
}: {
  open: boolean;
  onClose: () => void;
  onPicked: (userId: string) => Promise<void>;
}) {
  const { user } = useAuth();
  const [people, setPeople] = useState<DirectoryUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    api
      .directory()
      .then(
        (list) => active && setPeople(list.filter((p) => p.id !== user?.id)),
      )
      .catch((err) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, [open, user?.id]);

  return (
    <Dialog
      open={open}
      title="New message"
      description="Choose who you want to write to."
      onClose={onClose}
    >
      {error && <Alert tone="error">{error}</Alert>}
      {people === null && !error && (
        <p className="py-4 text-center text-sm text-fg-subtle">Loading…</p>
      )}
      {people?.length === 0 && (
        <p className="py-4 text-center text-sm text-fg-subtle">
          There is nobody else to message yet.
        </p>
      )}
      <ul className="max-h-80 divide-y divide-border overflow-y-auto">
        {people?.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              disabled={busy !== null}
              onClick={async () => {
                setBusy(p.id);
                setError(null);
                try {
                  await onPicked(p.id);
                } catch (err) {
                  setError(errorMessage(err));
                } finally {
                  setBusy(null);
                }
              }}
              className="flex w-full items-center gap-3 px-1 py-2.5 text-left hover:bg-hover disabled:opacity-60"
            >
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-8 items-center justify-center rounded-full text-xs font-semibold',
                  avatarTone(p.name),
                )}
              >
                {initials(p.name)}
              </span>
              <span className="flex-1">
                <span className="block text-sm font-medium text-fg">
                  {p.name}
                </span>
                <span className="block text-xs text-fg-subtle">
                  {ROLE_LABELS[p.role]}
                </span>
              </span>
              {busy === p.id && (
                <span className="text-xs text-fg-subtle">Opening…</span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
