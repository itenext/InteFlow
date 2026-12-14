import type { AttachmentOwnerType, AttachmentView } from '@inteflow/shared';
import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import type { AuthUser } from '../auth/auth-user.js';
import { userRefSelect } from '../projects/project.mapper.js';

export const attachmentInclude = { uploadedBy: userRefSelect } as const;
export type AttachmentRow = Prisma.AttachmentGetPayload<{
  include: typeof attachmentInclude;
}>;

/** Files that exist and can be shown: upload confirmed, not deleted. */
export const liveAttachment = {
  uploadedAt: { not: null },
  deletedAt: null,
} satisfies Prisma.AttachmentWhereInput;

/** The column that links a file to its owner, per owner type. */
export const OWNER_COLUMN = {
  TASK: 'taskId',
  PROJECT: 'projectId',
  MESSAGE: 'messageId',
  ANNOUNCEMENT: 'announcementId',
  TASK_UPDATE: 'taskUpdateId',
} as const satisfies Record<
  AttachmentOwnerType,
  keyof Prisma.AttachmentUncheckedCreateInput
>;

export function ownerIdOf(row: {
  ownerType: AttachmentOwnerType;
  taskId: string | null;
  projectId: string | null;
  messageId: string | null;
  announcementId: string | null;
  taskUpdateId: string | null;
}): string | null {
  return row[OWNER_COLUMN[row.ownerType]];
}

/**
 * @param editable whether the owner (task, project, ...) can still change;
 *   files of archived projects and completed tasks cannot be deleted.
 */
export function toAttachmentView(
  row: AttachmentRow,
  actor: Pick<AuthUser, 'id' | 'role'>,
  editable: boolean,
): AttachmentView {
  return {
    id: row.id,
    ownerType: row.ownerType,
    name: row.originalName,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    uploadedBy: row.uploadedBy,
    createdAt: row.createdAt.toISOString(),
    canDelete:
      editable && (row.uploadedById === actor.id || actor.role === 'ADMIN'),
  };
}

/**
 * Attaches files that were uploaded before their owner existed (messages
 * and progress updates). Only the uploader's own confirmed, unattached files
 * of the right type can be linked; anything else is refused.
 */
export async function linkUploadedFiles(
  tx: Prisma.TransactionClient,
  actor: AuthUser,
  attachmentIds: string[] | undefined,
  ownerType: 'MESSAGE' | 'TASK_UPDATE',
  ownerId: string,
): Promise<void> {
  const ids = [...new Set(attachmentIds ?? [])];
  if (ids.length === 0) return;
  const column = OWNER_COLUMN[ownerType];
  const result = await tx.attachment.updateMany({
    where: {
      id: { in: ids },
      ownerType,
      uploadedById: actor.id,
      ...liveAttachment,
      [column]: null,
    },
    data: { [column]: ownerId },
  });
  if (result.count !== ids.length) {
    throw new BadRequestException(
      'Some files could not be attached. Upload them again.',
    );
  }
}

/** Keeps a user-supplied file name safe to store and show. */
export function cleanFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  const cleaned = base
    // Drop control characters (code points below 32, and 127).
    .split('')
    .filter((ch) => ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) !== 127)
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= 200) return cleaned;
  const dot = cleaned.lastIndexOf('.');
  const ext = dot > 0 ? cleaned.slice(dot) : '';
  return cleaned.slice(0, 200 - ext.length) + ext;
}
