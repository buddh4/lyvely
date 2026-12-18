import { ORPCError } from '@orpc/client';

/** Whether a call failed with an error the server sent, optionally with the given code, e.g. `UNAUTHORIZED`. */
export function isRpcError(error: unknown, code?: string): error is ORPCError<string, any> {
  return error instanceof ORPCError && (!code || error.code === code);
}

/** The failure reason a procedure sent along, e.g. `email_not_verified`. */
export function getErrorReason(error: unknown): string | undefined {
  return isRpcError(error) ? error.data?.reason : undefined;
}

/** `fetch` rejects with a TypeError if it gets no response. */
export function isNetworkError(error: unknown): boolean {
  return error instanceof TypeError;
}

/** Field errors of rejected input by property path, e.g. `{ 'config.max': ['Too big'] }`. */
export function getFieldErrors(error: unknown): Record<string, string[]> | undefined {
  if (!isRpcError(error) || !Array.isArray(error.data?.issues)) return undefined;
  const fields: Record<string, string[]> = {};
  for (const { path, message } of error.data.issues as Array<{
    path?: PropertyKey[];
    message: string;
  }>) {
    (fields[path?.join('.') ?? ''] ??= []).push(message);
  }
  return fields;
}
