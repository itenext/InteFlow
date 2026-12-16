import type { Role, TaskAction, TaskStatus } from '@inteflow/shared';

/**
 * The task workflow. This is the only place that decides which status
 * changes are allowed and who may make them. Services, controllers and
 * tests all use it.
 *
 *   TODO ──start──▶ IN_PROGRESS ──submit──▶ IN_REVIEW ──approve──▶ COMPLETED
 *                        ▲                     │                     │
 *                        │              requestChanges            reopen
 *                        │                     ▼                     │
 *                        └──────submit── REVISION_REQUIRED ◀─────────┘
 *
 *   hold / resume (Admin): any open status ⇄ ON_HOLD (returns to where it was)
 *
 * A Team Member can never move a task to COMPLETED. Only an Admin review
 * (approve) can, and the database rejects COMPLETED without that review.
 */

/** Status changes and who may perform them. */
const TRANSITIONS = {
  start: { from: ['TODO'], to: 'IN_PROGRESS', by: 'ASSIGNEE' },
  submit: {
    from: ['IN_PROGRESS', 'REVISION_REQUIRED'],
    to: 'IN_REVIEW',
    by: 'ASSIGNEE',
  },
  approve: { from: ['IN_REVIEW'], to: 'COMPLETED', by: 'ADMIN' },
  requestChanges: {
    from: ['IN_REVIEW'],
    to: 'REVISION_REQUIRED',
    by: 'ADMIN',
  },
  reopen: { from: ['COMPLETED'], to: 'REVISION_REQUIRED', by: 'ADMIN' },
  hold: {
    from: ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'REVISION_REQUIRED'],
    to: 'ON_HOLD',
    by: 'ADMIN',
  },
  // "to" is the status the task had before it was put on hold.
  resume: { from: ['ON_HOLD'], to: null, by: 'ADMIN' },
} as const satisfies Record<
  string,
  { from: TaskStatus[]; to: TaskStatus | null; by: 'ADMIN' | 'ASSIGNEE' }
>;

export type TransitionAction = keyof typeof TRANSITIONS;

export interface TaskActor {
  role: Role;
  /** True when the user is currently assigned to the task. */
  isAssignee: boolean;
}

export interface TaskState {
  status: TaskStatus;
  statusBeforeHold: TaskStatus | null;
  /** Archived projects are read-only. */
  projectArchived: boolean;
}

function performer(actor: TaskActor): 'ADMIN' | 'ASSIGNEE' | null {
  if (actor.role === 'ADMIN') return 'ADMIN';
  return actor.isAssignee ? 'ASSIGNEE' : null;
}

/** The status after `action`, or null when it is not allowed. */
export function nextStatus(
  action: TransitionAction,
  actor: TaskActor,
  task: TaskState,
): TaskStatus | null {
  if (task.projectArchived) return null;
  const rule = TRANSITIONS[action];
  if (performer(actor) !== rule.by) return null;
  if (!(rule.from as readonly TaskStatus[]).includes(task.status)) return null;
  if (action === 'resume') return task.statusBeforeHold ?? 'TODO';
  return rule.to as TaskStatus;
}

/** Everything the actor may do with the task right now (for the UI). */
export function allowedActions(
  actor: TaskActor,
  task: TaskState,
): TaskAction[] {
  if (task.projectArchived) {
    return [];
  }
  const actions: TaskAction[] = [];
  const can = (a: TransitionAction) => nextStatus(a, actor, task) !== null;
  if (can('start')) actions.push('start');
  if (can('submit')) actions.push('submit');
  if (can('approve')) actions.push('approve', 'requestChanges');
  if (can('reopen')) actions.push('reopen');
  if (can('hold')) actions.push('hold');
  if (can('resume')) actions.push('resume');
  if (actor.role === 'ADMIN' && task.status !== 'COMPLETED') {
    actions.push('edit', 'assign');
  }
  if (
    actor.isAssignee &&
    task.status !== 'COMPLETED' &&
    task.status !== 'ON_HOLD'
  ) {
    actions.push('postUpdate');
  }
  if (
    (actor.role === 'ADMIN' || actor.isAssignee) &&
    task.status !== 'COMPLETED'
  ) {
    actions.push('checklist');
  }
  // Everyone who can see the task may comment.
  actions.push('comment');
  return actions;
}
