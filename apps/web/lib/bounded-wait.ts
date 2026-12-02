/**
 * A wait that ends on its own. Screens that talk to the backend use this so a stalled
 * request shows a failure and Retry instead of spinning. A timed-out attempt is closed:
 * a late result cannot write, and Retry starts a newer attempt that can.
 */

/** How long Brain Dump waits for a sort before it asks the person to try again. */
export const BRAIN_DUMP_SORT_DEADLINE_MS = 20_000;

export type Attempt = {
  /** False once a newer attempt has started. */
  isCurrent: () => boolean;
  /** True after the deadline, so this attempt can no longer write. */
  closed: () => boolean;
  /** Closes this attempt. A later commit does nothing. */
  close: () => void;
  /**
   * Runs `write` at most once, and only while this attempt is still the latest and
   * still open. Returns whether the write ran.
   */
  commit: (write: () => void) => boolean;
};

export function createAttemptGate() {
  let current = 0;
  return {
    begin(): Attempt {
      current += 1;
      const id = current;
      let committed = false;
      let closed = false;
      return {
        isCurrent: () => current === id,
        closed: () => closed,
        close() {
          closed = true;
        },
        commit(write) {
          if (closed || current !== id || committed) return false;
          committed = true;
          write();
          return true;
        },
      };
    },
  };
}

/**
 * `onValue` runs only if `work` settles in time and this attempt is still the one that may write.
 * `onTimeout` runs once when `ms` passes first. A result or error after that is ignored.
 */
export function bindBounded<T>(options: {
  attempt: Attempt;
  work: Promise<T>;
  ms: number;
  onValue: (value: T) => void;
  onTimeout: () => void;
  onError: (error: unknown) => void;
}): void {
  const { attempt, work, ms, onValue, onTimeout, onError } = options;
  const timer = setTimeout(() => {
    attempt.close();
    if (!attempt.isCurrent()) return;
    onTimeout();
  }, ms);

  work.then(
    (value) => {
      clearTimeout(timer);
      if (!attempt.isCurrent()) return;
      attempt.commit(() => onValue(value));
    },
    (error: unknown) => {
      clearTimeout(timer);
      if (attempt.closed() || !attempt.isCurrent()) return;
      onError(error);
    }
  );
}
