import type { UserRef } from './projects.js';

/** Application settings, managed by the Admin. */
export interface OrganizationSettingsView {
  organizationName: string;
  /** IANA timezone used for "today", due dates and reports. */
  defaultTimezone: string;
  /** Fixed by the approved scope: 1 Admin and 9 Team Members. */
  maxActiveUsers: number;
  activeUsers: number;
  updatedAt: string;
}

/** Groups of audit actions, for filtering the audit history. */
export const AUDIT_CATEGORIES = [
  'auth',
  'user',
  'project',
  'milestone',
  'task',
  'work_log',
  'attachment',
  'message',
  'announcement',
  'settings',
] as const;
export type AuditCategory = (typeof AUDIT_CATEGORIES)[number];

export const AUDIT_CATEGORY_LABELS: Record<AuditCategory, string> = {
  auth: 'Sign-in and passwords',
  user: 'Users',
  project: 'Projects',
  milestone: 'Milestones',
  task: 'Tasks',
  work_log: 'Work logs',
  attachment: 'Files',
  message: 'Messages',
  announcement: 'Announcements',
  settings: 'Settings',
};

/** One entry in the audit history (Admin only). */
export interface AuditLogView {
  id: string;
  /** e.g. task.approved */
  action: string;
  category: AuditCategory | null;
  actor: UserRef | null;
  entityType: string;
  entityId: string | null;
  project: { id: string; name: string } | null;
  /** A readable sentence, e.g. "approved WEB-12 "Header"". */
  summary: string;
  /** The IP address a sign-in event came from, when recorded. */
  ip: string | null;
  createdAt: string;
}
