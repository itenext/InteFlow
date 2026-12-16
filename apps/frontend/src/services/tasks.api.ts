import type {
  ApiSuccess,
  CalendarItem,
  MentionCandidate,
  Priority,
  TaskAssignmentHistoryView,
  TaskCommentView,
  TaskDetail,
  TaskReviewView,
  TaskStatus,
  TaskSummary,
  TaskUpdateView,
} from '@inteflow/shared';
import { apiRequest, apiRequestEnvelope } from './api-client';

export type TaskSort = 'updated' | 'due' | 'priority' | 'created';

export interface ListTasksParams {
  search?: string;
  projectId?: string;
  status?: TaskStatus | '';
  scope?: 'open' | 'all';
  priority?: Priority | '';
  assigneeId?: string;
  overdue?: 'true' | '';
  sort?: TaskSort;
  page?: number;
  pageSize?: number;
}

export interface TaskInput {
  title: string;
  description: string | null;
  priority: Priority;
  startDate: string | null;
  dueDate: string | null;
  estimateHours: number | null;
  milestoneId: string | null;
}

const send = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

function toQuery(params: object): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') query.set(key, String(value));
  }
  return query.toString();
}

export function listTasks(
  params: ListTasksParams,
): Promise<ApiSuccess<TaskSummary[]>> {
  return apiRequestEnvelope(`/tasks?${toQuery(params)}`);
}

export function getTask(id: string): Promise<TaskDetail> {
  return apiRequest(`/tasks/${id}`);
}

export function createTask(
  input: TaskInput & { projectId: string; assigneeIds: string[] },
): Promise<TaskDetail> {
  return apiRequest('/tasks', send('POST', input));
}

export function updateTask(
  id: string,
  input: Partial<TaskInput>,
): Promise<TaskDetail> {
  return apiRequest(`/tasks/${id}`, send('PATCH', input));
}

export function setAssignees(
  id: string,
  userIds: string[],
): Promise<TaskDetail> {
  return apiRequest(`/tasks/${id}/assignees`, send('PUT', { userIds }));
}

export const startTask = (id: string): Promise<TaskDetail> =>
  apiRequest(`/tasks/${id}/start`, send('POST'));

export const submitTask = (id: string, summary: string): Promise<TaskDetail> =>
  apiRequest(`/tasks/${id}/submit-review`, send('POST', { summary }));

export const reviewTask = (
  id: string,
  decision: 'APPROVE' | 'REQUEST_CHANGES',
  feedback: string | null,
): Promise<TaskDetail> =>
  apiRequest(`/tasks/${id}/review`, send('POST', { decision, feedback }));

export const reopenTask = (id: string, reason: string): Promise<TaskDetail> =>
  apiRequest(`/tasks/${id}/reopen`, send('POST', { reason }));

export const holdTask = (
  id: string,
  reason: string | null,
): Promise<TaskDetail> =>
  apiRequest(`/tasks/${id}/hold`, send('POST', { reason }));

export const resumeTask = (id: string): Promise<TaskDetail> =>
  apiRequest(`/tasks/${id}/resume`, send('POST'));

export const listReviews = (id: string): Promise<TaskReviewView[]> =>
  apiRequest(`/tasks/${id}/reviews`);

export const listAssignmentHistory = (
  id: string,
): Promise<TaskAssignmentHistoryView[]> =>
  apiRequest(`/tasks/${id}/assignment-history`);

export const listUpdates = (id: string): Promise<TaskUpdateView[]> =>
  apiRequest(`/tasks/${id}/updates`);

export const postUpdate = (
  id: string,
  input: {
    summary: string;
    progressPct: number;
    blocker: string | null;
    attachmentIds?: string[];
  },
): Promise<TaskUpdateView[]> =>
  apiRequest(`/tasks/${id}/updates`, send('POST', input));

export const listComments = (id: string): Promise<TaskCommentView[]> =>
  apiRequest(`/tasks/${id}/comments`);

export const taskPeople = (id: string): Promise<MentionCandidate[]> =>
  apiRequest(`/tasks/${id}/people`);

export const addComment = (
  id: string,
  body: string,
  mentionIds: string[],
): Promise<TaskCommentView[]> =>
  apiRequest(`/tasks/${id}/comments`, send('POST', { body, mentionIds }));

export const editComment = (
  id: string,
  commentId: string,
  body: string,
  mentionIds: string[],
): Promise<TaskCommentView[]> =>
  apiRequest(
    `/tasks/${id}/comments/${commentId}`,
    send('PATCH', { body, mentionIds }),
  );

export const deleteComment = (
  id: string,
  commentId: string,
): Promise<TaskCommentView[]> =>
  apiRequest(`/tasks/${id}/comments/${commentId}`, send('DELETE'));

export const calendar = (
  from: string,
  to: string,
  projectId?: string,
): Promise<CalendarItem[]> =>
  apiRequest(`/calendar?${toQuery({ from, to, projectId })}`);
