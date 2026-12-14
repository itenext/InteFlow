import type {
  ActivityEntry,
  ApiSuccess,
  MilestoneStatus,
  MilestoneView,
  Priority,
  ProjectDetail,
  ProjectMemberView,
  ProjectStatus,
  ProjectSummary,
} from '@inteflow/shared';
import { apiRequest, apiRequestEnvelope } from './api-client';

export type ArchivedFilter = 'exclude' | 'only' | 'include';
export type ProjectSort =
  'updated' | 'name' | 'targetDate' | 'priority' | 'created';

export interface ListProjectsParams {
  search?: string;
  status?: ProjectStatus | '';
  priority?: Priority | '';
  archived?: ArchivedFilter;
  sort?: ProjectSort;
  page?: number;
  pageSize?: number;
}

export interface ProjectInput {
  name: string;
  description: string | null;
  ownerId: string;
  priority: Priority;
  status: ProjectStatus;
  startDate: string | null;
  targetDate: string | null;
}

export interface MilestoneInput {
  title: string;
  description: string | null;
  dueDate: string | null;
  status: MilestoneStatus;
}

const json = (method: string, body?: unknown): RequestInit => ({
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

export function listProjects(
  params: ListProjectsParams,
): Promise<ApiSuccess<ProjectSummary[]>> {
  return apiRequestEnvelope(`/projects?${toQuery(params)}`);
}

export function getProject(id: string): Promise<ProjectDetail> {
  return apiRequest(`/projects/${id}`);
}

export function createProject(
  input: ProjectInput & { key: string; memberIds: string[] },
): Promise<ProjectDetail> {
  return apiRequest('/projects', json('POST', input));
}

export function updateProject(
  id: string,
  input: Partial<ProjectInput>,
): Promise<ProjectDetail> {
  return apiRequest(`/projects/${id}`, json('PATCH', input));
}

export function archiveProject(id: string): Promise<ProjectDetail> {
  return apiRequest(`/projects/${id}/archive`, json('POST'));
}

export function unarchiveProject(id: string): Promise<ProjectDetail> {
  return apiRequest(`/projects/${id}/unarchive`, json('POST'));
}

export function listMembers(id: string): Promise<ProjectMemberView[]> {
  return apiRequest(`/projects/${id}/members`);
}

export function addMembers(
  id: string,
  userIds: string[],
): Promise<ProjectMemberView[]> {
  return apiRequest(`/projects/${id}/members`, json('POST', { userIds }));
}

export function removeMember(
  id: string,
  userId: string,
): Promise<ProjectMemberView[]> {
  return apiRequest(`/projects/${id}/members/${userId}`, json('DELETE'));
}

export function listMilestones(id: string): Promise<MilestoneView[]> {
  return apiRequest(`/projects/${id}/milestones`);
}

export function createMilestone(
  id: string,
  input: MilestoneInput,
): Promise<MilestoneView> {
  return apiRequest(`/projects/${id}/milestones`, json('POST', input));
}

export function updateMilestone(
  id: string,
  milestoneId: string,
  input: Partial<MilestoneInput>,
): Promise<MilestoneView> {
  return apiRequest(
    `/projects/${id}/milestones/${milestoneId}`,
    json('PATCH', input),
  );
}

export async function deleteMilestone(
  id: string,
  milestoneId: string,
): Promise<void> {
  await apiRequestEnvelope(
    `/projects/${id}/milestones/${milestoneId}`,
    json('DELETE'),
  );
}

export function listActivity(
  id: string,
  page = 1,
): Promise<ApiSuccess<ActivityEntry[]>> {
  return apiRequestEnvelope(`/projects/${id}/activity?page=${page}`);
}
