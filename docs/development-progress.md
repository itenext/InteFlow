# Development progress

| Stage | Name                                           | Status        |
| ----- | ---------------------------------------------- | ------------- |
| 1     | Foundation                                     | Done (merged) |
| 2     | Authentication and user management             | Done (merged) |
| 3     | Project management                             | Done (merged) |
| 4     | Task management and approval workflow          | Done (merged) |
| 5     | Team Member workspace                          | Done (merged) |
| 6     | Collaboration (messages, notifications, files) | Done (merged) |
| 7     | Reports and analytics                          | Done (merged) |
| 8     | Testing and deployment                         | In progress   |

## Before going live — Global search (2026-12-17)

Second of the next feature list (after better tasks). Time tracking, planning views, templates, file hub, activity digest and Admin two-factor sign-in wait for your go.

### Built

- Search box in the top bar, opened with Ctrl+K (⌘K on a Mac) or "/" from any page. It finds projects, tasks, messages (project chats and direct messages), docs and meetings, grouped, with the matching words highlighted and a short extract for messages and pages. Typing a task ref such as `WEB-12` jumps to that task.
- Only what you can already open is found: the same rules as each feature (project members and the Admin; your own direct messages; meetings you organise or are invited to). Deleted messages and pages are never found.
- In the search box: arrow keys move, Enter opens, Tab switches between All, Projects, Tasks, Messages, Docs and Meetings (20 results for one kind instead of 5), Esc closes. With nothing typed, it lists the pages you can go to.
- Keyboard shortcuts: "G" then a letter opens a page (D Dashboard, P Projects, T Tasks, C Communication, M Meetings, A Calendar, N Notifications); "?" shows the list. They are ignored while typing in a field.
- No database change: searching uses the existing tables (enough for a team of 10). Full-text indexes can come later if it ever feels slow.

### Verified

- 6 new end-to-end tests: each kind and who can find it (members, outsiders, the Admin, invited people), task refs, every word in any order, `%` and `_` searched as text, title matches first and the limits, deleted messages and pages, a removed project member, direct messages, refused queries. Plus snippet unit tests. Full suite passes (116 e2e).
- Team Member (light) and Admin (dark) in the browser, and on a phone width: Ctrl+K, results, Tab filter, Enter opens a task, ref search, "G P", "?", "/" and a direct message opening its conversation.

## Before going live — Better tasks (2026-12-16)

First of the next feature list (then Ctrl+K search, time tracking, planning views, templates, file hub, activity digest, Admin two-factor sign-in). Built one at a time; the rest wait for your go.

### Built

- Checklists inside a task: assignees and the Admin add, tick and remove steps; progress bar on the task and "2/5" in lists and on the board.
- "Blocked by" links (Admin): pick another task of the same project; the task shows "Waiting on 1 open task" and a red Blocked marker in lists. Loops are refused. When the blocking task is approved, the people on the waiting task get a "no longer blocked" notification.
- Labels per project (Admin): name and one of eight colours, created right from the task page; shown on tasks, chosen when creating a task, and a label filter on the project's task list.
- Watch any task you can see: you get its comments and review results without being assigned.
- Repeating tasks: every day, week or month (needs a due date). When the Admin approves one, the next is created with the dates moved on, the same people and labels, and the checklist unticked. Only once, even if the task is reopened and approved again.

### Verified

- 5 new end-to-end tests (checklist rights and counts, links with cycle and project checks and the unblocked notification, labels with filter and rename/delete, watching and its notifications, repeating with month-end dates and a deactivated assignee), plus date unit tests. Full suite passes.
- Admin and Team Member in two browsers, light and dark: labels, checklist, blocked-by link, list markers, approval with unblock and the next occurrence.

## Before going live — Project docs (2026-12-16)

Third of three feature packs (after the team chat pack and Meetings).

### Built

- Docs tab on every project: a tree of pages with who edited last. Everyone in the project can read, create and edit pages; the Admin too.
- Page view: Markdown (headings, bold, lists, checklists, tables, links, code), breadcrumb and the project's page tree beside it. Sub-pages up to 3 levels.
- Editor: toolbar (bold, italic, heading, list, checklist, link, code), Write / Preview, and @mentions of project people (they get a notification that opens the page). A warning before leaving with unsaved changes.
- Two people editing at once: the second save is refused with a clear message, a "Copy my text" button and "Load the latest version", so nothing is overwritten silently.
- History: every saved version with who and when; open any version and restore it (restoring saves it as a new version). History cannot be changed, even directly in the database.
- Delete (author or Admin) when a page has no sub-pages. Archived projects' pages are read-only. Creating, deleting and restoring pages show in the project's activity.

