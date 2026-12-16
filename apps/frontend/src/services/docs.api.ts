import type {
  DocPageView,
  DocRevisionSummary,
  DocRevisionView,
  DocTreeItem,
  MentionCandidate,
} from '@inteflow/shared';
import { apiRequest } from './api-client';

const send = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

export const docTree = (projectId: string): Promise<DocTreeItem[]> =>
  apiRequest(`/projects/${projectId}/docs`);

export const docPeople = (projectId: string): Promise<MentionCandidate[]> =>
  apiRequest(`/projects/${projectId}/docs/people`);

export const createDoc = (
  projectId: string,
  input: { title: string; body?: string; parentId?: string },
): Promise<DocPageView> =>
  apiRequest(`/projects/${projectId}/docs`, send('POST', input));

export const getDoc = (id: string): Promise<DocPageView> =>
  apiRequest(`/docs/${id}`);

export const saveDoc = (
  id: string,
  input: { version: number; title: string; body: string; mentionIds: string[] },
): Promise<DocPageView> => apiRequest(`/docs/${id}`, send('PATCH', input));

export const deleteDoc = (id: string): Promise<void> =>
  apiRequest(`/docs/${id}`, send('DELETE'));

export const docRevisions = (id: string): Promise<DocRevisionSummary[]> =>
  apiRequest(`/docs/${id}/revisions`);

export const docRevision = (
  id: string,
  version: number,
): Promise<DocRevisionView> => apiRequest(`/docs/${id}/revisions/${version}`);

export const restoreDoc = (id: string, version: number): Promise<DocPageView> =>
  apiRequest(`/docs/${id}/restore`, send('POST', { version }));
