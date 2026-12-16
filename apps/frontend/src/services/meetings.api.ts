import type {
  MeetingDetail,
  MeetingSummary,
  MentionCandidate,
} from '@inteflow/shared';
import { apiRequest } from './api-client';

const send = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

export interface MeetingInput {
  title: string;
  agenda: string;
  startsAt: string;
  endsAt: string;
  videoUrl: string | null;
  attendeeIds: string[];
}

export function listMeetings(
  params: { range: 'upcoming' | 'past' } | { from: string; to: string },
): Promise<MeetingSummary[]> {
  return apiRequest(`/meetings?${new URLSearchParams(params)}`);
}

export const getMeeting = (id: string): Promise<MeetingDetail> =>
  apiRequest(`/meetings/${id}`);

export function meetingPeople(
  projectId: string | null,
): Promise<MentionCandidate[]> {
  const query = projectId ? `?projectId=${projectId}` : '';
  return apiRequest(`/meetings/people${query}`);
}

export const createMeeting = (
  input: MeetingInput & { projectId: string | null },
): Promise<MeetingDetail> => apiRequest('/meetings', send('POST', input));

export const updateMeeting = (
  id: string,
  input: Partial<MeetingInput>,
): Promise<MeetingDetail> =>
  apiRequest(`/meetings/${id}`, send('PATCH', input));

export const cancelMeeting = (id: string): Promise<MeetingDetail> =>
  apiRequest(`/meetings/${id}/cancel`, send('POST'));

export const respondToMeeting = (
  id: string,
  response: 'ACCEPTED' | 'DECLINED',
): Promise<MeetingDetail> =>
  apiRequest(`/meetings/${id}/respond`, send('POST', { response }));

export const saveMinutes = (
  id: string,
  minutes: string,
): Promise<MeetingDetail> =>
  apiRequest(`/meetings/${id}/minutes`, send('PUT', { minutes }));

export const addActionItem = (
  id: string,
  input: { text: string; assigneeId: string | null; dueDate: string | null },
): Promise<MeetingDetail> =>
  apiRequest(`/meetings/${id}/action-items`, send('POST', input));

export const deleteActionItem = (
  id: string,
  itemId: string,
): Promise<MeetingDetail> =>
  apiRequest(`/meetings/${id}/action-items/${itemId}`, send('DELETE'));

export const createTaskFromAction = (
  id: string,
  itemId: string,
  projectId?: string,
): Promise<MeetingDetail> =>
  apiRequest(
    `/meetings/${id}/action-items/${itemId}/task`,
    send('POST', projectId ? { projectId } : {}),
  );
