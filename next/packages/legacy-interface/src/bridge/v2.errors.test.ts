import 'reflect-metadata';
import { ORPCError } from '@orpc/client';
import { describe, expect, it } from 'vitest';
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
import { toServiceException, translateErrors } from './v2.errors';

describe('toServiceException', () => {
  it.each([
    ['UNAUTHORIZED', UnauthorizedServiceException, 401],
    ['FORBIDDEN', ForbiddenServiceException, 403],
    ['NOT_FOUND', DocumentNotFoundException, 404],
    ['CONFLICT', ConflictException, 409],
    ['TOO_MANY_REQUESTS', RateLimitException, 429],
  ])('maps %s', (code, type, status) => {
    const result = toServiceException(
      new ORPCError(code, { message: 'Nope', data: { reason: 'some_reason' } })
    );
    expect(result).toBeInstanceOf(type);
    expect(result).toMatchObject({ status, message: 'Nope', data: { reason: 'some_reason' } });
  });

  it('keeps the status of other errors', () => {
    const result = toServiceException(new ORPCError('INTERNAL_SERVER_ERROR'));
    expect(result).toBeInstanceOf(ServiceException);
    expect(result).toMatchObject({ status: 500 });
  });

  it('maps input issues to field errors', () => {
    const issues = [
      { path: ['email'], message: 'Invalid email' },
      { path: ['tags', 0], message: 'Too long' },
    ];
    const result = toServiceException(
      new ORPCError('BAD_REQUEST', { data: { issues } })
    ) as FieldValidationException;
    expect(result).toBeInstanceOf(FieldValidationException);
    expect(result.getFields()).toEqual([
      { property: 'email', errors: ['Invalid email'] },
      { property: 'tags.0', errors: ['Too long'] },
    ]);
  });

  it('maps a taken email to a unique error on the email field', () => {
    const error = new ORPCError('CONFLICT', { data: { reason: 'email_taken' } });
    const result = toServiceException(error) as UniqueConstraintException;
    expect(result).toBeInstanceOf(UniqueConstraintException);
    expect(result.getFields()).toEqual([{ property: 'email', errors: ['unique'] }]);
  });

  it('maps a failed fetch to a network exception', () => {
    expect(toServiceException(new TypeError('Failed to fetch'))).toBeInstanceOf(NetworkException);
  });

  it('leaves other errors alone', () => {
    const error = new Error('Bug');
    expect(toServiceException(error)).toBe(error);
  });
});

describe('translateErrors', () => {
  it('passes results through', async () => {
    await expect(translateErrors({ next: async () => 'ok' })).resolves.toBe('ok');
  });

  it('rejects with the translated error', async () => {
    const next = () => Promise.reject(new ORPCError('UNAUTHORIZED'));
    await expect(translateErrors({ next })).rejects.toBeInstanceOf(UnauthorizedServiceException);
  });
});
