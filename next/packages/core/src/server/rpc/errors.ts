import type { CommonORPCErrorCode } from '@orpc/client';
import { ORPCError } from '@orpc/server';
import type { Result } from '../common/result';

/** How each failure reason of a service reaches the client. */
export type FailureErrors<TReason extends string> = Record<
  TReason,
  { code: CommonORPCErrorCode; message: string }
>;

/**
 * Returns the value of a successful result, or throws the error mapped to its failure reason. The reason is passed
 * on as `error.data.reason`, so clients can react to it.
 *
 * `errors` must cover every reason, so a reason added to a service fails to compile until each caller maps it.
 */
export function unwrapOrThrow<T, TReason extends string>(
  result: Result<T, TReason>,
  errors: FailureErrors<TReason>
): T {
  if (result.ok) return result.value;
  const { code, message } = errors[result.reason];
  throw new ORPCError(code, { message, data: { reason: result.reason } });
}
