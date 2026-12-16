import type {
  AnnouncementStatus,
  AnnouncementView,
  ApiSuccess,
  AttachmentOwnerType,
  AttachmentView,
  ConversationView,
  DirectoryUser,
  DownloadTicket,
  MentionCandidate,
  MessageView,
  NotificationPreferences,
  ReactionView,
  NotificationType,
  NotificationView,
  StorageUsage,
  UnreadCounts,
  UploadTicket,
} from '@inteflow/shared';
import { ApiRequestError, apiRequest, apiRequestEnvelope } from './api-client';

const json = (body: unknown) => JSON.stringify(body);

// ---- Unread counts and notifications -------------------------------------

export function getUnreadCounts(): Promise<UnreadCounts> {
  return apiRequest('/unread-counts');
}

export function listNotifications(params: {
  unread?: boolean;
  page?: number;
  pageSize?: number;
}): Promise<ApiSuccess<NotificationView[]>> {
  const query = new URLSearchParams();
  if (params.unread) query.set('unread', 'true');
  if (params.page) query.set('page', String(params.page));
  if (params.pageSize) query.set('pageSize', String(params.pageSize));
  return apiRequestEnvelope(`/notifications?${query}`);
}

export function markNotificationRead(id: string): Promise<NotificationView> {
  return apiRequest(`/notifications/${id}/read`, { method: 'POST' });
}

export function markAllNotificationsRead(): Promise<{ updated: number }> {
  return apiRequest('/notifications/read-all', { method: 'POST' });
}

export function getNotificationPreferences(): Promise<NotificationPreferences> {
  return apiRequest('/notifications/preferences');
}

export function setNotificationPreferences(
  muted: NotificationType[],
): Promise<NotificationPreferences> {
  return apiRequest('/notifications/preferences', {
    method: 'PUT',
    body: json({ muted }),
  });
}

// ---- Messages --------------------------------------------------------------

export function listConversations(): Promise<ConversationView[]> {
  return apiRequest('/conversations');
}

export function getConversation(id: string): Promise<ConversationView> {
  return apiRequest(`/conversations/${id}`);
}

export function openDirect(userId: string): Promise<ConversationView> {
  return apiRequest('/conversations/direct', {
    method: 'POST',
    body: json({ userId }),
  });
}

export function listMessages(
  conversationId: string,
  params: {
    before?: string;
    after?: string;
    limit?: number;
    thread?: string;
  } = {},
): Promise<MessageView[]> {
  const query = new URLSearchParams();
  if (params.thread) query.set('thread', params.thread);
  if (params.before) query.set('before', params.before);
  if (params.after) query.set('after', params.after);
  if (params.limit) query.set('limit', String(params.limit));
  return apiRequest(`/conversations/${conversationId}/messages?${query}`);
}

export function sendMessage(
  conversationId: string,
  input: {
    body: string;
    attachmentIds: string[];
    parentId?: string;
    mentionIds?: string[];
  },
): Promise<MessageView> {
  return apiRequest(`/conversations/${conversationId}/messages`, {
    method: 'POST',
    body: json(input),
  });
}

export function conversationMembers(
  conversationId: string,
): Promise<MentionCandidate[]> {
  return apiRequest(`/conversations/${conversationId}/members`);
}

export function toggleReaction(
  messageId: string,
  emoji: string,
): Promise<ReactionView[]> {
  return apiRequest(`/messages/${messageId}/reactions`, {
    method: 'POST',
    body: json({ emoji }),
  });
}

export function sendTyping(
  conversationId: string,
  parentId: string | null,
): Promise<void> {
  return apiRequest(`/conversations/${conversationId}/typing`, {
    method: 'POST',
    body: json(parentId ? { parentId } : {}),
  });
}

export async function getPresence(): Promise<string[]> {
  const result = await apiRequest<{ online: string[] }>('/presence');
  return result.online;
}

export function markConversationRead(conversationId: string): Promise<void> {
  return apiRequest(`/conversations/${conversationId}/read`, {
    method: 'POST',
  });
}

export function deleteMessage(id: string): Promise<void> {
  return apiRequest(`/messages/${id}`, { method: 'DELETE' });
}

export function directory(): Promise<DirectoryUser[]> {
  return apiRequest('/users/directory');
}

// ---- Announcements ---------------------------------------------------------

export function listAnnouncements(
  status?: AnnouncementStatus,
): Promise<AnnouncementView[]> {
  return apiRequest(`/announcements${status ? `?status=${status}` : ''}`);
}

export function createAnnouncement(input: {
  title: string;
  body: string;
  expiresAt: string | null;
}): Promise<AnnouncementView> {
  return apiRequest('/announcements', { method: 'POST', body: json(input) });
}

export function updateAnnouncement(
  id: string,
  input: { title: string; body: string; expiresAt: string | null },
): Promise<AnnouncementView> {
  return apiRequest(`/announcements/${id}`, {
    method: 'PATCH',
    body: json(input),
  });
}

export function publishAnnouncement(id: string): Promise<AnnouncementView> {
  return apiRequest(`/announcements/${id}/publish`, { method: 'POST' });
}

export function archiveAnnouncement(id: string): Promise<AnnouncementView> {
  return apiRequest(`/announcements/${id}/archive`, { method: 'POST' });
}

export function deleteAnnouncement(id: string): Promise<void> {
  return apiRequest(`/announcements/${id}`, { method: 'DELETE' });
}

export function markAnnouncementRead(id: string): Promise<AnnouncementView> {
  return apiRequest(`/announcements/${id}/read`, { method: 'POST' });
}

// ---- Files -----------------------------------------------------------------

export function listAttachments(
  ownerType: 'TASK' | 'PROJECT' | 'ANNOUNCEMENT',
  ownerId: string,
): Promise<AttachmentView[]> {
  return apiRequest(`/attachments?ownerType=${ownerType}&ownerId=${ownerId}`);
}

/**
 * Uploads one file: asks for a short-lived upload link, sends the file
 * straight to storage, then confirms it arrived.
 */
export async function uploadFile(
  file: File,
  ownerType: AttachmentOwnerType,
  ownerId?: string,
): Promise<AttachmentView> {
  const ticket = await apiRequest<UploadTicket>('/attachments/upload-url', {
    method: 'POST',
    body: json({
      ownerType,
      ...(ownerId ? { ownerId } : {}),
      fileName: file.name,
      sizeBytes: file.size,
    }),
  });
  let response: Response;
  try {
    response = await fetch(ticket.upload.url, {
      method: ticket.upload.method,
      headers: ticket.upload.headers,
      body: file,
    });
  } catch {
    throw new ApiRequestError(
      'The upload was interrupted. Check your connection and try again.',
      0,
      'UPLOAD_FAILED',
    );
  }
  if (!response.ok) {
    throw new ApiRequestError(
      'The file could not be uploaded. Try again.',
      response.status,
      'UPLOAD_FAILED',
    );
  }
  return apiRequest(`/attachments/${ticket.attachment.id}/complete`, {
    method: 'POST',
  });
}

export function downloadLink(id: string): Promise<DownloadTicket> {
  return apiRequest(`/attachments/${id}/download`);
}

export function deleteAttachment(id: string): Promise<void> {
  return apiRequest(`/attachments/${id}`, { method: 'DELETE' });
}

export function storageUsage(): Promise<StorageUsage> {
  return apiRequest('/attachments/usage');
}
