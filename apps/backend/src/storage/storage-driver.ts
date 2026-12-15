/** What the app needs from file storage. Files are always private. */
export interface StorageDriver {
  /** A short-lived URL the browser can PUT the file to. */
  presignUpload(
    key: string,
    file: { contentType: string; sizeBytes: number },
    expiresInSeconds: number,
  ): Promise<{ url: string; headers: Record<string, string> }>;
  /** A short-lived URL that downloads the file under its original name. */
  presignDownload(
    key: string,
    file: { contentType: string; fileName: string },
    expiresInSeconds: number,
  ): Promise<string>;
  /** Size of a stored object, or null when it does not exist. */
  size(key: string): Promise<number | null>;
  remove(key: string): Promise<void>;
}

/** Content-Disposition that keeps non-ASCII names and never renders inline. */
export function attachmentDisposition(fileName: string): string {
  const fallback = fileName
    .replace(/[^\x20-\x7e]/g, '_')
    .replace(/["\\]/g, '_');
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}
