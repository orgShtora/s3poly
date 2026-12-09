import sodium from "libsodium-wrappers";
import { nextWithSignal } from "./async.js";
import { buildRecordAd, encodeRecord, writePreamble } from "./format.js";
import type { CryptoOptions, DecryptedMetadata } from "./types.js";
import { AbortError, AuthenticationError, FormatError } from "./types.js";
import {
  WIRE_LENGTH_PREFIX_SIZE,
  WIRE_MAGIC_BYTES,
  WIRE_MAX_RECORD_BYTES,
  WIRE_VERSION_V1,
} from "./wire.js";

// Secretstream (XChaCha20-Poly1305) encryption over the V1 wire format.
// Sizes and tags below are learned from libsodium by initSodium; nothing
// here hardcodes them. Await initSodium before calling the sync crypto
// functions or the size getters.

// Filled by initSodium; the zero value doubles as the "not initialized"
// sentinel that ensureSodiumReady checks.
let _headerBytes = 0;
let _keyBytes = 0;
let _abytes = 0;
let _tagMessage = 0;
let _tagFinal = 0;
let _preambleLength = 0;
let _maxRecordBytes = 0;
let _maxChunkBytes = 0;

/**
 * Resolve libsodium and capture its secretstream sizes and tags. Safe to call
 * repeatedly; callers must await it before using sync crypto.
 */
export function initSodium(): Promise<void> {
  return sodium.ready.then(() => {
    _headerBytes = sodium.crypto_secretstream_xchacha20poly1305_HEADERBYTES;
    _keyBytes = sodium.crypto_secretstream_xchacha20poly1305_KEYBYTES;
    _abytes = sodium.crypto_secretstream_xchacha20poly1305_ABYTES;
    _tagMessage = sodium.crypto_secretstream_xchacha20poly1305_TAG_MESSAGE;
    _tagFinal = sodium.crypto_secretstream_xchacha20poly1305_TAG_FINAL;
    _preambleLength = 5 + _headerBytes;

    _maxRecordBytes = WIRE_MAX_RECORD_BYTES;

    _maxChunkBytes = _maxRecordBytes - _abytes;
  });
}

function ensureSodiumReady(): void {
  if (_keyBytes === 0) {
    throw new Error("libsodium is not initialized; call and await initSodium() first");
  }
}

function validateKeyLength(key: Uint8Array): void {
  if (key.length !== _keyBytes) {
    throw new RangeError(`Key must be ${_keyBytes} bytes`);
  }
}

/** True once initSodium has run. */
export function isSodiumReady(): boolean {
  return _headerBytes > 0;
}
/** "SKDC" (4) + version (1) + secretstream header bytes. */
export function getPreambleLength(): number {
  return _preambleLength;
}
export function getHeaderBytes(): number {
  return _headerBytes;
}
/** Authentication tag length secretstream appends to every record. */
export function getAbytes(): number {
  return _abytes;
}
export function getTagMessage(): number {
  return _tagMessage;
}
export function getTagFinal(): number {
  return _tagFinal;
}
export function getKeyBytes(): number {
  return _keyBytes;
}

function asUint8Array<T>(value: T): Uint8Array {
  return value as unknown as Uint8Array;
}

/**
 * Assemble the per-record AD secretstream authenticates:
 * caller AD (when given) || preamble || big-endian uint32 position.
 */
function recordAd(preamble: Uint8Array, position: number, ad?: Uint8Array): Uint8Array {
  const callerAdLen = ad?.length ?? 0;
  const base = buildRecordAd(preamble, BigInt(position));
  if (callerAdLen === 0) return base;

  const out = new Uint8Array(callerAdLen + base.length);
  out.set(ad!, 0);
  out.set(base, callerAdLen);
  return out;
}

export function concat(arrays: readonly Uint8Array[]): Uint8Array {
  if (arrays.length === 0) return new Uint8Array(0);
  if (arrays.length === 1 && arrays[0] !== undefined) return arrays[0];
  let total = 0;
  for (const a of arrays) if (a) total += a.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const a of arrays) {
    if (a) {
      out.set(a, off);
      off += a.length;
    }
  }
  return out;
}

