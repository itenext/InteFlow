import type { Role } from '@inteflow/shared';
import {
  CURRENT_STAGE,
  navigationFor,
  type NavItem,
} from '@/config/navigation';
import { UserRound } from 'lucide-react';

/** "G then …" shortcuts: the second key and the page it opens. */
const GO_KEYS: { key: string; hrefs: string[] }[] = [
  { key: 'd', hrefs: ['/dashboard'] },
  { key: 'p', hrefs: ['/projects'] },
  { key: 't', hrefs: ['/tasks', '/my-tasks'] },
  { key: 'c', hrefs: ['/communication'] },
  { key: 'm', hrefs: ['/meetings'] },
  { key: 'a', hrefs: ['/calendar'] },
  { key: 'n', hrefs: ['/notifications'] },
];

export interface GoShortcut {
  key: string;
  item: NavItem;
}

/** The pages a person can open, for "Go to" in the search box. */
export function pagesFor(role: Role): NavItem[] {
  const items = navigationFor(role).filter((i) => i.stage <= CURRENT_STAGE);
  if (!items.some((i) => i.href === '/profile')) {
    items.push({
      label: 'My Profile',
      href: '/profile',
      icon: UserRound,
      stage: 2,
    });
  }
  return items;
}

/** The "G then …" shortcuts that exist for this role. */
export function goShortcutsFor(role: Role): GoShortcut[] {
  const pages = pagesFor(role);
  return GO_KEYS.flatMap(({ key, hrefs }) => {
    const item = pages.find((p) => hrefs.includes(p.href));
    return item ? [{ key, item }] : [];
  });
}

/** Whether the key press happened while typing in a field. */
export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

/** "⌘" on a Mac, "Ctrl" elsewhere (checked in the browser). */
export function modKeyLabel(): string {
  if (typeof navigator === 'undefined') return 'Ctrl';
  return /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
    ? '⌘'
    : 'Ctrl';
}
