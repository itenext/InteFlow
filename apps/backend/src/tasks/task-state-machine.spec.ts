import type { TaskStatus } from '@inteflow/shared';
import { allowedActions, nextStatus } from './task-state-machine.js';

const ADMIN = { role: 'ADMIN' as const, isAssignee: false };
const ASSIGNEE = { role: 'MEMBER' as const, isAssignee: true };
const OTHER_MEMBER = { role: 'MEMBER' as const, isAssignee: false };
const state = (
  status: TaskStatus,
  statusBeforeHold: TaskStatus | null = null,
) => ({
  status,
  statusBeforeHold,
  projectArchived: false,
});
const ALL: TaskStatus[] = [
  'TODO',
  'IN_PROGRESS',
  'ON_HOLD',
  'IN_REVIEW',
  'REVISION_REQUIRED',
  'COMPLETED',
];

describe('task state machine', () => {
  it('lets an assignee start and submit, never complete', () => {
    expect(nextStatus('start', ASSIGNEE, state('TODO'))).toBe('IN_PROGRESS');
    expect(nextStatus('submit', ASSIGNEE, state('IN_PROGRESS'))).toBe(
      'IN_REVIEW',
    );
    expect(nextStatus('submit', ASSIGNEE, state('REVISION_REQUIRED'))).toBe(
      'IN_REVIEW',
    );
    for (const status of ALL) {
      expect(nextStatus('approve', ASSIGNEE, state(status))).toBeNull();
      expect(nextStatus('reopen', ASSIGNEE, state(status))).toBeNull();
      expect(nextStatus('hold', ASSIGNEE, state(status))).toBeNull();
    }
  });

  it('gives no workflow action to a member who is not assigned', () => {
    for (const status of ALL) {
      expect(nextStatus('start', OTHER_MEMBER, state(status))).toBeNull();
      expect(nextStatus('submit', OTHER_MEMBER, state(status))).toBeNull();
    }
    expect(allowedActions(OTHER_MEMBER, state('IN_PROGRESS'))).toEqual([
      'comment',
    ]);
  });

  it('completes a task only by Admin approval of a task in review', () => {
    const completing = ALL.filter(
      (s) => nextStatus('approve', ADMIN, state(s)) === 'COMPLETED',
    );
    expect(completing).toEqual(['IN_REVIEW']);
    expect(nextStatus('requestChanges', ADMIN, state('IN_REVIEW'))).toBe(
      'REVISION_REQUIRED',
    );
    expect(nextStatus('reopen', ADMIN, state('COMPLETED'))).toBe(
      'REVISION_REQUIRED',
    );
  });

  it('the Admin does not start or submit on behalf of members', () => {
    expect(nextStatus('start', ADMIN, state('TODO'))).toBeNull();
    expect(nextStatus('submit', ADMIN, state('IN_PROGRESS'))).toBeNull();
  });

  it('hold returns to the previous status', () => {
    expect(nextStatus('hold', ADMIN, state('IN_REVIEW'))).toBe('ON_HOLD');
    expect(nextStatus('hold', ADMIN, state('COMPLETED'))).toBeNull();
    expect(nextStatus('resume', ADMIN, state('ON_HOLD', 'IN_REVIEW'))).toBe(
      'IN_REVIEW',
    );
  });

  it('allows nothing in an archived project', () => {
    const archived = { ...state('IN_REVIEW'), projectArchived: true };
    expect(nextStatus('approve', ADMIN, archived)).toBeNull();
    expect(allowedActions(ADMIN, archived)).toEqual([]);
  });

  it('lists the actions for the UI', () => {
    expect(allowedActions(ADMIN, state('IN_REVIEW'))).toEqual([
      'approve',
      'requestChanges',
      'hold',
      'edit',
      'assign',
      'checklist',
      'comment',
    ]);
    expect(allowedActions(ASSIGNEE, state('TODO'))).toEqual([
      'start',
      'postUpdate',
      'checklist',
      'comment',
    ]);
    // Completed: the checklist is read-only, even for the Admin.
    expect(allowedActions(ADMIN, state('COMPLETED'))).not.toContain(
      'checklist',
    );
  });
});
