import type { TaskStatus } from './enums.js';

/** Global search (Ctrl+K): shortest and longest query the API accepts. */
export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 100;
/** Results per kind when searching everything, and when one kind is chosen. */
export const SEARCH_LIMIT_ALL = 5;
export const SEARCH_LIMIT_ONE = 20;

export const SEARCH_KINDS = [
  'projects',
  'tasks',
  'messages',
  'docs',
  'meetings',
] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number];

export const SEARCH_KIND_LABELS: Record<SearchKind, string> = {
  projects: 'Projects',
  tasks: 'Tasks',
  messages: 'Messages',
  docs: 'Docs',
  meetings: 'Meetings',
};

export interface ProjectSearchHit {
  id: string;
  key: string;
  name: string;
  archived: boolean;
}

export interface TaskSearchHit {
  id: string;
  ref: string;
  title: string;
  status: TaskStatus;
  project: { id: string; key: string; name: string };
}

export interface MessageSearchHit {
  id: string;
  conversationId: string;
  /** "Website" for a project conversation, the other person for a direct one. */
  where: string;
  direct: boolean;
  /** Set on a thread reply. */
  inThread: boolean;
  sender: { id: string; name: string };
  /** Part of the message around the first match. */
  snippet: string;
  createdAt: string;
}

export interface DocSearchHit {
  id: string;
  title: string;
  project: { id: string; key: string; name: string };
  /** Part of the page around the first match ("" when only the title matched). */
  snippet: string;
  updatedAt: string;
}

export interface MeetingSearchHit {
  id: string;
  title: string;
  startsAt: string;
  cancelled: boolean;
  project: { id: string; key: string; name: string } | null;
}

/**
 * Everything the signed-in person may see that matches, newest first per
 * kind. Kinds that were not asked for are empty.
 */
export interface SearchResults {
  query: string;
  projects: ProjectSearchHit[];
  tasks: TaskSearchHit[];
  messages: MessageSearchHit[];
  docs: DocSearchHit[];
  meetings: MeetingSearchHit[];
}

/** Where a hit opens in the app. */
export const searchHref = {
  project: (h: Pick<ProjectSearchHit, 'id'>) => `/projects/${h.id}`,
  task: (h: Pick<TaskSearchHit, 'id'>) => `/tasks/${h.id}`,
  message: (h: Pick<MessageSearchHit, 'conversationId'>) =>
    `/communication?c=${h.conversationId}`,
  doc: (h: Pick<DocSearchHit, 'id'>) => `/docs/${h.id}`,
  meeting: (h: Pick<MeetingSearchHit, 'id'>) => `/meetings/${h.id}`,
};

/**
 * The words of a query (at most 8, lower-case, duplicates removed). Every
 * word must appear for a result to match, in any order.
 */
export function searchTerms(query: string): string[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return [...new Set(words)].slice(0, 8);
}

/**
 * Up to `length` characters of `text` around the first of `terms` found,
 * on one line, with "…" where it was cut. Markdown markers are removed.
 */
export function searchSnippet(
  text: string,
  terms: string[],
  length = 140,
): string {
  const plain = text
    .replace(/```[^\n]*\n?/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]\s+\[[ xX]\]|[-*+]|\d+\.)\s+/gm, '')
    .replace(/[*_`~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= length) return plain;
  const lower = plain.toLowerCase();
  let at = -1;
  for (const term of terms) {
    const i = lower.indexOf(term);
    if (i !== -1 && (at === -1 || i < at)) at = i;
  }
  // Start a little before the match, on a word boundary.
  let start = Math.max(0, at - Math.floor(length / 3));
  if (start > 0) {
    const space = plain.indexOf(' ', start);
    if (space !== -1 && space < at) start = space + 1;
  }
  const end = Math.min(plain.length, start + length);
  return `${start > 0 ? '…' : ''}${plain.slice(start, end).trim()}${end < plain.length ? '…' : ''}`;
}