### Verified

- 4 new end-to-end tests: access (404 for outsiders and removed members), mention filtering and notifications (only new mentions on edit), depth limit, versions and the 409 on a stale save, restore, the append-only trigger, delete rules, archived projects. Full suite passes.
- Admin and Team Member in two browsers, light and dark: create a page and a sub-page, format with the toolbar, mention, notification, simultaneous edits, history and restore.

## Before going live — Meetings (2026-12-16)

Second of three feature packs (after the team chat pack, before Project docs). No built-in video and no email: those need paid services and wait for the hosting decision.

### Built

- Meetings page (sidebar, for everyone): upcoming and past meetings by day, with time, project, people and a Join button.
- Schedule a meeting: title, optional project, date, start and end (in your profile timezone), a pasted Google Meet / Zoom / Teams link (https only), agenda and who to invite. A project meeting can only invite people in that project.
- Meeting page: agenda, Going / Not going replies, people with online dots, minutes anyone in the meeting can write, and action items (text, person, due date). The Admin turns an action item into a task in one click (assigned to its person when they are in the project); the task ref shows on the item.
- Edit and cancel (organizer or Admin). Cancelled meetings stay, marked.
- Notifications: invited, moved or new link, cancelled, and a reminder 15 minutes before (first three can be muted in My Profile).
- Calendar shows your meetings with their start time, next to task due dates and milestones.
- Meetings are private to the people invited and the Admin, and stay out of project activity feeds.

### Verified

- 4 new end-to-end tests: visibility (organizer, invited, Admin; 404 for others), invite rules for project meetings, time and link validation, edit/cancel permissions and their notifications, replies, minutes, action items, Admin-only task creation (once, with assignee and due date, project required without one), reminders sent once and again after a move. Full suite passes.
- Admin and Team Member in two browsers, light and dark: schedule, reply, minutes, action item, create task, list and calendar.

## Before going live — Team chat pack (2026-12-16)

First of three feature packs added before deployment (then Meetings, then Project docs). Attendance stays on hold.

### Built

- @mentions in messages and task comments: type `@` for a list of the people who can read that conversation or task (arrow keys, Enter or Tab). Mentioned names are highlighted (your own name in amber), and the person gets a "mentioned you" notification (a new type that can be muted in My Profile). The server keeps only mentions of people who can read the conversation or task.
- Threaded replies: "Reply in thread" on any message opens a thread panel beside the conversation (over it on smaller screens). Messages show "N replies · last …". Threads are one level deep.
- Emoji reactions: a fixed set of eight; click a reaction to add or remove yours; hover shows who reacted.
- Online status: a green dot on avatars in Communication and Team while the person has InteFlow open.
- Typing indicator: "Priya is typing…" in the conversation or thread.
- Migration `mentions_threads_reactions`: `messages.parent_id`, `messages.mention_ids`, `task_comments.mention_ids`, table `message_reactions`, notification type `MENTIONED`.

### Verified

- 5 new end-to-end tests (mention filtering and notifications, muting, threads and their rules, reactions, task-comment mentions and edits, presence and typing over Socket.IO, 404 for outsiders), plus the full suite.
- Two people in two browsers, light and dark: mention list, highlighting, typing, reaction, thread reply arriving live, mention notification.

## Stage 8 — Local setup on your PC (part 1, 2026-12-15)

Hosting and the domain are on hold (your decision): InteFlow runs on one PC first. No paid provider was chosen or signed up for.

### Built

