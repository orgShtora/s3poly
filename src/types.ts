// Public input, option, and error contracts for @shtora/s3poly.

/** Supplies a fresh encryption key for one encrypted stream. */
export interface KeyProvider {
  generateKey(): Promise<Uint8Array>;
}

/** Options for encrypt and decryptSync. */
export interface CryptoOptions {
  keyProvider: KeyProvider;
  /** Additional associated data authenticated on every record. */
  ad?: Uint8Array;
  /** Aborts encryption mid-stream or cancels downloads. */
  signal?: AbortSignal;
  /** Target plaintext size per record, clamped to MAX_RECORD_BYTES minus
   * the authentication overhead. */
  maxChunkSize?: number;
}

/** What decryptSync reports alongside the plaintext. */
export interface DecryptedMetadata {
  /** Total plaintext length; bigint because objects may exceed 2^53 bytes. */
  byteLength: bigint;
  /** The exact preamble bytes found at the start of the ciphertext. */
  preamble: Uint8Array;
}

/** Client configuration for an S3-compatible endpoint. */
export interface S3Config {
  region: string;
  /** Required for non-AWS providers such as Cloudflare R2 or MinIO. */
  endpoint?: string;
  /** Use path-style addressing instead of virtual-host buckets. */
  forcePathStyle?: boolean;
}

/** Static credentials, or temporary credentials that carry a session token. */
export type S3Credentials =
  | { type: "static"; accessKeyId: string; secretAccessKey: string; sessionToken?: string }
  | { type: "temp"; accessKeyId: string; secretAccessKey: string; sessionToken: string };

/** Arguments for upload(). Bodies may be streamed, iterated, or buffered. */
export interface UploadInput {
  bucket: string;
  key: string;
  body: ReadableStream<Uint8Array> | AsyncIterable<Uint8Array> | Uint8Array;
  contentType?: string;
  metadata?: Record<string, string>;
  /** Cancels the upload; pending parts are aborted and cleanup runs. */
  signal?: AbortSignal;
}

/** Fields needed to mint a presigned upload URL; the body never travels. */
export type PresignedUploadInput = Pick<UploadInput, "bucket" | "key" | "contentType" | "metadata">;

/** Result of a successful upload, including the object's ETag. */
export interface UploadResult {
  etag: string;
  key: string;
  bucket: string;
}

/** Arguments for download(). */
export interface DownloadInput {
  bucket: string;
  key: string;
  /** Byte range of the stored ciphertext, not of the plaintext. */
  range?: { start: number; end?: number };
  signal?: AbortSignal;
}

/** Tuning for multipart uploads: part size floor and worker count. */
export interface MultipartConfig {
  /** Lower bound on part size in bytes; default 5 MiB. */
  minPartSize?: number;
  /** Number of concurrent part uploads; default 5. */
  concurrency?: number;
}

/** Raised when authentication fails or data fails integrity checks. */
export class AuthenticationError extends Error {
  override readonly name = "AuthenticationError";
  constructor(message: string) {
    super(message);
  }
}

/** Raised when the wire format is invalid: bad magic, version, or framing. */
export class FormatError extends Error {
  override readonly name = "FormatError";
  constructor(message: string) {
    super(message);
  }
}

/** Raised when an operation is cancelled through its AbortSignal. */
export class AbortError extends Error {
  override readonly name = "AbortError";
  constructor(message?: string) {
    super(message ?? "Operation aborted");
  }
}

/** Raised when an S3 request fails; carries the underlying SDK error. */
export class StorageError extends Error {
  override readonly name = "StorageError";
  constructor(
    message: string,
    public override readonly cause?: unknown,
  ) {
    super(message);
  }
}
