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

export interface MessageView {
  id: string;
  conversationId: string;
  sender: UserRef;
  /** Empty when the message was deleted. */
  body: string;
  createdAt: string;
  deleted: boolean;
  attachments: AttachmentView[];
  canDelete: boolean;
}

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
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** Notifications are kept this long. */
export const NOTIFICATION_RETENTION_DAYS = 180;

export interface NotificationView {
  id: string;
  type: NotificationType;
  entityType: 'TASK' | 'PROJECT' | 'ANNOUNCEMENT' | 'STORAGE';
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
  }) => void;
  'conversation:read': (payload: { conversationId: string }) => void;
  'announcement:published': (payload: { id: string }) => void;
}