/**
 * Encrypt an async stream of plaintext chunks. Yields the preamble first,
 * then one framed record per chunk, and an empty TAG_FINAL record last.
 * Sodium is initialized before the key provider is asked for a key. Closes
 * the input iterator when the stream is abandoned early.
 */
export async function* encrypt(
  input: AsyncIterable<Uint8Array>,
  options: CryptoOptions,
): AsyncGenerator<Uint8Array> {
  const requested = options.maxChunkSize;
  if (
    requested !== undefined &&
    (typeof requested !== "number" ||
      !Number.isFinite(requested) ||
      !Number.isInteger(requested) ||
      requested <= 0)
  ) {
    throw new RangeError("maxChunkSize must be a positive integer");
  }

  await initSodium();
  const key = await options.keyProvider.generateKey();
  validateKeyLength(key);

  const pushResult = sodium.crypto_secretstream_xchacha20poly1305_init_push(key);
  const state = pushResult.state;
  const header = asUint8Array(pushResult.header);

  const preamble = writePreamble(header);
  yield preamble;

  const maxChunkSize =
    requested === undefined ? _maxChunkBytes : Math.min(requested, _maxChunkBytes);
  const ad = options.ad;
  let position = 0;

  const iterator = input[Symbol.asyncIterator]();
  let completed = false;
  try {
    while (true) {
      const next = await nextWithSignal(iterator, options.signal);
      if (next.done) {
        completed = true;
        break;
      }
      const chunk = next.value;
      if (options.signal?.aborted) throw new AbortError();

      let offset = 0;
      while (offset < chunk.length) {
        if (options.signal?.aborted) throw new AbortError();

        const remaining = chunk.length - offset;
        const take = Math.min(remaining, maxChunkSize);
        const msg = chunk.subarray(offset, offset + take);

        const ct = sodium.crypto_secretstream_xchacha20poly1305_push(
          state,
          msg,
          recordAd(preamble, position, ad),
          _tagMessage,
        );
        if (!ct) throw new AuthenticationError("Encryption push returned null");

        yield encodeRecord(asUint8Array(ct));
        position += msg.length;
        offset += take;
      }
    }
  } finally {
    if (!completed) {
      void Promise.resolve(iterator.return?.()).catch(() => undefined);
    }
  }

  if (options.signal?.aborted) throw new AbortError();

  const finalCt = sodium.crypto_secretstream_xchacha20poly1305_push(
    state,
    new Uint8Array(0),
    recordAd(preamble, position, ad),
    _tagFinal,
  );
  if (!finalCt) throw new AuthenticationError("TAG_FINAL push returned null");
  yield encodeRecord(asUint8Array(finalCt));
}

export function encryptSync(
  data: Uint8Array,
  key: Uint8Array,
  ad?: Uint8Array,
): { preamble: Uint8Array; ciphertext: Uint8Array } {
  ensureSodiumReady();
  validateKeyLength(key);

  const pushResult = sodium.crypto_secretstream_xchacha20poly1305_init_push(key);
  const state = pushResult.state;
  const header = asUint8Array(pushResult.header);

  const preamble = writePreamble(header);

  const allChunks: Uint8Array[] = [];
  let position = 0;
  let offset = 0;
  const maxChunkSize = _maxChunkBytes;

  while (offset < data.length) {
    const remaining = data.length - offset;
    const take = Math.min(remaining, maxChunkSize);
    const msg = data.subarray(offset, offset + take);
    const ct = sodium.crypto_secretstream_xchacha20poly1305_push(
      state,
      msg,
      recordAd(preamble, position, ad),
      _tagMessage,
    );
    if (!ct) throw new AuthenticationError("Encryption push failed");

    allChunks.push(encodeRecord(asUint8Array(ct)));
    position += msg.length;
    offset += take;
  }

  // The parser requires an explicit empty TAG_FINAL; omitting it makes the
  // output undecryptable.
  const finalCt = sodium.crypto_secretstream_xchacha20poly1305_push(
    state,
    new Uint8Array(0),
    recordAd(preamble, position, ad),
    _tagFinal,
  );
  if (!finalCt) throw new AuthenticationError("TAG_FINAL push failed");
  allChunks.push(encodeRecord(asUint8Array(finalCt)));

  return { preamble, ciphertext: concat(allChunks) };
}

