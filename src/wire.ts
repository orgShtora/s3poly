// Single source of truth for the V1 wire format. crypto.ts and format.ts
// import these constants, so a change here moves the writer and the parser
// together.

/** "SKDC" magic that identifies the preamble of every V1 blob. */
export const WIRE_MAGIC_BYTES = [0x53, 0x4b, 0x44, 0x43] as const;

/** The only format version this package reads and writes. */
export const WIRE_VERSION_V1 = 0x01;

/** Bytes in the big-endian length prefix that precedes each record. */
export const WIRE_LENGTH_PREFIX_SIZE = 4;

/** Upper bound on a single record's ciphertext, in bytes. Plaintext chunks
 * must stay at or below this value minus the secretstream authentication
 * overhead (getAbytes), because the prefix counts ciphertext, not plaintext. */
export const WIRE_MAX_RECORD_BYTES = 1024 * 1024;
