import { describe as summarize } from './project-activity.service.js';

const row = (action: string, extra: Record<string, unknown> = {}) => ({
  action,
  before: null,
  after: null,
  metadata: null,
  ...extra,
});

describe('project activity summaries', () => {
  it('describes membership and lifecycle events', () => {
    expect(summarize(row('project.created'))).toBe('created the project');
    expect(
      summarize(row('project.member_added', { metadata: { name: 'Priya' } })),
    ).toBe('added Priya');
    expect(summarize(row('project.unarchived'))).toBe(
      'restored the project from the archive',
    );
  });

  it('describes several changed fields in one sentence', () => {
    expect(
      summarize(
        row('project.updated', {
          after: { status: 'ON_HOLD' },
          metadata: {
            fields: ['name', 'status', 'ownerId', 'targetDate'],
            ownerName: 'Ravi',
          },
        }),
      ),
    ).toBe(
      'changed the status to On Hold, made Ravi the owner and updated the name and target date',
    );
  });

  it('describes milestone status changes', () => {
    expect(
      summarize(
        row('milestone.updated', {
          metadata: { title: 'Launch', status: 'IN_PROGRESS' },
        }),
      ),
    ).toBe('moved the milestone "Launch" to In Progress');
  });
});
