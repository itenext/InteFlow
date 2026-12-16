import type { UserRef } from './projects.js';

/** Limits shared by the editor and the API. */
export const DOC_TITLE_MAX = 200;
export const DOC_BODY_MAX = 100000;
/** Pages nest at most this many levels (a top page is level 1). */
export const DOC_MAX_DEPTH = 3;

/** A page in a project's page tree (no body). */
export interface DocTreeItem {
  id: string;
  parentId: string | null;
  title: string;
  updatedAt: string;
  updatedBy: UserRef;
}

export interface DocPageView {
  id: string;
  project: { id: string; key: string; name: string; archived: boolean };
  parentId: string | null;
  /** Parent pages, top first (for the breadcrumb). */
  path: { id: string; title: string }[];
  title: string;
  /** Markdown. */
  body: string;
  /** People @mentioned in the body, for highlighting. */
  mentions: Pick<UserRef, 'id' | 'name'>[];
  /** Send it back when saving: a save based on an older version is refused. */
  version: number;
  createdBy: UserRef;
  createdAt: string;
  updatedBy: UserRef;
  updatedAt: string;
  /** While the project is not archived. */
  canEdit: boolean;
  /** Author or Admin, when it has no sub-pages. */
  canDelete: boolean;
  /** Whether a sub-page can be added (depth limit). */
  canAddChild: boolean;
}

export interface DocRevisionSummary {
  version: number;
  title: string;
  editedBy: UserRef;
  createdAt: string;
}

export interface DocRevisionView extends DocRevisionSummary {
  body: string;
}
