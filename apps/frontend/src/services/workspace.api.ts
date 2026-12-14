import type {
  ApiSuccess,
  DashboardSummary,
  WorkLogTotal,
  WorkLogView,
} from '@inteflow/shared';
import { apiRequest, apiRequestEnvelope } from './api-client';

export interface WorkLogInput {
  workDate: string;
  projectId: string;
  taskId: string | null;
  summary: string;
  completed: string | null;
  nextSteps: string | null;
  blockers: string | null;
  minutesSpent: number;
}

function toQuery(params: object): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') query.set(key, String(value));
  }
  return query.toString();
}

export function listWorkLogs(params: {
  userId?: string;
  projectId?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}): Promise<ApiSuccess<WorkLogView[]>> {
  return apiRequestEnvelope(`/work-logs?${toQuery(params)}`);
}

export function createWorkLog(input: WorkLogInput): Promise<WorkLogView> {
  return apiRequest('/work-logs', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateWorkLog(
  id: string,
  input: Partial<WorkLogInput>,
): Promise<WorkLogView> {
  return apiRequest(`/work-logs/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export async function deleteWorkLog(id: string): Promise<void> {
  await apiRequestEnvelope(`/work-logs/${id}`, { method: 'DELETE' });
}

export function workLogTotals(params: {
  from: string;
  to: string;
  projectId?: string;
}): Promise<WorkLogTotal[]> {
  return apiRequest(`/work-logs/totals?${toQuery(params)}`);
}

export function getDashboard(): Promise<DashboardSummary> {
  return apiRequest('/dashboard');
}
