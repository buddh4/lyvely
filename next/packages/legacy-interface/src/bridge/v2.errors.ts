import { ORPCError } from '@orpc/client';
import {
  ConflictException,
  DocumentNotFoundException,
  FieldValidationException,
  ForbiddenServiceException,
  NetworkException,
  RateLimitException,
  ServiceException,
  UnauthorizedServiceException,
  UniqueConstraintException,
} from '../exceptions';

interface InputIssue {
  path?: PropertyKey[];
  message: string;
}

/** Translates errors of v2 calls into the exceptions v1 stores, guards and forms check for. */
export function toServiceException(error: unknown): unknown {
  // `fetch` rejects with a TypeError if it gets no response.
  if (error instanceof TypeError) return new NetworkException();
  if (!(error instanceof ORPCError)) return error;

  const { code, data, message, status } = error;
  if (data?.reason === 'email_taken') return new UniqueConstraintException('email', message);
  if (Array.isArray(data?.issues)) {
    return new FieldValidationException(
      data.issues.map((issue: InputIssue) => ({
        property: issue.path?.join('.') ?? '',
        errors: [issue.message],
      })),
      message
    );
  }

  switch (code) {
    case 'UNAUTHORIZED':
      return new UnauthorizedServiceException(data, message);
    case 'FORBIDDEN':
      return new ForbiddenServiceException(data, message);
    case 'NOT_FOUND':
      return new DocumentNotFoundException(data, message);
    case 'CONFLICT':
      return new ConflictException(data, message);
    case 'TOO_MANY_REQUESTS':
      return new RateLimitException(data, undefined, message);
    default: {
      const exception = new ServiceException(data, message);
      exception.status = status;
      return exception;
    }
  }
}

/** Client interceptor that applies `toServiceException` to every failed call. */
export async function translateErrors<T>({ next }: { next: () => Promise<T> }): Promise<T> {
  try {
    return await next();
  } catch (error) {
    throw toServiceException(error);
  }
}
