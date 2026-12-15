import { Controller, Get, Query, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  MY_ACTIVITY_LABELS,
  PRIORITY_LABELS,
  PROJECT_STATUS_LABELS,
  TASK_STATUS_LABELS,
  type ApiSuccess,
  type MyActivityItem,
  type ProjectProgressRow,
  type ReportsOverview,
  type ReportTaskRow,
  type TrendPoint,
  type WorkLogReport,
  type WorkloadRow,
} from '@inteflow/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { taskRef } from '../tasks/task.mapper.js';
import { fromDbDate } from '../projects/project.mapper.js';
import { csvFile, toCsv, type CsvValue } from './csv.js';
import {
  MyActivityQuery,
  MyTasksQuery,
  PeriodQuery,
  ProjectProgressQuery,
  TaskReportQuery,
  TrendQuery,
  WorkLogReportQuery,
} from './dto/reports.query.js';
import { ReportsService } from './reports.service.js';

const CSV_NOTE =
  'Add format=csv to download the report as a CSV file (UTF-8, comma-separated).';

/** "2026-12-15 14:05" in the organisation's timezone. */
function localTime(iso: string | null, timezone: string): string {
  if (!iso) return '';
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: timezone,
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(iso));
}

function taskCsv(rows: ReportTaskRow[], timezone: string): string {
  return toCsv(
    [
      'Ref',
      'Title',
      'Project',
      'Status',
      'Priority',
      'Assignees',
      'Due date',
      'Overdue',
      'Submitted',
      'Completed',
      'Created',
    ],
    rows.map((t) => [
      t.ref,
      t.title,
      t.project.name,
      TASK_STATUS_LABELS[t.status],
      PRIORITY_LABELS[t.priority],
      t.assignees.map((a) => a.name).join('; '),
      t.dueDate,
      t.isOverdue ? 'Yes' : 'No',
      localTime(t.submittedAt, timezone),
      localTime(t.completedAt, timezone),
      localTime(t.createdAt, timezone),
    ]),
  );
}