- `npm run setup`: one-command first-time setup without Docker, safe to repeat. Checks Node.js and npm, creates `.env` with a random sign-in secret, creates the `inteflow` database user and database with the PostgreSQL superuser (new random database password saved to `.env`), applies migrations and creates the Admin account.
- `npm run local` (update tables, build, start) and `npm start` (start the last build) for everyday use; `npm run db:deploy` applies migrations without the development tooling.
- `npm run db:backup` / `npm run db:restore`: database plus uploaded files into `backups/`; restore asks for the database name, runs in one transaction and refuses `NODE_ENV=production`. Finds the PostgreSQL tools on Windows, macOS and Linux (or `PG_BIN`).
- [docs/local-setup.md](local-setup.md): Windows step-by-step guide with expected output and troubleshooting; macOS and Linux notes. README rewritten around it.
- Security: browser security headers on every page (Content Security Policy, no framing, no sniffing, referrer and permissions policies; HSTS only when served over HTTPS). Fixed the high-severity `effect` advisory (via Prisma) with an npm override: `npm audit --omit=dev` reports 0. `prisma` is now a runtime dependency so migrations run on a production install.

### Verified

- Setup on a fresh database through password-protected PostgreSQL: creates user, database, all 8 migrations and the Admin; re-run is a no-op; clear messages when PostgreSQL is not running or the superuser password is wrong.
- Backup, change data, restore: data and files back as they were; a wrong confirmation changes nothing.
- `npm run local`: production build starts, sign-in works over `http://localhost` (refresh cookie set), security headers present, no HSTS on localhost.

- Logo: the InteFlow mark from your artwork, recoloured to the app's navy and royal blue (a lighter version for the dark sidebar), with the two-tone "InteFlow" wordmark. Shown on the sign-in and change-password pages, the sidebar and the mobile header, and used as the browser tab and home-screen icon. The tagline stays "One Team. Every Project. Complete Workflow." (your choice).

