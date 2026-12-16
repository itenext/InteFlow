import type { UserRef } from './projects.js';

export const MEETING_RESPONSES = ['PENDING', 'ACCEPTED', 'DECLINED'] as const;
export type MeetingResponse = (typeof MEETING_RESPONSES)[number];

export const MEETING_RESPONSE_LABELS: Record<MeetingResponse, string> = {
  PENDING: 'No reply yet',
  ACCEPTED: 'Going',
  DECLINED: 'Not going',
};

/** Limits shared by the form and the API. */
export const MEETING_TITLE_MAX = 200;
export const MEETING_AGENDA_MAX = 10000;
export const MEETING_MINUTES_MAX = 50000;
export const MEETING_MAX_HOURS = 12;
export const MEETING_MAX_ATTENDEES = 20;
export const MEETING_ACTION_MAX = 500;
/** "Starts soon" reminders go out this many minutes before. */
export const MEETING_REMINDER_MINUTES = 15;

export interface MeetingAttendeeView {
  user: UserRef;
  response: MeetingResponse;
}

export interface MeetingSummary {
  id: string;
  title: string;
  /** ISO times. */
  startsAt: string;
  endsAt: string;
  videoUrl: string | null;
  project: { id: string; key: string; name: string } | null;
  organizer: UserRef;
  attendees: MeetingAttendeeView[];
  /** Your reply, when you are invited (null for the organizer and others). */
  myResponse: MeetingResponse | null;
  cancelled: boolean;
  actionItemCount: number;
}

export interface MeetingActionItemView {
  id: string;
  text: string;
  assignee: UserRef | null;
  /** YYYY-MM-DD */
  dueDate: string | null;
  /** The task it became, if any. */
  task: { id: string; ref: string } | null;
  createdBy: UserRef;
  createdAt: string;
  canDelete: boolean;
}

export interface MeetingDetail extends MeetingSummary {
  agenda: string;
  minutes: string | null;
  minutesUpdatedAt: string | null;
  minutesUpdatedBy: UserRef | null;
  actionItems: MeetingActionItemView[];
  /** Organizer or Admin, before it is cancelled. */
  canEdit: boolean;
  /** Organizer, attendees and the Admin. */
  canTakeMinutes: boolean;
  /** Admin only: action items can become tasks. */
  canCreateTasks: boolean;
}

/** A friendly name for the video link's service. */
export function videoProvider(url: string | null): string | null {
  if (!url) return null;
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (host === 'meet.google.com') return 'Google Meet';
  if (host === 'zoom.us' || host.endsWith('.zoom.us')) return 'Zoom';
  if (host === 'teams.microsoft.com' || host === 'teams.live.com') {
    return 'Microsoft Teams';
  }
  return 'Video call';
}
