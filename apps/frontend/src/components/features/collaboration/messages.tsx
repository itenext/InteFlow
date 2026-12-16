'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  FolderKanban,
  MessageSquareText,
  Paperclip,
  PenSquare,
  Send,
  SmilePlus,
  Trash2,
  X,
} from 'lucide-react';
import {
  ALLOWED_FILE_ACCEPT,
  MESSAGE_MAX_LENGTH,
  REACTION_EMOJIS,
  ROLE_LABELS,
  type ConversationView,
  type DirectoryUser,
  type MentionCandidate,
  type MessageView,
  type ReactionView,
} from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { useAuth } from '@/contexts/auth-context';
import {
  useIsOnline,
  useRealtimeEvent,
  useUnreadCounts,
} from '@/contexts/realtime-context';
import { cn } from '@/lib/cn';
import { formatDateTime, avatarTone, initials } from '@/lib/format';
import { errorMessage } from '@/services/api-client';
import * as api from '@/services/collaboration.api';
import { AttachmentChip, DraftFileList, useDraftUploads } from './attachments';
import { MentionText, MentionTextarea, mentionIdsIn } from './mentions';
import { PresenceDot } from './presence';

const PAGE = 50;
/** How often "is typing" is sent while writing, and how long it shows. */
const TYPING_EVERY_MS = 3000;
const TYPING_SHOWS_MS = 5000;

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
    <span className="relative block size-9 shrink-0">
      <span
        aria-hidden="true"
        className={cn(
          'flex size-9 items-center justify-center rounded-full text-xs font-semibold',
          avatarTone(conversation.title),
        )}
      >
        {initials(conversation.title)}
      </span>
      <PresenceDot userId={conversation.otherUser?.id} />
    </span>
  );
}

/** Replaces a message in a list (or leaves the list as it is). */
function patch(
  list: MessageView[] | null,
  id: string,
  change: (m: MessageView) => MessageView,
): MessageView[] | null {
  return list?.map((m) => (m.id === id ? change(m) : m)) ?? null;
}

const asDeleted = (m: MessageView): MessageView => ({
  ...m,
  deleted: true,
  body: '',
  attachments: [],
  mentions: [],
  reactions: [],
  canDelete: false,
});

/** Adds messages to a list by id, oldest first. */
function mergeInto(list: MessageView[] | null, incoming: MessageView[]) {
  const byId = new Map((list ?? []).map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) =>
    a.createdAt === b.createdAt
      ? a.id.localeCompare(b.id)
      : a.createdAt.localeCompare(b.createdAt),
  );
}

/** Who is writing in this conversation (or one of its threads) right now. */
function useTyping(conversationId: string, parentId: string | null) {
  const { user } = useAuth();
  const [typing, setTyping] = useState<Map<string, string>>(new Map());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const drop = useCallback((userId: string) => {
    clearTimeout(timers.current.get(userId));
    timers.current.delete(userId);
    setTyping((current) => {
      if (!current.has(userId)) return current;
      const next = new Map(current);
      next.delete(userId);
      return next;
    });
  }, []);

  useRealtimeEvent('typing', (event) => {
    if (
      event.conversationId !== conversationId ||
      event.parentId !== parentId ||
      event.user.id === user?.id
    ) {
      return;
    }
    clearTimeout(timers.current.get(event.user.id));
    timers.current.set(
      event.user.id,
      setTimeout(() => drop(event.user.id), TYPING_SHOWS_MS),
    );
    setTyping((current) =>
      current.get(event.user.id) === event.user.name
        ? current
        : new Map(current).set(event.user.id, event.user.name),
    );
  });
  // Their message arrived: they have stopped writing.
  useRealtimeEvent('message:new', (m) => {
    if (m.conversationId === conversationId) drop(m.sender.id);
  });

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((t) => clearTimeout(t));
  }, []);

  return [...typing.values()];
}

