import type {
  ApiSuccess,
  AuditCategory,
  AuditLogView,
  MyActivityItem,
  MyTaskView,
  OrganizationSettingsView,
  Priority,
  ProjectProgressRow,
  ReportsOverview,
  ReportTaskRow,
  ReportTaskView,
  TaskStatus,
  TrendPoint,
  WorkLogReport,
  WorkloadRow,
} from '@inteflow/shared';
import { apiRequest, apiRequestEnvelope, downloadFile } from './api-client';

/** Query string from defined, non-empty values. */
export function toQuery(params: object): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      query.set(key, String(value));
    }
  }
  const text = query.toString();
  return text ? `?${text}` : '';
}

export interface Period {
  from?: string;
  to?: string;
}

export interface TaskReportFilters {
  view?: ReportTaskView;
  projectId?: string;
  status?: TaskStatus;
  priority?: Priority;
  assigneeId?: string;
  dueFrom?: string;
  dueTo?: string;
  completedFrom?: string;
  completedTo?: string;
}

/** Downloads any report as CSV: same path and filters, plus format=csv. */
export function downloadCsv(path: string, params: object = {}): Promise<void> {
  return downloadFile(`${path}${toQuery({ ...params, format: 'csv' })}`);
}

export const getOverview = () =>
  apiRequest<ReportsOverview>('/reports/overview');

export const getProjectProgress = (includeArchived = false) =>
  apiRequest<ProjectProgressRow[]>(
    `/reports/project-progress${toQuery({ includeArchived })}`,
  );

export const getTaskReport = (
  filters: TaskReportFilters & { page?: number; pageSize?: number },
): Promise<ApiSuccess<ReportTaskRow[]>> =>
  apiRequestEnvelope(`/reports/tasks${toQuery(filters)}`);

export const getWorkload = (period: Period) =>
  apiRequest<WorkloadRow[]>(`/reports/workload${toQuery(period)}`);

export const getTrend = (weeks = 12) =>
  apiRequest<TrendPoint[]>(`/reports/trend${toQuery({ weeks })}`);

export const getWorkLogReport = (
  params: Period & { userId?: string; projectId?: string },
) => apiRequest<WorkLogReport>(`/reports/work-logs${toQuery(params)}`);

export const getMyActivity = (params: Period & { userId?: string }) =>
  apiRequest<MyActivityItem[]>(`/reports/my-activity${toQuery(params)}`);

export const getMyTasks = (view: MyTaskView, userId?: string) =>
  apiRequest<ReportTaskRow[]>(`/reports/my-tasks${toQuery({ view, userId })}`);

export const getSettings = () =>
  apiRequest<OrganizationSettingsView>('/settings');

export const updateSettings = (input: {
  organizationName?: string;
  defaultTimezone?: string;
}) =>
  apiRequest<OrganizationSettingsView>('/settings', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });

export interface AuditFilters extends Period {
  category?: AuditCategory;
  actorId?: string;
  projectId?: string;
}

export const listAuditLogs = (
  filters: AuditFilters & { page?: number; pageSize?: number },
): Promise<ApiSuccess<AuditLogView[]>> =>
  apiRequestEnvelope(`/audit-logs${toQuery(filters)}`);
