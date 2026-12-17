export interface StoredFileInput {
  buffer: Buffer;
  /** Validated extension derived from the file's content, not its name. */
  extension: 'jpg' | 'png' | 'webp';
}

/**
 * Storage port for uploaded images. LocalDiskStorage is wired in by default;
 * an S3 (or R2/GCS) adapter only needs to implement this one method.
 */
export abstract class FileStorage {
  /** Persists the file and returns the URL clients should use to load it. */
  abstract save(file: StoredFileInput): Promise<string>;
}