/**
 * Decrypt a whole V1 blob in memory:
 * encrypted = preamble || (lenPrefix || ciphertext)*
 *
 * Holds the full ciphertext and plaintext in memory. Records must appear in
 * order, each authenticated against the preamble, the caller AD, and the
 * cumulative plaintext position; the stream must end with an empty TAG_FINAL,
 * and any bytes after it are rejected.
 */
export function decryptSync(
  encrypted: Uint8Array,
  key: Uint8Array,
  ad?: Uint8Array,
): { plaintext: Uint8Array; metadata: DecryptedMetadata } {
  ensureSodiumReady();
  validateKeyLength(key);
  if (encrypted.length < _preambleLength) {
    throw new FormatError("Encrypted data too short for preamble");
  }

  for (let i = 0; i < WIRE_MAGIC_BYTES.length; i++) {
    if (encrypted[i] !== WIRE_MAGIC_BYTES[i]) {
      throw new FormatError("Invalid preamble: expected SKDC");
    }
  }
  if (encrypted[4] !== WIRE_VERSION_V1) {
    throw new FormatError(
      `Unsupported version: expected 0x${WIRE_VERSION_V1.toString(16)}, got 0x${encrypted[4]!.toString(16)}`,
    );
  }

  const preamble = encrypted.subarray(0, _preambleLength);
  const header = encrypted.subarray(5, _preambleLength) as Uint8Array;
  const rest = encrypted.subarray(_preambleLength);

  const state = sodium.crypto_secretstream_xchacha20poly1305_init_pull(header, key);
  const plaintextChunks: Uint8Array[] = [];
  let position = 0;
  let offset = 0;
  let finalTagged = false;

  while (offset < rest.length) {
    if (finalTagged) throw new FormatError("Trailing bytes after TAG_FINAL");
    if (offset + WIRE_LENGTH_PREFIX_SIZE > rest.length) {
      throw new FormatError("Truncated length prefix before TAG_FINAL");
    }

    const len =
      ((rest[offset]! << 24) |
        (rest[offset + 1]! << 16) |
        (rest[offset + 2]! << 8) |
        rest[offset + 3]!) >>>
      0;
    offset += WIRE_LENGTH_PREFIX_SIZE;

    if (len > _maxRecordBytes) {
      throw new FormatError(`Record too large: ${len} bytes`);
    }
    if (offset + len > rest.length) {
      throw new FormatError("Truncated ciphertext record");
    }

    const record = rest.subarray(offset, offset + len);
    offset += len;

    const recordAdBuf = recordAd(preamble, position, ad);
    const result = sodium.crypto_secretstream_xchacha20poly1305_pull(state, record, recordAdBuf);

    if (result === false || result === null) {
      throw new AuthenticationError("Authentication failed: tampered or corrupted data");
    }

    const { message, tag } = result as { message: Uint8Array; tag: number };

    if (tag === _tagMessage) {
      plaintextChunks.push(message);
      position += message.length;
    } else if (tag === _tagFinal) {
      if (message.length !== 0) {
        throw new FormatError("TAG_FINAL must contain empty message");
      }
      finalTagged = true;
    } else {
      throw new FormatError(`Unexpected tag: ${tag}`);
    }
  }

  if (!finalTagged) throw new FormatError("Missing authenticated TAG_FINAL");

  const plaintext = concat(plaintextChunks);
  return {
    plaintext,
    metadata: { byteLength: BigInt(plaintext.length), preamble },
  };
}
