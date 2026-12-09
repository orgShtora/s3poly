import { getHeaderBytes, getPreambleLength, isSodiumReady } from "./crypto.js";
import { FormatError } from "./types.js";
import {
  WIRE_LENGTH_PREFIX_SIZE,
  WIRE_MAGIC_BYTES,
  WIRE_MAX_RECORD_BYTES,
  WIRE_VERSION_V1,
} from "./wire.js";

// V1 wire framing: the 29-byte preamble ("SKDC" + version + 24-byte
// secretstream header) and length-prefixed secretstream records. Constants
// come from wire.ts so the writer and parser stay in sync.

/** Public copy of the magic bytes. Mutating this copy does not change the
 * magic the parser (readPreamble) or the writer (writePreamble) checks. */
export const PREAMBLE_MAGIC = new Uint8Array(WIRE_MAGIC_BYTES);
export const VERSION_V1 = WIRE_VERSION_V1;
export const LENGTH_PREFIX_SIZE = WIRE_LENGTH_PREFIX_SIZE;
export const MAX_RECORD_BYTES = WIRE_MAX_RECORD_BYTES;

function ensureSodiumReady(): void {
  if (!isSodiumReady()) {
    throw new Error("libsodium is not initialized; call and await initSodium() first");
  }
}

/** Parse the V1 preamble: "SKDC" magic + version byte + the 24-byte
 * secretstream header. Throws FormatError on short data, a bad magic, or an
 * unsupported version. */
export function readPreamble(data: Uint8Array): {
  version: number;
  header: Uint8Array;
  rest: Uint8Array;
} {
  ensureSodiumReady();
  const preambleLength = getPreambleLength();
  if (data.length < preambleLength) {
    throw new FormatError(
      `Insufficient data for preamble: expected at least ${preambleLength}, got ${data.length}`,
    );
  }

  for (let i = 0; i < WIRE_MAGIC_BYTES.length; i++) {
    const expected = WIRE_MAGIC_BYTES[i]!;
    const actual = data[i]!;
    if (actual !== expected) {
      throw new FormatError(
        `Invalid preamble magic at offset ${i}: expected 0x${expected.toString(16)}, got 0x${actual.toString(16)}`,
      );
    }
  }

  const version = data[4]!;
  if (version !== VERSION_V1) {
    throw new FormatError(
      `Unsupported version: expected 0x${VERSION_V1.toString(16)}, got 0x${version.toString(16)}`,
    );
  }

  const header = data.subarray(5, preambleLength);
  const rest = data.subarray(preambleLength);

  return { version, header, rest };
}

/** Build the V1 preamble: "SKDC" + version byte + the given 24-byte
 * secretstream header. Throws FormatError unless the header is exactly
 * headerBytes long. */
export function writePreamble(header: Uint8Array): Uint8Array {
  ensureSodiumReady();
  const headerBytes = getHeaderBytes();
  if (header.length !== headerBytes) {
    throw new FormatError(`Header must be ${headerBytes} bytes, got ${header.length}`);
  }

  const preambleLength = getPreambleLength();
  const preamble = new Uint8Array(preambleLength);
  preamble.set(WIRE_MAGIC_BYTES, 0);
  preamble[4] = VERSION_V1;
  preamble.set(header, 5);
  return preamble;
}

/** Parse one length-prefixed record at offset, or return null when the data
 * ends mid-prefix or mid-record. The length prefix counts ciphertext bytes;
 * the returned nextOffset skips past the whole record. */
export function readRecord(
  data: Uint8Array,
  offset: number,
): { length: number; ciphertext: Uint8Array; nextOffset: number } | null {
  if (!Number.isInteger(offset) || offset < 0 || offset > data.length) {
    throw new FormatError("Record offset must be an integer within the data bounds");
  }

  // Truncated stream, not corrupt data: incomplete prefix reads as "need more".
  if (offset + LENGTH_PREFIX_SIZE > data.length) {
    return null;
  }

  const len0 = data[offset]!;
  const len1 = data[offset + 1]!;
  const len2 = data[offset + 2]!;
  const len3 = data[offset + 3]!;
  const length = ((len0 << 24) | (len1 << 16) | (len2 << 8) | len3) >>> 0;

  // Validate before allocating: an oversized prefix is corrupt or hostile
  // input, so throw instead of reserving the buffer it claims.
  if (length > MAX_RECORD_BYTES) {
    throw new FormatError(`Record too large: ${length} bytes (max ${MAX_RECORD_BYTES})`);
  }

  // Complete prefix, incomplete body: still "need more".
  if (offset + LENGTH_PREFIX_SIZE + length > data.length) {
    return null;
  }

  const ciphertext = data.subarray(
    offset + LENGTH_PREFIX_SIZE,
    offset + LENGTH_PREFIX_SIZE + length,
  );
  return { length, ciphertext, nextOffset: offset + LENGTH_PREFIX_SIZE + length };
}

/** Build the per-record associated data secretstream authenticates:
 * preamble || position (big-endian uint32). Position counts cumulative
 * plaintext bytes and wraps after 2^32, so only the low 32 bits are
 * authenticated; changing this layout changes the wire format. */
export function buildRecordAd(preamble: Uint8Array, position: bigint): Uint8Array {
  ensureSodiumReady();
  const preambleLength = getPreambleLength();
  if (preamble.length !== preambleLength) {
    throw new FormatError(`Preamble must be ${preambleLength} bytes, got ${preamble.length}`);
  }

  const ad = new Uint8Array(preambleLength + LENGTH_PREFIX_SIZE);
  ad.set(preamble, 0);
  ad.set(
    [
      Number((position >> 24n) & 0xffn),
      Number((position >> 16n) & 0xffn),
      Number((position >> 8n) & 0xffn),
      Number(position & 0xffn),
    ],
    preamble.length,
  );
  return ad;
}

/** Frame ciphertext as a record: 4-byte big-endian length prefix followed by
 * the ciphertext. Throws FormatError when the ciphertext exceeds
 * MAX_RECORD_BYTES. */
export function encodeRecord(ciphertext: Uint8Array): Uint8Array {
  if (ciphertext.length > MAX_RECORD_BYTES) {
    throw new FormatError(`Record too large: ${ciphertext.length} bytes (max ${MAX_RECORD_BYTES})`);
  }

  const result = new Uint8Array(LENGTH_PREFIX_SIZE + ciphertext.length);
  result.set(
    [
      (ciphertext.length >>> 24) & 0xff,
      (ciphertext.length >>> 16) & 0xff,
      (ciphertext.length >>> 8) & 0xff,
      ciphertext.length & 0xff,
    ],
    0,
  );
  result.set(ciphertext, LENGTH_PREFIX_SIZE);
  return result;
}
