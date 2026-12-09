import { AbortError } from "./types.js";

/**
 * Pull the next item from an async iterator, rejecting with AbortError if
 * the signal fires first. Without a signal this is a plain next() call; an
 * already-aborted signal rejects without touching the iterator.
 *
 * The caller owns iterator cleanup: aborting here does not call
 * iterator.return(), so producers must be closed explicitly.
 */
export async function nextWithSignal<T>(
  iterator: AsyncIterator<T>,
  signal?: AbortSignal,
): Promise<IteratorResult<T>> {
  if (!signal) return await iterator.next();
  if (signal.aborted) throw new AbortError();

  let onAbort = () => {};
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => {
      reject(new AbortError());
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });

  try {
    return await Promise.race([iterator.next(), aborted]);
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}
