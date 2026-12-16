import {
  Bell,
  CalendarDays,
  ChartColumn,
  FileText,
  History,
  FolderKanban,
  LayoutDashboard,
  ListChecks,
  Megaphone,
  MessagesSquare,
  NotebookPen,
  Settings,
  UserRound,
  Users,
  Video,
  type LucideIcon,
} from 'lucide-react';
import type { Role } from '@inteflow/shared';

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Development stage that delivers this screen. Later stages show as "Soon". */
  stage: number;
  /** Which unread count to show next to it. */
  badge?: 'messages' | 'announcements' | 'notifications';
}

/** The stage the app is currently built up to. Raise it as stages ship. */
export const CURRENT_STAGE = 7;

export const ADMIN_NAV: NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard, stage: 1 },
  { label: 'Projects', href: '/projects', icon: FolderKanban, stage: 3 },
  { label: 'Tasks', href: '/tasks', icon: ListChecks, stage: 4 },
  { label: 'Team', href: '/team', icon: Users, stage: 2 },
  { label: 'Work Reports', href: '/work-reports', icon: FileText, stage: 5 },
  {
    label: 'Communication',
    href: '/communication',
    icon: MessagesSquare,
    stage: 6,
    badge: 'messages',
  },
  { label: 'Calendar', href: '/calendar', icon: CalendarDays, stage: 4 },
  { label: 'Meetings', href: '/meetings', icon: Video, stage: 7 },
  {
    label: 'Reports & Analytics',
    href: '/reports',
    icon: ChartColumn,
    stage: 7,
  },
  {
    label: 'Notifications',
    href: '/notifications',
    icon: Bell,
    stage: 6,
    badge: 'notifications',
  },
  { label: 'Settings', href: '/settings', icon: Settings, stage: 7 },
];

export const MEMBER_NAV: NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard, stage: 1 },
  { label: 'My Projects', href: '/projects', icon: FolderKanban, stage: 3 },
  { label: 'My Tasks', href: '/my-tasks', icon: ListChecks, stage: 5 },
  { label: 'My Work Logs', href: '/my-work-logs', icon: NotebookPen, stage: 5 },
  { label: 'My Activity', href: '/my-activity', icon: History, stage: 7 },
  { label: 'Calendar', href: '/calendar', icon: CalendarDays, stage: 5 },
  { label: 'Meetings', href: '/meetings', icon: Video, stage: 7 },
  {
    label: 'Communication',
    href: '/communication',
    icon: MessagesSquare,
    stage: 6,
    badge: 'messages',
  },
  {
    label: 'Announcements',
    href: '/announcements',
    icon: Megaphone,
    stage: 6,
    badge: 'announcements',
  },
  {
    label: 'Notifications',
    href: '/notifications',
    icon: Bell,
    stage: 6,
    badge: 'notifications',
  },
  { label: 'My Profile', href: '/profile', icon: UserRound, stage: 2 },
];

export function navigationFor(role: Role): NavItem[] {
  return role === 'ADMIN' ? ADMIN_NAV : MEMBER_NAV;
}