- New look (Notion / Jira style, InteFlow's own branding): light sidebar with grouped navigation, compact controls, quieter borders and shadows, coloured icons on dashboard numbers, coloured project and people avatars.
- Dark theme: Light, Dark or System (default, follows the computer's setting) from the sun/moon button in the top bar; remembered per browser; no light flash on load. A lighter logo is used in dark mode, and charts switch to their validated dark colours.
- Design tokens in `apps/frontend/src/app/globals.css`: use the semantic colours (`bg-panel`, `text-fg`, `text-fg-muted`, `border-border`, `bg-primary`, ...) so both themes stay correct.
- Fixed: Communication sent requests in a loop while a conversation was open, which ended in "too many requests" errors.

- Polish pass for a calmer, more professional feel (Linear / Notion style): content on an inset panel beside the sidebar, the current page named in the top bar, neutral sidebar selection, one accent colour, a single-strip summary of dashboard numbers with monochrome icons, consistent 24 px page titles, quieter table headers with row hover, squarer badges, 32 px buttons and fields, and proper empty states. The development roadmap card left the dashboard, and System status moved to Settings (Admin).

### Still to do in Stage 8

- Hosting, domain, email and file storage provider (on hold until you decide).

## Stage 7 — Reports, analytics and settings (2026-12-15)

### Built

- Shared tasks show **each person's own progress** (your choice): the averaged overall percentage is gone (column dropped), lists show progress per person, and the task page shows it in the Assignees card.
- Reports API (`/reports/*`): dashboard overview, project progress, task report (all, overdue, pending review, completed, with filters), team workload, weekly completion trend, work-log report, My Activity and my pending/completed tasks. Every report downloads as CSV, protected against spreadsheet formula injection.
- Reports & Analytics page (Admin): summary tiles, task status and priority charts, team workload (stacked by status), completion trend (line chart with hover), project progress table, filterable task report, work-log export. Every chart has a Table view; charts use a colour-blind-checked palette with legends.
- Admin dashboard: waiting for review, upcoming deadlines, task status, workload, trend, recent activity and announcements. Team Member dashboard: due soon, announcements, recent notifications.
- My Activity (Team Members, new in the sidebar): activity history by day, pending work and completed work, with CSV downloads (activity, work logs, tasks).
- Kanban board on Tasks, My Tasks and project task lists (List / Board toggle). The board is read-only grouping; tasks move only through their workflow buttons, so the approval rules always apply.
- Notifications added: due tomorrow / due today, overdue (also to the Admin), progress update posted (Admin), new message (one per conversation until read). Notification choices in My Profile; anyone can turn types off except storage alerts.
- Settings page (Admin): organisation name and default timezone (the 10-account limit is shown, not editable) and the audit history with filters and CSV.
- Fixed: timezone pickers showed the wrong value in browsers that list `Asia/Calcutta` instead of `Asia/Kolkata`.

### Verified

- 92 e2e tests (9 new): a shared task counted once in totals but listed for each person in workload; overview numbers, trend and project progress; task report views and CSV (headers, escaping, formula neutralised); members limited to their own work logs and activity even when passing another `userId`; Admin can view a member's history; deadline reminders sent once; notification preferences (members cannot mute Admin-only types); one unread message notification per conversation; settings Admin-only, invalid timezone and attempts to change the account limit refused, change recorded in the audit history; audit summaries contain no secrets.
- 34 backend unit tests (6 new: CSV escaping and formula neutralising, timezone day boundaries including daylight saving) + 5 shared.
- Browser check (Admin and Team Member, desktop and phone): dashboards, Reports & Analytics with chart hover and a CSV download, Settings with the audit history, Kanban board, My Activity, notification choices. No console errors except the expected 401 from the sign-in page's session check.

### Decisions made during Stage 7

- Shared task progress: each person's own progress only (decided by you). Project progress is approved tasks out of all tasks.
- Workload counts open tasks per person; it is labelled "counts only, not a performance score".
- "Due soon" reminders go the day before and the day a task is due; "overdue" goes once, the day after the due date. Checked hourly.
- File types and limits stay fixed in code; editable limits and profile pictures were not added (not in the approved scope for this stage).
- Charts are drawn in-app (no chart library added).

## Stage 6 — Collaboration: messages, announcements, notifications, files (2026-12-14)

### Built

- Database: `conversations`, `conversation_members`, `messages`, `announcements`, `announcement_recipients`, `notifications`, `attachments`, with safeguards (conversation shape, message length, 25 MB file limit, one owner per file, deletions record who did them). Every existing project got its project conversation.
- Realtime (Socket.IO): signed-in connections only (access token, closed when it expires and reopened with a fresh one); each person has a private room and the server decides who receives each event, after saving it. Deactivating someone closes their connections.
- Notifications: task assigned, submitted for review, approved, changes requested, reopened, commented; added to a project; announcement published; storage over 20 GB. Bell with unread count and live updates, full Notifications page, mark one or all as read. Retention clean-up every 6 hours (180 days).
- Messages: direct conversations between any two active people and one conversation per project (Admin and current members). Unread counts, live delivery, older pages, catch-up after reconnecting, delete own message (Admin can delete any), files in messages. Read-only for archived projects and deactivated people.
- Announcements: the Admin writes drafts, edits, publishes (every Team Member is notified), archives, deletes drafts, and sees how many have read each one. Optional expiry time. Team Members see current announcements with a "New" marker and mark them read.
- Files: private storage behind one interface with two drivers: `local` (development, files in `.storage/`, signed 5-minute links served by the API) and `s3` (any S3-compatible bucket, presigned 5-minute links with type and size signed). Files on projects (new Files tab), tasks (Files tab), progress updates, messages and announcements. Type allow-list and 25 MB limit checked in the browser and enforced on the server; the size is verified after upload; deleted files are removed from storage after 30 days.
- Sidebar: Communication, Announcements and Notifications are live, with unread badges. Sidebar now at Stage 6.
- Fixed: the frontend did not actually read the root `.env` (Next.js had already loaded its own folder), so `API_INTERNAL_URL` and the new `NEXT_PUBLIC_REALTIME_URL` fell back to defaults. It now reloads from the root.

### Verified

- 83 e2e tests (13 new): notifications go only to the right people and never to the actor; read/unread and privacy; project conversations follow membership (a removed member loses access at once); one direct conversation per pair, even the Admin cannot read others' direct messages; delete rights; read-only conversations; message paging; announcements (Admin-only writing, drafts hidden, publish once, read receipts, archive, past expiry refused); files (upload → confirm → list → download with the original name, outsiders get 404, tampered or wrong-purpose links refused, wrong type / too big / size mismatch refused, only the uploader attaches a draft file, files on progress updates); realtime (events reach the right people only; invalid tokens are disconnected).
- 28 backend unit tests (5 new: storage link signing and expiry, path safety, S3 presigned URLs, file name cleaning) + 5 shared.
- Browser walkthrough with two people signed in at once: Admin publishes an announcement → the member's bell updates live → member reads it → member messages the Admin with a file → Admin sees it live, replies → member sees the reply live → Admin downloads the file → a 12 MB project file upload → progress update with a file → Notifications page → messages on a phone. No console errors except the expected 401 from the sign-in page's session check.

### Decisions made during Stage 6

- Storage provider: chosen together with hosting in Stage 8 (your choice). Until then, development uses the `local` driver; the code is S3-compatible.
- Any two active people can message each other directly; direct messages are private to the two of them (the Admin cannot read them).
- Messages can be deleted but not edited; deleted messages show as "Message deleted".
- Announcements go to all Team Members and are published immediately (no scheduled publishing); they can have an expiry time.
- New messages raise the unread badge but do not create notifications, so the bell stays for task, project and announcement events. (Changed in Stage 7: one notification per conversation until read.)
- File types and limits are fixed in code (shared package) for now; making them editable belongs with Settings in Stage 7.
- Profile pictures are not part of this stage; they can come with Settings in Stage 7.

## Stage 5 — Team Member workspace (2026-12-14)

### Built

- Database: `work_logs` (one row per entry: date, project, optional task, summary, completed, next steps, blockers, minutes) with a 1–1440 minute CHECK.
- Work logs API: members log their own work for today or up to 7 days back; project must be visible and active, task must belong to it; at most 24 hours per person per day (checked under a per-user, per-day lock); only the author edits or deletes within the window; deletions are audited. Admin reads everyone's logs and gets totals per Team Member (people with no logs are listed too).
- Dashboard API: live counts for the signed-in person (members: their assigned tasks; Admin: all active projects). Nothing is stored.
- Frontend: My Tasks (tasks assigned to me with filters), My Work Logs (add, edit and delete within 7 days, last-7-days total), Calendar for members, Admin Work Reports (date range and project filter, time per person, blockers), and real dashboard numbers for both roles. Sidebar now at Stage 5.

### Verified

- 70 e2e tests (5 new): own-logs only, dates outside the window and future dates refused, archived projects and tasks from other projects refused, the 24-hour limit, author-only edits and deletes, Admin totals including people with no logs, dashboard counts per role.
- 23 backend unit tests + 5 shared; lint, typecheck and build clean.
- Browser walkthrough: member dashboard, My Tasks, adding/editing/deleting a work log, member Calendar, Admin Work Reports and Admin dashboard. No console errors except the expected 401 from the sign-in page's session check.

### Decisions made during Stage 5 (defaults from the plan)

- Work logs can be added, edited or deleted for today and the previous 7 days only; older entries are locked.
- Only the author changes a work log; the Admin can read all logs but not edit them.
- A day's total is capped at 24 hours per person.
- Logging time is separate from task progress: it never changes a task's status or progress.

## Stage 4 — Task management and approval workflow (2026-12-14)

### Built

- Database: `tasks`, `task_assignees`, `task_assignment_history`, `task_updates`, `task_comments`, `task_reviews`, with safeguards. The key one: a task can be `COMPLETED` only with the id of an `APPROVE` review of that same task (CHECK + trigger), and review history is append-only.
- One state machine (`tasks/task-state-machine.ts`) decides every status change and who may make it. Assignees start and submit; only the Admin approves, requests changes (feedback required), reopens (reason required), holds and resumes. Each change locks the task row, so two reviews at once cannot both apply.
- Tasks API: list with search (title or ref), project, milestone, status, priority, assignee, overdue and sort; create with several assignees; edit details (never status); set assignees with history; progress updates per assignee (task progress = average); comments (edit own, delete own or as Admin); review history; calendar of due dates and milestones.
- Overdue is calculated (due date before today in the organisation timezone, and not Completed), never stored.
- Related rules: a project member with open tasks cannot be removed; a milestone with tasks cannot be deleted; tasks of archived projects are read-only. Project Activity now includes task events ("approved WEB-1 …").
- Frontend: Tasks page for the Admin (filters, "In Review" queue), New/Edit task, task page with workflow buttons shown only when allowed, review and feedback dialogs, progress updates, comments, review history, assignees with individual progress; Tasks tab on every project (members see their project's tasks here); Calendar (month grid, agenda on phones).
- Fixed: after signing out, the sign-in form kept its previous state (disabled button, old email). It is now cleared after each sign-in.

### Verified

- 65 e2e tests (14 new): numbering, assignment rules, visibility (404 for non-members on every task route), the full cycle (start → update → submit → request changes → resubmit → approve → reopen), members never completing a task, status not changeable through PATCH, the database refusing COMPLETED without an approving review, two simultaneous reviews (exactly one wins), hold/resume, assignment history and averaged progress, comment permissions, overdue filter, calendar visibility and range, archived projects frozen, milestone deletion blocked.
- 23 backend unit tests (7 new for the state machine) + 5 shared.
- Browser walkthrough: Admin creates a task → member starts, posts progress with a blocker, submits → Admin sees it in the review queue, requests changes → member sees the feedback, resubmits, comments → Admin approves → review history → project Tasks tab → calendar → mobile. No console errors except the expected 401 from the sign-in page's session check.

### Decisions made during Stage 4 (defaults from the plan)

- On Hold is an Admin action (as proposed in the plan). Members cannot put tasks on hold.
- The Admin cannot start or submit work on behalf of members; assignees must be Team Members of the project.
- A submission needs a short summary of what was done; approval feedback is optional, change requests and reopenings need a reason.
- The Team Member sidebar items "My Tasks" and "Calendar" arrived with Stage 5.

## Stage 3 — Project management (2026-12-14)

### Built

- Database: `projects`, `project_members` (membership history), `milestones`, and `activity_logs.project_id`, with safeguards (key format, date order, archive consistency, one current membership, completed milestones).
- One access policy (`ProjectAccessService`): the Admin sees every project; a Team Member sees a project only while they are a member; anyone else gets 404. Every change is Admin only, and archived projects are read-only.
- Projects API: list with search, status, priority, archived filter, sort and pagination; create (owner added as member, optional initial members); edit (key never changes, a new owner becomes a member); archive and restore (previous status comes back).
- Members API: add active accounts, remove with history kept, owner cannot be removed; emails shown to the Admin only.
- Milestones API: create, edit, complete/reopen, delete.
- Project Activity feed built from the audit log, with readable sentences ("changed the status to Active", "completed the milestone \"Launch\"").
- Frontend: Projects list (cards, filters, archived filter, sort, pagination, empty states); New project form (suggested key, owner, members); project page with Overview, Members, Milestones (overdue shown in red) and Activity tabs; Edit page; archive/restore with confirmation. Team Members get "My Projects" (read-only). Sidebar now at Stage 3.

### Verified

- 51 e2e tests (13 new for projects): creation rules, duplicate/invalid keys, inactive owners, visibility (404 for non-members on every route), member read-only access (403 on changes), filters, edit rules, archive/restore, membership history, milestone lifecycle and ordering, activity feed.
- 16 unit tests (3 new for activity sentences) + 3 shared.
- Browser walkthrough: Admin creates a project → overview → members → adds milestones → activity → edits status → archives (hidden from list, shown with "Archived only") → restores → Team Member sees it under My Projects without Edit/Archive → mobile layout. No console errors except the expected 401 from the sign-in page's session check.

### Decisions made during Stage 3 (defaults from the plan)

- Only the Admin creates and changes projects, members and milestones; the project owner is the accountable person, not an extra permission level. (Can be widened later if wanted.)
- The member pickers offer Team Members only, since the Admin already sees every project. The Admin can still be a project owner.
- Milestones can be deleted (with an audit record). From Stage 4, deleting a milestone that has tasks will be blocked.
- Project keys: 2–10 upper-case letters or digits, starting with a letter; suggested from the name.

## Stage 2 — Authentication and user management (2026-12-14)

### Built

- Database: `users`, `refresh_tokens`, `activity_logs` with database safeguards (one active Admin, lower-case emails, consistent deactivation, append-only audit log).
- Auth API: login (Argon2id, equal timing for unknown emails, same error for wrong email or password), refresh with rotation and reuse detection, logout, `me`, change password (signs out other sessions). Rate limit: 10 sign-in attempts per IP + email per 15 minutes.
- Guards: global authentication (`@Public()` to opt out), `@Roles('ADMIN')`, temporary-password restriction, user re-checked on every request.
- Users API (Admin): list with search/filter/pagination, create member with one-time temporary password, edit, deactivate, reactivate, reset credentials, usage; directory and own profile for everyone.
- 10-active-account limit enforced with a row lock, including under simultaneous requests.
- `npm run admin:create` bootstraps the single Admin.
- Every important action is written to the audit log in the same transaction.
- Frontend: real sign-in page, session restore and silent token renewal, sign-out, route protection (`proxy.ts` + `AuthGate`), forced change-password page, role-based sidebar, user menu, Team page (table on desktop, cards on mobile, add/edit/deactivate/reactivate/reset with confirmation and one-time password display), My Profile (name, timezone, change password).

### Verified

- 38 e2e tests against a real PostgreSQL (separate `_test` database): valid/invalid/inactive login, expired session, refresh rotation, reuse detection, logout revocation, CSRF header, rate limiting, temporary-password flow, member permissions, account limit (sequential and parallel), single Admin, deactivation ending sessions, credential reset, audit immutability.
- 13 unit tests (password hashing, env validation, error filter) + 3 shared.
- Browser walkthrough: Admin sign-in → Team → add member → one-time password → reload keeps session → sign out → member first sign-in → forced password change → member dashboard → Team page refused → My Profile → mobile layout. No console errors except the expected 401 when the sign-in page checks for an existing session.

### Decisions made during Stage 2 (defaults from the plan)

- Session lengths: access 15 minutes; refresh 7 days, 30 days with "Keep me signed in".
- Password reset without email: the Admin issues a temporary password; the member must replace it at next sign-in.
- Default timezone `Asia/Kolkata`; each user can choose their own.
- Passwords: 10 to 128 characters, must differ from the current one and must not contain the email name.
- Profile images wait for file storage (Stage 6); `avatar_key` is already in the schema.
- Admin "Settings" stays disabled until Stage 7; "My Profile" is available to both roles (Admin via the user menu).

## Stage 1 — Foundation (2026-12-14)

### Built

- npm workspaces monorepo: `apps/frontend`, `apps/backend`, `packages/shared`.
- Backend: NestJS 12, `/api/v1` prefix, environment validation (Zod), Prisma 7 + PostgreSQL, `GET /api/v1/health`, Swagger at `/api/docs`, Helmet headers, CORS allowlist, strict DTO validation, standard success and error response format.
- First migration: `organization_settings` (10-account limit, default timezone) with single-row and positive-limit CHECK constraints.
- Frontend: Next.js 16.5, Tailwind 4 brand tokens (navy, royal blue, neutral greys), Inter font, responsive app shell (desktop sidebar, mobile drawer), role-based navigation config, live System status card, sign-in page layout.
- Shared package: Role, ProjectStatus, Priority, TaskStatus, MilestoneStatus enums, UI labels, `isTaskOverdue`, API response types.
- Local PostgreSQL via Docker Compose; README with step-by-step local setup.
- GitHub Actions CI: lint, type-check, build, unit tests, e2e tests against PostgreSQL 17.

### Verified

- `npm run build`, `npm run lint`, `npm run typecheck` pass.
- Unit tests pass (backend: env validation, error filter; shared: overdue rule).
- E2E tests pass against a real PostgreSQL: health reports database up, settings row exists with limit 10, unknown routes return the standard error format, security headers are present.
- Manually: dashboard at `http://localhost:3000` shows API OK and Database OK; works at desktop and 390 px mobile width.

### Decisions made during Stage 1

- **npm 11 required.** npm 10 crashes resolving this dependency tree (`edgesOut` bug). Node 24 ships npm 11.
- **Root `.env` only.** Both apps read the single `.env` at the repository root.
- **API through the frontend origin.** The browser calls `/api/v1/*` on port 3000 and Next.js forwards it, so Stage 2's refresh-token cookie stays first-party.
- **No local object storage yet.** MinIO's free Docker image is no longer maintained, so the local S3-compatible service will be chosen together with the production storage provider in Stage 6.
- **NestJS Observe removed.** The Nest 12 starter adds a hosted telemetry service; it was removed because monitoring providers are an open decision (Stage 8).
- **TypeScript 6** (not 7) because NestJS 12's CLI and Swagger plugin support TypeScript up to 6.

### Known issues

- `npm audit` reports advisories in development-only tooling (`effect` via the Prisma CLI config loader, `minimatch` via the Nest CLI). They do not ship in the running app. Re-check when Prisma and the Nest CLI release fixes.
