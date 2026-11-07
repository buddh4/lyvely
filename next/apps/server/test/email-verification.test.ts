import { createTestDatabase } from '@lyvely/core/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createApp } from '../src/lyvely';
import { createClient } from './helpers';

const mails: { to: string; text: string }[] = [];
const codeOf = (email: string) => mails.findLast((mail) => mail.to === email)?.text.match(/\d{6}/)?.[0] ?? '';
const password = 'correct-horse-battery';

let app: Awaited<ReturnType<ReturnType<typeof createApp>['start']>>;
let baseUrl: string;

beforeAll(async () => {
  app = await createApp({
    env: { NODE_ENV: 'test' },
    config: { auth: { verifyEmail: true } },
    database: await createTestDatabase(),
    mailTransport: { send: async (mail) => void mails.push(mail) },
  }).start({ port: 0 });
  baseUrl = `http://127.0.0.1:${app.address.port}`;
});
afterAll(async () => { await app?.stop(); });

it('signs users in only after they verified their email', async () => {
  const { rpc } = createClient(baseUrl);
  const email = 'verify@lyvely.test';
  const { otp } = await rpc.auth.register({ email, password, displayName: 'Verify' });
  expect(otp).toMatchObject({ maxAttempts: 4 });
  expect(await rpc.auth.me()).toBeNull();
  await expect(rpc.auth.login({ email, password })).rejects.toMatchObject({ data: { reason: 'email_not_verified' } });

  await rpc.auth.verifyEmail({ email, code: codeOf(email) });
  expect(await rpc.auth.me()).toMatchObject({ email });
  await expect(rpc.auth.login({ email, password })).resolves.toMatchObject({ email });
});

it('rejects wrong codes and uses a code up after too many attempts', async () => {
  const { rpc } = createClient(baseUrl);
  const email = 'attempts@lyvely.test';
  await rpc.auth.register({ email, password, displayName: 'Attempts' });
  const code = codeOf(email);
  const wrong = code === '000000' ? '000001' : '000000';

  for (let i = 0; i < 4; i++) {
    await expect(rpc.auth.verifyEmail({ email, code: wrong })).rejects.toMatchObject({ data: { reason: 'invalid_code' } });
  }
  await expect(rpc.auth.verifyEmail({ email, code })).rejects.toMatchObject({ data: { reason: 'invalid_code' } });
});

it('limits resends and answers the same for unknown emails', async () => {
  const { rpc } = createClient(baseUrl);
  const email = 'resend@lyvely.test';
  await rpc.auth.register({ email, password, displayName: 'Resend' });
  const sent = mails.length;

  await rpc.auth.resendVerification({ email });
  await expect(rpc.auth.resendVerification({ email: 'nobody@lyvely.test' })).resolves.toMatchObject({ maxAttempts: 4 });
  expect(mails.length).toBe(sent);
});

it('does not keep a registration whose mail failed', async () => {
  const failing = await createApp({
    env: { NODE_ENV: 'test' },
    config: { auth: { verifyEmail: true } },
    database: await createTestDatabase(),
    mailTransport: { send: () => Promise.reject(new Error('SMTP down')) },
  }).start({ port: 0 });
  const { rpc } = createClient(`http://127.0.0.1:${failing.address.port}`);
  const input = { email: 'failed@lyvely.test', password, displayName: 'Failed' };
  try {
    await expect(rpc.auth.register(input)).rejects.toMatchObject({ code: 'INTERNAL_SERVER_ERROR' });
    await expect(rpc.auth.register(input)).rejects.toMatchObject({ code: 'INTERNAL_SERVER_ERROR' });
  } finally { await failing.stop(); }
});

it('resets a password with the mailed link, once', async () => {
  const { rpc } = createClient(baseUrl);
  const email = 'reset@lyvely.test';
  await rpc.auth.register({ email, password, displayName: 'Reset' });
  await rpc.auth.verifyEmail({ email, code: codeOf(email) });

  await rpc.auth.sendPasswordReset({ email });
  const token = new URL(mails.findLast((mail) => mail.to === email)!.text.match(/http\S+/)![0]).searchParams.get('t')!;
  await rpc.auth.resetPassword({ token, password: 'a-new-password' });

  await expect(rpc.auth.login({ email, password })).rejects.toMatchObject({ data: { reason: 'invalid_credentials' } });
  await expect(rpc.auth.login({ email, password: 'a-new-password' })).resolves.toMatchObject({ email });
  await expect(rpc.auth.resetPassword({ token, password: 'another-password' })).rejects.toMatchObject({
    data: { reason: 'invalid_token' },
  });
});

it('accepts reset requests for unknown emails and rejects malformed links', async () => {
  const { rpc } = createClient(baseUrl);
  const sent = mails.length;
  await expect(rpc.auth.sendPasswordReset({ email: 'nobody@lyvely.test' })).resolves.toBeUndefined();
  expect(mails.length).toBe(sent);
  await expect(rpc.auth.resetPassword({ token: 'nonsense', password: 'a-new-password' })).rejects.toMatchObject({
    data: { reason: 'invalid_token' },
  });
});
