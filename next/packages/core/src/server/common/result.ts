/**
 * Outcome of a service call that can fail for expected reasons, e.g. an email that is already registered.
 * Unexpected failures still throw.
 */
export type Result<T, TReason extends string> =
  { ok: true; value: T } | { ok: false; reason: TReason };

export function ok<T>(value: T): { ok: true; value: T } {
  return { ok: true, value };
}

export function fail<TReason extends string>(reason: TReason): { ok: false; reason: TReason } {
  return { ok: false, reason };
}