@ApiTags('Reports')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Roles('ADMIN')
  @Get('overview')
  @ApiOperation({
    summary: 'Admin dashboard statistics (Admin)',
    description:
      'Project and task counts (each task once, however many assignees), upcoming deadlines, tasks awaiting review, workload, weekly trend, project progress, recent activity and announcements.',
  })
  overview(): Promise<ReportsOverview> {
    return this.reports.overview();
  }

  @Roles('ADMIN')
  @Get('project-progress')
  @ApiOperation({
    summary: 'Progress per project (Admin)',
    description: CSV_NOTE,
  })
  async projectProgress(
    @Query() query: ProjectProgressQuery,
  ): Promise<ProjectProgressRow[] | StreamableFile> {
    const clock = await this.reports.clock();
    const rows = await this.reports.projectProgress(
      query.includeArchived === 'true',
      clock,
    );
    if (query.format !== 'csv') return rows;
    return csvFile(
      `project-progress-${clock.today}`,
      toCsv(
        [
          'Key',
          'Project',
          'Status',
          'Priority',
          'Owner',
          'Members',
          'Target date',
          'Tasks',
          'Completed',
          'In review',
          'Open',
          'Overdue',
          'Completed %',
          'Milestones',
          'Milestones completed',
        ],
        rows.map((r) => [
          r.project.key,
          r.project.name,
          PROJECT_STATUS_LABELS[r.project.status],
          PRIORITY_LABELS[r.project.priority],
          r.owner.name,
          r.memberCount,
          r.project.targetDate,
          r.tasks.total,
          r.tasks.completed,
          r.tasks.inReview,
          r.tasks.open,
          r.tasks.overdue,
          r.completionPct,
          r.milestones.total,
          r.milestones.completed,
        ]),
      ),
    );
  }

  @Roles('ADMIN')
  @Get('tasks')
  @ApiOperation({
    summary: 'Task report (Admin)',
    description: `Views: all, overdue, pending-review, completed; with project, status, priority, assignee and date filters. ${CSV_NOTE}`,
  })
  async tasks(
    @Query() query: TaskReportQuery,
  ): Promise<ApiSuccess<ReportTaskRow[]> | StreamableFile> {
    const clock = await this.reports.clock();
    if (query.format === 'csv') {
      const rows = await this.reports.allTasks(query, clock);
      return csvFile(
        `tasks-${query.view ?? 'all'}-${clock.today}`,
        taskCsv(rows, clock.timezone),
      );
    }
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 50;
    const { rows, total } = await this.reports.tasks(query, clock);
    return {
      success: true,
      data: rows,
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    };
  }

  @Roles('ADMIN')
  @Get('workload')
  @ApiOperation({
    summary: 'Open work per Team Member (Admin)',
    description: `A shared task is listed for each person on it. Completed and logged time cover the period (default: the last 30 days). ${CSV_NOTE}`,
  })
  async workload(
    @Query() query: PeriodQuery,
  ): Promise<WorkloadRow[] | StreamableFile> {
    const clock = await this.reports.clock();
    const period = this.reports.period(query, clock.today);
    const rows = await this.reports.workload(period, clock);
    if (query.format !== 'csv') return rows;
    return csvFile(
      `workload-${period.from}-to-${period.to}`,
      toCsv(
        [
          'Team Member',
          'Open',
          'To Do',
          'In Progress',
          'In Review',
          'Revision Required',
          'On Hold',
          'Overdue',
          'Due in 7 days',
          `Completed ${period.from} to ${period.to}`,
          'Hours logged',
        ],
        rows.map((r) => [
          r.user.name,
          r.open,
          r.todo,
          r.inProgress,
          r.inReview,
          r.revisionRequired,
          r.onHold,
          r.overdue,
          r.dueSoon,
          r.completed,
          Math.round((r.minutesLogged / 60) * 100) / 100,
        ]),
      ),
    );
  }

  @Roles('ADMIN')
  @Get('trend')
  @ApiOperation({
    summary: 'Tasks created and completed per week (Admin)',
    description: CSV_NOTE,
  })
  async trend(
    @Query() query: TrendQuery,
  ): Promise<TrendPoint[] | StreamableFile> {
    const clock = await this.reports.clock();
    const points = await this.reports.trend(query.weeks ?? 12, clock);
    if (query.format !== 'csv') return points;
    return csvFile(
      `completion-trend-${clock.today}`,
      toCsv(
        ['Week starting', 'Created', 'Completed'],
        points.map((p) => [p.weekStart, p.created, p.completed]),
      ),
    );
  }

  @Get('work-logs')
  @ApiOperation({
    summary: 'Time logged over a period',
    description: `Team Member: their own time only. Admin: everyone, or one person with userId. ${CSV_NOTE} The CSV lists every entry.`,
  })
  async workLogs(
    @CurrentUser() actor: AuthUser,
    @Query() query: WorkLogReportQuery,
  ): Promise<WorkLogReport | StreamableFile> {
    const clock = await this.reports.clock();
    const period = this.reports.period(query, clock.today);
    if (query.format !== 'csv') {
      return this.reports.workLogs(actor, query, period);
    }
    const entries = await this.reports.workLogEntries(actor, query, period);
    return csvFile(
      `work-logs-${period.from}-to-${period.to}`,
      toCsv(
        [
          'Date',
          'Team Member',
          'Project',
          'Task',
          'Minutes',
          'Hours',
          'Worked on',
          'Completed',
          'Next steps',
          'Blockers',
        ],
        entries.map((e): CsvValue[] => [
          fromDbDate(e.workDate),
          e.user.name,
          e.project.name,
          e.task ? `${taskRef(e.task)} ${e.task.title}` : '',
          e.minutesSpent,
          Math.round((e.minutesSpent / 60) * 100) / 100,
          e.summary,
          e.completed,
          e.nextSteps,
          e.blockers,
        ]),
      ),
    );
  }

  @Get('my-activity')
  @ApiOperation({
    summary: 'Your own activity history',
    description: `Assignments, progress updates, submissions, review outcomes, comments and work logs in the period (default: the last 30 days). The Admin may pass userId to see a Team Member's history. ${CSV_NOTE}`,
  })
  async myActivity(
    @CurrentUser() actor: AuthUser,
    @Query() query: MyActivityQuery,
  ): Promise<MyActivityItem[] | StreamableFile> {
    const clock = await this.reports.clock();
    const subject = await this.reports.subject(actor, query.userId);
    const items = await this.reports.activity(subject, query, clock);
    if (query.format !== 'csv') return items;
    return csvFile(
      `activity-${subject.name}-${clock.today}`,
      toCsv(
        ['When', 'Activity', 'Task', 'Project', 'By', 'Details'],
        items.map((i) => [
          localTime(i.at, clock.timezone),
          MY_ACTIVITY_LABELS[i.kind],
          i.task ? `${i.task.ref} ${i.task.title}` : '',
          i.project?.name ?? '',
          i.actor?.name ?? '',
          i.text,
        ]),
      ),
    );
  }

  @Get('my-tasks')
  @ApiOperation({
    summary: 'Your pending or completed tasks',
    description: `The Admin may pass userId to see a Team Member's tasks. ${CSV_NOTE}`,
  })
  async myTasks(
    @CurrentUser() actor: AuthUser,
    @Query() query: MyTasksQuery,
  ): Promise<ReportTaskRow[] | StreamableFile> {
    const clock = await this.reports.clock();
    const subject = await this.reports.subject(actor, query.userId);
    const rows = await this.reports.personTasks(subject, query, clock);
    if (query.format !== 'csv') return rows;
    return csvFile(
      `${query.view ?? 'pending'}-tasks-${subject.name}-${clock.today}`,
      taskCsv(rows, clock.timezone),
    );
  }
}
