import type { UserRef } from './projects.js';

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------

export const ATTACHMENT_OWNER_TYPES = [
  'TASK',
  'PROJECT',
  'MESSAGE',
  'ANNOUNCEMENT',
  'TASK_UPDATE',
] as const;
export type AttachmentOwnerType = (typeof ATTACHMENT_OWNER_TYPES)[number];

/** Largest file a person may upload: 25 MB. */
export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024;

/** The Admin is alerted when stored files pass 20 GB. */
export const STORAGE_ALERT_BYTES = 20 * 1024 * 1024 * 1024;

/** Allowed file types, by extension. The type is always taken from here. */
export const ALLOWED_FILE_TYPES: Readonly<Record<string, string>> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain',
  csv: 'text/csv',
  zip: 'application/zip',
};

/** For file pickers: ".pdf,.png,..." */
export const ALLOWED_FILE_ACCEPT = Object.keys(ALLOWED_FILE_TYPES)
  .map((ext) => `.${ext}`)
  .join(',');

/** Lower-case extension of a file name, or '' when it has none. */
export function fileExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

/** The allowed MIME type for a file name, or null if the type is not allowed. */
export function allowedMimeType(name: string): string | null {
  return ALLOWED_FILE_TYPES[fileExtension(name)] ?? null;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024)
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export interface AttachmentView {
  id: string;
  ownerType: AttachmentOwnerType;
  name: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: UserRef;
  createdAt: string;
  /** The caller may delete it (uploader or Admin, while the owner is editable). */
  canDelete: boolean;
}

export interface UploadTicket {
  attachment: AttachmentView;
  /** Send the file with this method, URL and headers, then call complete. */
  upload: { method: 'PUT'; url: string; headers: Record<string, string> };
  expiresAt: string;
}

export interface DownloadTicket {
  url: string;
  expiresAt: string;
}

