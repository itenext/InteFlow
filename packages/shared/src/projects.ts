import type {
  MilestoneStatus,
  Priority,
  ProjectStatus,
  Role,
} from './enums.js';

export interface UserRef {
  id: string;
  name: string;
  role: Role;
}

/** A project in lists. Dates are YYYY-MM-DD; timestamps are ISO strings. */
export interface ProjectSummary {
  id: string;
  key: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  priority: Priority;
  startDate: string | null;
  targetDate: string | null;
  owner: UserRef;
  memberCount: number;
  milestones: { total: number; completed: number };
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDetail extends ProjectSummary {
  createdBy: UserRef;
  /** True when the signed-in user may change this project (Admin). */
  canManage: boolean;
}

export interface ProjectMemberView {
  /** The user's id. */
  id: string;
  name: string;
  role: Role;
  /** Only included for the Admin. */
  email?: string;
  isActive: boolean;
  isOwner: boolean;
  addedAt: string;
}

export interface MilestoneView {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  dueDate: string | null;
  status: MilestoneStatus;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actor: UserRef | null;
  /** A short human-readable description, e.g. "added Priya Sharma". */
  summary: string;
  createdAt: string;
}

export const PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9]{1,9}$/;