function TypingLine({ names }: { names: string[] }) {
  const text =
    names.length === 0
      ? ''
      : names.length === 1
        ? `${names[0]} is typing…`
        : names.length === 2
          ? `${names[0]} and ${names[1]} are typing…`
          : 'Several people are typing…';
  return (
    <p aria-live="polite" className="h-5 truncate px-4 text-xs text-fg-subtle">
      {text}
    </p>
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
  const [conversation, setConversation] = useState<ConversationView | null>(
    summary,
  );
  const [messages, setMessages] = useState<MessageView[] | null>(null);
  const [candidates, setCandidates] = useState<MentionCandidate[]>([]);
  const [hasOlder, setHasOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [threadId, setThreadId] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const typing = useTyping(conversationId, null);
  const otherOnline = useIsOnline(conversation?.otherUser?.id);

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
      api.conversationMembers(conversationId),
    ])
      .then(([c, list, people]) => {
        if (!active) return;
        setConversation(c);
        setMessages(list);
        setCandidates(people);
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
    setMessages((list) => mergeInto(list, incoming));
  }, []);

  useRealtimeEvent('message:new', (m) => {
    if (m.conversationId !== conversationId) return;
    if (m.parentId) {
      // A thread reply: only the count and time on its first message change.
      setMessages((list) =>
        patch(list, m.parentId!, (p) => ({
          ...p,
          replyCount: p.replyCount + 1,
          lastReplyAt: m.createdAt,
        })),
      );
    } else {
      stickToBottom.current = true;
      merge([m]);
    }
    markRead();
  });
  useRealtimeEvent('message:deleted', (event) => {
    if (event.conversationId !== conversationId) return;
    setMessages((list) =>
      event.parentId
        ? patch(list, event.parentId, (p) => ({
            ...p,
            replyCount: Math.max(0, p.replyCount - 1),
          }))
        : patch(list, event.messageId, asDeleted),
    );
  });
  useRealtimeEvent('message:reactions', (event) => {
    if (event.conversationId !== conversationId) return;
    setMessages((list) =>
      patch(list, event.messageId, (m) => ({
        ...m,
        reactions: event.reactions,
      })),
    );
  });
  useRealtimeEvent('resync', () => {
    // Reload the latest page: new messages, reply counts and reactions.
    api
      .listMessages(conversationId, { limit: PAGE })
      .then((list) => {
        merge(list);
        markRead();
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

  async function remove(id: string) {
    try {
      await api.deleteMessage(id);
      setMessages((list) => patch(list, id, asDeleted));
      if (threadId === id) setThreadId(null);
      onActivity();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function react(id: string, emoji: string) {
    try {
      const reactions = await api.toggleReaction(id, emoji);
      setMessages((list) => patch(list, id, (m) => ({ ...m, reactions })));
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
    if (!other.isActive) return `${ROLE_LABELS[other.role]} · deactivated`;
    return `${ROLE_LABELS[other.role]}${otherOnline ? ' · online' : ''}`;
  }, [conversation, otherOnline]);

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

  const canSend = conversation?.canSend ?? false;
  const threadParent = threadId
    ? (messages?.find((m) => m.id === threadId) ?? null)
    : null;

  return (
    <div className="flex min-h-0 flex-1">
      <div
        className={cn(
          'min-w-0 flex-1 flex-col',
          threadParent ? 'hidden xl:flex' : 'flex',
        )}
      >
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
          {messages?.map((m) => (
            <MessageItem
              key={m.id}
              message={m}
              canSend={canSend}
              active={m.id === threadId}
              onDelete={() => void remove(m.id)}
              onReact={(emoji) => void react(m.id, emoji)}
              onOpenThread={() => setThreadId(m.id)}
            />
          ))}
          <div ref={bottom} />
        </div>

        <TypingLine names={typing} />
        <div className="border-t border-border p-3">
          {error && (
            <Alert tone="error" className="mb-2">
              {error}
            </Alert>
          )}
          {conversation && !conversation.canSend ? (
            <ReadOnlyNote conversation={conversation} />
          ) : (
            <Composer
              conversationId={conversationId}
              parentId={null}
              candidates={candidates}
              placeholder="Write a message…"
              onSent={(message) => {
                stickToBottom.current = true;
                merge([message]);
                onActivity();
              }}
            />
          )}
        </div>
      </div>

      {threadParent && (
        <ThreadPanel
          key={threadParent.id}
          parent={threadParent}
          conversation={conversation}
          candidates={candidates}
          onClose={() => setThreadId(null)}
          onReactParent={(emoji) => void react(threadParent.id, emoji)}
          onActivity={onActivity}
        />
      )}
    </div>
  );
}

function ReadOnlyNote({ conversation }: { conversation: ConversationView }) {
  return (
    <p className="py-2 text-center text-sm text-fg-subtle">
      {conversation.type === 'PROJECT'
        ? 'This project is archived, so its conversation is read-only.'
        : 'This person’s account is deactivated, so the conversation is read-only.'}
    </p>
  );
}

/** The replies to one message, beside the conversation (or over it). */
function ThreadPanel({
  parent,
  conversation,
  candidates,
  onClose,
  onReactParent,
  onActivity,
}: {
  parent: MessageView;
  conversation: ConversationView | null;
  candidates: MentionCandidate[];
  onClose: () => void;
  onReactParent: (emoji: string) => void;
  onActivity: () => void;
}) {
  const conversationId = parent.conversationId;
  const [replies, setReplies] = useState<MessageView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const typing = useTyping(conversationId, parent.id);
  const canSend = (conversation?.canSend ?? false) && !parent.deleted;

  useEffect(() => {
    let active = true;
    api
      .listMessages(conversationId, { thread: parent.id })
      .then((list) => active && setReplies(list))
      .catch((err) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, [conversationId, parent.id]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [replies]);

  useRealtimeEvent('message:new', (m) => {
    if (m.parentId === parent.id) setReplies((list) => mergeInto(list, [m]));
  });
  useRealtimeEvent('message:deleted', (event) => {
    if (event.parentId === parent.id) {
      setReplies((list) => patch(list, event.messageId, asDeleted));
    }
  });
  useRealtimeEvent('message:reactions', (event) => {
    setReplies((list) =>
      patch(list, event.messageId, (m) => ({
        ...m,
        reactions: event.reactions,
      })),
    );
  });
  useRealtimeEvent('resync', () => {
    api
      .listMessages(conversationId, { thread: parent.id })
      .then(setReplies)
      .catch(() => undefined);
  });

  async function remove(id: string) {
    try {
      await api.deleteMessage(id);
      setReplies((list) => patch(list, id, asDeleted));
      onActivity();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function react(id: string, emoji: string) {
    try {
      const reactions = await api.toggleReaction(id, emoji);
      setReplies((list) => patch(list, id, (m) => ({ ...m, reactions })));
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <aside
      aria-label="Thread"
      className="flex min-w-0 flex-1 flex-col xl:w-96 xl:flex-none xl:border-l xl:border-border"
    >
      <div className="flex items-center gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-fg">Thread</h2>
          <p className="truncate text-xs text-fg-subtle">
            {conversation?.title ?? ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close thread"
          className="rounded-md p-1 text-fg-subtle hover:bg-hover hover:text-fg"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        <MessageItem
          message={parent}
          canSend={conversation?.canSend ?? false}
          onReact={onReactParent}
        />
        <div className="flex items-center gap-3 text-xs text-fg-subtle">
          <span>
            {parent.replyCount === 1
              ? '1 reply'
              : `${parent.replyCount} replies`}
          </span>
          <span className="h-px flex-1 bg-border" />
        </div>
        {replies === null && !error && (
          <p className="py-4 text-center text-sm text-fg-subtle">Loading…</p>
        )}
        {replies?.map((m) => (
          <MessageItem
            key={m.id}
            message={m}
            canSend={conversation?.canSend ?? false}
            onDelete={() => void remove(m.id)}
            onReact={(emoji) => void react(m.id, emoji)}
          />
        ))}
        <div ref={bottom} />
      </div>
      <TypingLine names={typing} />
      <div className="border-t border-border p-3">
        {error && (
          <Alert tone="error" className="mb-2">
            {error}
          </Alert>
        )}
        {canSend ? (
          <Composer
            conversationId={conversationId}
            parentId={parent.id}
            candidates={candidates}
            placeholder="Reply in thread…"
            onSent={(message) => {
              setReplies((list) => mergeInto(list, [message]));
              onActivity();
            }}
          />
        ) : parent.deleted ? (
          <p className="py-2 text-center text-sm text-fg-subtle">
            This message was deleted, so its thread is closed.
          </p>
        ) : (
          conversation && <ReadOnlyNote conversation={conversation} />
        )}
      </div>
    </aside>
  );
}

function MessageItem({
  message: m,
  canSend,
  active = false,
  onDelete,
  onReact,
  onOpenThread,
}: {
  message: MessageView;
  canSend: boolean;
  active?: boolean;
  onDelete?: () => void;
  onReact: (emoji: string) => void;
  /** Only top-level messages in the main list can start a thread. */
  onOpenThread?: () => void;
}) {
  const { user } = useAuth();
  const [picking, setPicking] = useState(false);
  const mine = m.sender.id === user?.id;
  const canReact = canSend && !m.deleted;

  return (
    <div
      className={cn(
        'group flex gap-2',
        mine && 'flex-row-reverse',
        active && 'rounded-lg bg-hover/60 py-1',
      )}
    >
      {!mine && (
        <span className="relative mt-5 block size-7 shrink-0">
          <span
            aria-hidden="true"
            className={cn(
              'flex size-7 items-center justify-center rounded-full text-[10px] font-semibold',
              avatarTone(m.sender.name),
            )}
          >
            {initials(m.sender.name)}
          </span>
          <PresenceDot userId={m.sender.id} className="size-2" />
        </span>
      )}
      <div
        className={cn(
          'flex max-w-[85%] flex-col sm:max-w-[70%]',
          mine ? 'items-end' : 'items-start',
        )}
      >
        <p className="mb-1 text-[11px] text-fg-subtle">
          {mine ? 'You' : m.sender.name} ·{' '}
          {formatDateTime(m.createdAt, user?.timezone)}
        </p>
        <div
          className={cn('flex items-center gap-1', mine && 'flex-row-reverse')}
        >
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
                    <MentionText
                      body={m.body}
                      mentions={m.mentions}
                      onDark={mine}
                    />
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
          {/* Hover actions (always shown on touch screens). */}
          {(canReact || onDelete) && !m.deleted && (
            <div
              className={cn(
                'relative flex items-center opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100',
                picking && 'sm:opacity-100',
              )}
            >
              {canReact && (
                <ActionIcon
                  label="Add reaction"
                  onClick={() => setPicking((v) => !v)}
                >
                  <SmilePlus className="size-4" aria-hidden="true" />
                </ActionIcon>
              )}
              {canSend && onOpenThread && (
                <ActionIcon label="Reply in thread" onClick={onOpenThread}>
                  <MessageSquareText className="size-4" aria-hidden="true" />
                </ActionIcon>
              )}
              {m.canDelete && onDelete && (
                <ActionIcon label="Delete message" onClick={onDelete} danger>
                  <Trash2 className="size-4" aria-hidden="true" />
                </ActionIcon>
              )}
              {picking && (
                <EmojiPicker
                  alignRight={mine}
                  onPick={(emoji) => {
                    setPicking(false);
                    onReact(emoji);
                  }}
                  onClose={() => setPicking(false)}
                />
              )}
            </div>
          )}
        </div>
        {m.reactions.length > 0 && (
          <Reactions
            reactions={m.reactions}
            disabled={!canReact}
            onToggle={onReact}
          />
        )}
        {onOpenThread && m.replyCount > 0 && (
          <button
            type="button"
            onClick={onOpenThread}
            className="mt-1 inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-xs font-medium text-royal-700 hover:bg-hover"
          >
            <MessageSquareText className="size-3.5" aria-hidden="true" />
            {m.replyCount === 1 ? '1 reply' : `${m.replyCount} replies`}
            {m.lastReplyAt && (
              <span className="font-normal text-fg-subtle">
                · last {formatDateTime(m.lastReplyAt, user?.timezone)}
              </span>
            )}
          </button>
        )}
      </div>
    </div>
  );
}

function ActionIcon({
  label,
  onClick,
  danger = false,
  children,
}: {
  label: string;
  onClick: () => void;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(
        'rounded-md p-1 text-fg-subtle hover:bg-hover',
        danger ? 'hover:text-red-700' : 'hover:text-fg',
      )}
    >
      {children}
    </button>
  );
}

function EmojiPicker({
  alignRight,
  onPick,
  onClose,
}: {
  alignRight: boolean;
  onPick: (emoji: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    ref.current?.querySelector('button')?.focus();
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);
  return (
    <div
      ref={ref}
      role="menu"
      aria-label="Reactions"
      className={cn(
        'absolute bottom-full z-20 mb-1 flex gap-0.5 rounded-lg border border-border bg-panel p-1 shadow-lg',
        alignRight ? 'right-0' : 'left-0',
      )}
    >
      {REACTION_EMOJIS.map((emoji) => (
        <button
          key={emoji}
          type="button"
          role="menuitem"
          onClick={() => onPick(emoji)}
          className="rounded-md px-1.5 py-1 text-base leading-none hover:bg-hover"
        >
          {emoji}
        </button>
      ))}
    </div>
  );
}

function Reactions({
  reactions,
  disabled,
  onToggle,
}: {
  reactions: ReactionView[];
  disabled: boolean;
  onToggle: (emoji: string) => void;
}) {
  const { user } = useAuth();
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {reactions.map((r) => {
        const mine = r.users.some((u) => u.id === user?.id);
        const names = r.users.map((u) => (u.id === user?.id ? 'You' : u.name));
        return (
          <button
            key={r.emoji}
            type="button"
            disabled={disabled}
            onClick={() => onToggle(r.emoji)}
            aria-pressed={mine}
            title={names.join(', ')}
            aria-label={`${r.emoji} ${r.users.length}: ${names.join(', ')}`}
            className={cn(
              'inline-flex h-6 items-center gap-1 rounded-full border px-2 text-xs disabled:cursor-default',
              mine
                ? 'border-royal-300 bg-royal-50 text-royal-700'
                : 'border-border bg-panel text-fg-muted enabled:hover:bg-hover',
            )}
          >
            <span className="text-sm leading-none">{r.emoji}</span>
            <span className="font-medium tabular-nums">{r.users.length}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Message box with files, @mentions and "is typing". */
function Composer({
  conversationId,
  parentId,
  candidates,
  placeholder,
  onSent,
}: {
  conversationId: string;
  parentId: string | null;
  candidates: MentionCandidate[];
  placeholder: string;
  onSent: (message: MessageView) => void;
}) {
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const drafts = useDraftUploads('MESSAGE');
  const fileInput = useRef<HTMLInputElement>(null);
  const lastTyping = useRef(0);
  const picked = useRef(new Set<string>());
  const inputId = `composer-${conversationId}-${parentId ?? 'main'}`;

  function changed(value: string) {
    setBody(value);
    const now = Date.now();
    if (value.trim() && now - lastTyping.current > TYPING_EVERY_MS) {
      lastTyping.current = now;
      api.sendTyping(conversationId, parentId).catch(() => undefined);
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
        ...(parentId ? { parentId } : {}),
        mentionIds: mentionIdsIn(text, candidates, picked.current),
      });
      lastTyping.current = 0;
      picked.current = new Set();
      setBody('');
      drafts.clear();
      onSent(message);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={send} className="space-y-2">
      {error && <Alert tone="error">{error}</Alert>}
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
        <label className="sr-only" htmlFor={inputId}>
          {parentId ? 'Reply' : 'Message'}
        </label>
        <MentionTextarea
          id={inputId}
          value={body}
          onValueChange={changed}
          candidates={candidates}
          onPick={(person) => picked.current.add(person.id)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          rows={1}
          maxLength={MESSAGE_MAX_LENGTH}
          placeholder={placeholder}
          title="Enter to send, Shift+Enter for a new line, @ to mention"
          className="block max-h-40 min-h-10 w-full resize-y rounded-lg border border-border bg-panel px-3 py-2 text-sm focus:border-royal-500 focus:outline-none focus:ring-2 focus:ring-royal-500/20"
        />
        <Button
          type="submit"
          loading={sending}
          disabled={drafts.busy || (!body.trim() && drafts.ready.length === 0)}
          aria-label="Send"
        >
          <Send className="size-4" aria-hidden="true" />
          <span className="hidden sm:inline">Send</span>
        </Button>
      </div>
    </form>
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
              <span className="relative block size-8">
                <span
                  aria-hidden="true"
                  className={cn(
                    'flex size-8 items-center justify-center rounded-full text-xs font-semibold',
                    avatarTone(p.name),
                  )}
                >
                  {initials(p.name)}
                </span>
                <PresenceDot userId={p.id} />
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