export interface StorageUsage {
  totalBytes: number;
  fileCount: number;
  alertBytes: number;
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

export const CONVERSATION_TYPES = ['DIRECT', 'PROJECT'] as const;
export type ConversationType = (typeof CONVERSATION_TYPES)[number];

export const MESSAGE_MAX_LENGTH = 4000;

export interface ConversationView {
  id: string;
  type: ConversationType;
  /** Display name: the other person, or the project name. */
  title: string;
  /** DIRECT: the other person. */
  otherUser: (UserRef & { isActive: boolean }) | null;
  /** PROJECT: the project. */
  project: { id: string; key: string; name: string; archived: boolean } | null;
  lastMessage: {
    id: string;
    senderName: string;
    preview: string;
    createdAt: string;
  } | null;
  lastMessageAt: string | null;
  unreadCount: number;
  /** False when the project is archived or the other person is deactivated. */
  canSend: boolean;
}

/** Emoji people can react with (a fixed, short set). */
export const REACTION_EMOJIS = [
  '👍',
  '❤️',
  '😂',
  '🎉',
  '😮',
  '🙏',
  '✅',
  '👀',
] as const;
export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

export interface ReactionView {
  emoji: string;
  /** Who reacted, oldest first. */
  users: Pick<UserRef, 'id' | 'name'>[];
}

export interface MessageView {
  id: string;
  conversationId: string;
  /** Set on a thread reply: the message it answers. */
  parentId: string | null;
  sender: UserRef;
  /** Empty when the message was deleted. */
  body: string;
  /** People @mentioned in the body, for highlighting. */
  mentions: Pick<UserRef, 'id' | 'name'>[];
  createdAt: string;
  deleted: boolean;
  attachments: AttachmentView[];
  reactions: ReactionView[];
  /** Top-level messages: how many replies the thread has. */
  replyCount: number;
  lastReplyAt: string | null;
  canDelete: boolean;
}

/** Someone who can be @mentioned in a conversation or on a task. */
export type MentionCandidate = Pick<UserRef, 'id' | 'name' | 'role'>;

/** Most people a single message or comment can mention. */
export const MAX_MENTIONS = 20;

// ---------------------------------------------------------------------------
// Announcements
// ---------------------------------------------------------------------------

export const ANNOUNCEMENT_STATUSES = [
  'DRAFT',
  'PUBLISHED',
  'ARCHIVED',
] as const;
export type AnnouncementStatus = (typeof ANNOUNCEMENT_STATUSES)[number];

export interface AnnouncementView {
  id: string;
  title: string;
  body: string;
  status: AnnouncementStatus;
  publishedAt: string | null;
  expiresAt: string | null;
  createdBy: UserRef;
  createdAt: string;
  updatedAt: string;
  /** For Team Members: whether they have read it. */
  read: boolean;
  /** For the Admin: how many of the recipients have read it. */
  readCount: number | null;
  recipientCount: number | null;
  attachments: AttachmentView[];
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export const NOTIFICATION_TYPES = [
  'TASK_ASSIGNED',
  'TASK_SUBMITTED',
  'TASK_APPROVED',
  'TASK_CHANGES_REQUESTED',
  'TASK_REOPENED',
  'TASK_COMMENTED',
  'PROJECT_MEMBER_ADDED',
  'ANNOUNCEMENT_PUBLISHED',
  'STORAGE_ALERT',
  'TASK_DUE_SOON',
  'TASK_OVERDUE',
  'TASK_UPDATE_POSTED',
  'MESSAGE_RECEIVED',
  'MENTIONED',
  'MEETING_INVITED',
  'MEETING_UPDATED',
  'MEETING_CANCELLED',
  'MEETING_REMINDER',
  'TASK_UNBLOCKED',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/**
 * Notification types a person can turn off in My Profile, with the words
 * shown there. Storage alerts always reach the Admin.
 */
export const NOTIFICATION_PREFERENCES: {
  type: Exclude<NotificationType, 'STORAGE_ALERT'>;
  label: string;
  description: string;
  adminOnly?: boolean;
}[] = [
  {
    type: 'TASK_ASSIGNED',
    label: 'Assigned to a task',
    description: 'When you are added to a task.',
  },
  {
    type: 'TASK_DUE_SOON',
    label: 'Due date approaching',
    description: 'The day before and the day a task of yours is due.',
  },
  {
    type: 'TASK_OVERDUE',
    label: 'Task overdue',
    description: 'When a task of yours passes its due date.',
  },
  {
    type: 'TASK_APPROVED',
    label: 'Task approved',
    description: 'When the Admin approves your work.',
  },
  {
    type: 'TASK_CHANGES_REQUESTED',
    label: 'Changes requested',
    description: 'When the Admin asks for changes on your work.',
  },
  {
    type: 'TASK_REOPENED',
    label: 'Task reopened',
    description: 'When a completed task of yours is reopened.',
  },
  {
    type: 'TASK_COMMENTED',
    label: 'Task comments',
    description: 'New comments on tasks you are part of or watch.',
  },
  {
    type: 'TASK_SUBMITTED',
    label: 'Task submitted for review',
    description: 'When someone submits a task for your review.',
    adminOnly: true,
  },
  {
    type: 'TASK_UNBLOCKED',
    label: 'Task unblocked',
    description:
      'When a task yours was waiting on is completed, so you can carry on.',
  },
  {
    type: 'TASK_UPDATE_POSTED',
    label: 'Progress updates',
    description: 'When someone posts a progress update on a task.',
    adminOnly: true,
  },
  {
    type: 'PROJECT_MEMBER_ADDED',
    label: 'Added to a project',
    description: 'When you are added to a project.',
  },
  {
    type: 'MENTIONED',
    label: 'Mentions',
    description: 'When someone @mentions you in a message, a comment or a doc.',
  },
  {
    type: 'MEETING_INVITED',
    label: 'Meeting invitations',
    description: 'When someone invites you to a meeting.',
  },
  {
    type: 'MEETING_UPDATED',
    label: 'Meeting changes',
    description: 'When the time or link of a meeting you are in changes.',
  },
  {
    type: 'MEETING_REMINDER',
    label: 'Meeting reminders',
    description: '15 minutes before a meeting you are in starts.',
  },
  {
    type: 'MESSAGE_RECEIVED',
    label: 'New messages',
    description:
      'One notification per conversation until you read it. Unread counts on Communication still show.',
  },
  {
    type: 'ANNOUNCEMENT_PUBLISHED',
    label: 'Announcements',
    description: 'When a new announcement is published to you.',
  },
];

export interface NotificationPreferences {
  /** Types this person has turned off. */
  muted: NotificationType[];
}

/** Notifications are kept this long. */
export const NOTIFICATION_RETENTION_DAYS = 180;

export interface NotificationView {
  id: string;
  type: NotificationType;
  entityType:
    | 'TASK'
    | 'PROJECT'
    | 'ANNOUNCEMENT'
    | 'CONVERSATION'
    | 'MEETING'
    | 'DOC'
    | 'STORAGE';
  entityId: string | null;
  title: string;
  actor: UserRef | null;
  readAt: string | null;
  createdAt: string;
}

/** Where a notification leads in the app. */
export function notificationHref(
  n: Pick<NotificationView, 'entityType' | 'entityId'>,
  role: 'ADMIN' | 'MEMBER',
): string {
  switch (n.entityType) {
    case 'TASK':
      return n.entityId ? `/tasks/${n.entityId}` : '/notifications';
    case 'PROJECT':
      return n.entityId ? `/projects/${n.entityId}` : '/notifications';
    case 'CONVERSATION':
      return n.entityId ? `/communication?c=${n.entityId}` : '/communication';
    case 'MEETING':
      return n.entityId ? `/meetings/${n.entityId}` : '/meetings';
    case 'DOC':
      return n.entityId ? `/docs/${n.entityId}` : '/notifications';
    case 'ANNOUNCEMENT':
      return role === 'ADMIN'
        ? '/communication?tab=announcements'
        : '/announcements';
    default:
      return '/notifications';
  }
}

/** Counts for the sidebar and the bell. */
export interface UnreadCounts {
  notifications: number;
  messages: number;
  announcements: number;
}

// ---------------------------------------------------------------------------
// Realtime (Socket.IO) events, server → browser
// ---------------------------------------------------------------------------

export const REALTIME_PATH = '/realtime';

export interface RealtimeEvents {
  'notification:new': (notification: NotificationView) => void;
  'message:new': (message: MessageView) => void;
  'message:deleted': (payload: {
    conversationId: string;
    messageId: string;
    /** Set when a thread reply was deleted. */
    parentId: string | null;
  }) => void;
  'conversation:read': (payload: { conversationId: string }) => void;
  'message:reactions': (payload: {
    conversationId: string;
    messageId: string;
    reactions: ReactionView[];
  }) => void;
  /** Someone is writing in a conversation (repeats every few seconds). */
  typing: (payload: {
    conversationId: string;
    parentId: string | null;
    user: Pick<UserRef, 'id' | 'name'>;
  }) => void;
  /** Someone came online (first tab) or went offline (last tab closed). */
  'presence:update': (payload: { userId: string; online: boolean }) => void;
  'announcement:published': (payload: { id: string }) => void;
}
