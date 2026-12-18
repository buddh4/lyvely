import { once } from 'node:events';
import { createTestDatabase } from '@lyvely/core/testing';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { createApp } from '../src/lyvely';
import { accountStatusWithCookie, connectWs, createClient, openSync, withTimeout } from './helpers';

const mails: { to: string; text: string }[] = [];
const codeOf = (email: string) =>
  mails.findLast((mail) => mail.to === email)?.text.match(/\d{6}/)?.[0] ?? '';
const password = 'correct-horse-battery';
const adminEmail = 'reset-admin@lyvely.test';

function resetTokenOf(email: string) {
  const mail = mails.findLast((mail) => mail.to === email)!;
  return new URL(mail.text.match(/http\S+/)![0]).searchParams.get('t')!;
}

let app: Awaited<ReturnType<ReturnType<typeof createApp>['start']>>;
let baseUrl: string;

beforeAll(async () => {
  app = await createApp({
    env: { NODE_ENV: 'test' },
    config: { auth: { verifyEmail: true }, admins: [adminEmail] },
    database: await createTestDatabase(),
    mailTransport: { send: async (mail) => void mails.push(mail) },
  }).start({ port: 0 });
  baseUrl = `http://127.0.0.1:${app.address.port}`;
});
afterAll(async () => {
  await app?.stop();
});

it('signs users in only after they verified their email', async () => {
  const { rpc } = createClient(baseUrl);
  const email = 'verify@lyvely.test';
  const { otp } = await rpc.auth.register({ email, password, displayName: 'Verify' });
  expect(otp).toMatchObject({ maxAttempts: 4 });
  expect(await rpc.auth.me()).toBeNull();
  await expect(rpc.auth.login({ email, password })).rejects.toMatchObject({
    data: { reason: 'email_not_verified' },
  });

  await rpc.auth.verifyEmail({ email, code: codeOf(email) });
  expect(await rpc.auth.me()).toMatchObject({ email });
  await expect(rpc.auth.login({ email, password })).resolves.toMatchObject({ email });
});

it('preserves the current session until a new account is successfully verified', async () => {
  const { rpc, jar } = createClient(baseUrl);
  const original = 'original@lyvely.test';
  await rpc.auth.register({ email: original, password, displayName: 'Original' });
  await rpc.auth.verifyEmail({ email: original, code: codeOf(original) });
  const previous = jar.header();

  const email = 'pending@lyvely.test';
  await rpc.auth.register({ email, password, displayName: 'Pending' });
  expect(await rpc.auth.me()).toMatchObject({ email: original });
  const code = codeOf(email);
  const wrong = code === '000000' ? '000001' : '000000';
  await expect(rpc.auth.verifyEmail({ email, code: wrong })).rejects.toMatchObject({
    code: 'UNAUTHORIZED',
  });
  expect(jar.header()).toBe(previous);
  expect(await rpc.auth.me()).toMatchObject({ email: original });

  await rpc.auth.verifyEmail({ email, code });
  expect(await accountStatusWithCookie(baseUrl, previous)).toBe(401);
  expect(await rpc.auth.me()).toMatchObject({ email });
});

it('rejects wrong codes and uses a code up after too many attempts', async () => {
  const { rpc } = createClient(baseUrl);
  const email = 'attempts@lyvely.test';
  await rpc.auth.register({ email, password, displayName: 'Attempts' });
  const code = codeOf(email);
  const wrong = code === '000000' ? '000001' : '000000';

  for (let i = 0; i < 4; i++) {
    await expect(rpc.auth.verifyEmail({ email, code: wrong })).rejects.toMatchObject({
      data: { reason: 'invalid_code' },
    });
  }
  await expect(rpc.auth.verifyEmail({ email, code })).rejects.toMatchObject({
    data: { reason: 'invalid_code' },
  });
});

it('keeps the original resend deadline after a failed verification attempt', async () => {
  const { rpc } = createClient(baseUrl);
  const email = 'resend-deadline@lyvely.test';
  const start = Date.now();
  vi.useFakeTimers({ toFake: ['Date'], now: start });
  try {
    const { otp } = await rpc.auth.register({ email, password, displayName: 'Deadline' });
    expect(otp?.issuedAt).toEqual(new Date(start));
    const sent = mails.length;
    const wrong = codeOf(email) === '000000' ? '000001' : '000000';
    vi.setSystemTime(start + 29_999);
    await expect(rpc.auth.verifyEmail({ email, code: wrong })).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    });
    expect(await rpc.auth.resendVerification({ email })).toEqual(otp);
    expect(mails).toHaveLength(sent);

    vi.setSystemTime(start + 30_000);
    const replacement = await rpc.auth.resendVerification({ email });
    expect(replacement.issuedAt).toEqual(new Date(start + 30_000));
    expect(await rpc.auth.resendVerification({ email })).toEqual(replacement);
    expect(mails).toHaveLength(sent + 1);
  } finally {
    vi.useRealTimers();
  }
});

it('limits resends and answers the same for unknown emails', async () => {
  const { rpc } = createClient(baseUrl);
  const email = 'resend@lyvely.test';
  await rpc.auth.register({ email, password, displayName: 'Resend' });
  const sent = mails.length;

  await rpc.auth.resendVerification({ email });
  await expect(rpc.auth.resendVerification({ email: 'nobody@lyvely.test' })).resolves.toMatchObject(
    { maxAttempts: 4 }
  );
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
  } finally {
    await failing.stop();
  }
});

it('resets a password with the mailed link, once', async () => {
  const { rpc, jar } = createClient(baseUrl);
  const email = 'reset@lyvely.test';
  await rpc.auth.register({ email, password, displayName: 'Reset' });
  await rpc.auth.verifyEmail({ email, code: codeOf(email) });

  const other = createClient(baseUrl);
  await other.rpc.auth.login({ email, password });
  const socket = await connectWs(baseUrl, { cookie: other.jar.header() });
  await openSync(socket.rpc);
  const closed = once(socket.ws, 'close');
  await rpc.auth.sendPasswordReset({ email });
  const token = resetTokenOf(email);
  await rpc.auth.resetPassword({ token, password: 'a-new-password' });
  expect(jar.header()).toBe('');
  await withTimeout(closed, 3000);
  expect(await rpc.auth.me()).toBeNull();
  expect(await other.rpc.auth.me()).toBeNull();

  await expect(rpc.auth.login({ email, password })).rejects.toMatchObject({
    data: { reason: 'invalid_credentials' },
  });
  await expect(rpc.auth.login({ email, password: 'a-new-password' })).resolves.toMatchObject({
    email,
  });
  await expect(
    rpc.auth.resetPassword({ token, password: 'another-password' })
  ).rejects.toMatchObject({
    data: { reason: 'invalid_token' },
  });
});

it('consumes a reset link used while disabled without changing the password or verifying the email', async () => {
  const admin = createClient(baseUrl);
  await admin.rpc.auth.register({ email: adminEmail, password, displayName: 'Admin' });
  await admin.rpc.auth.verifyEmail({ email: adminEmail, code: codeOf(adminEmail) });

  const { rpc } = createClient(baseUrl);
  const email = 'disabled-reset@lyvely.test';
  const { id } = await rpc.auth.register({ email, password, displayName: 'Disabled' });
  const code = codeOf(email);
  await rpc.auth.sendPasswordReset({ email });
  const input = { token: resetTokenOf(email), password: 'a-new-password' };
  await admin.rpc.users.setDisabled({ uid: id, disabled: true });
  await expect(rpc.auth.resetPassword(input)).rejects.toMatchObject({
    data: { reason: 'invalid_token' },
  });

  const user = await admin.rpc.users.setDisabled({ uid: id, disabled: false });
  expect(user.emailVerified).toBe(false);
  await expect(rpc.auth.resetPassword(input)).rejects.toMatchObject({
    data: { reason: 'invalid_token' },
  });
  await rpc.auth.verifyEmail({ email, code });
  await expect(rpc.auth.login({ email, password })).resolves.toMatchObject({ id });
});

it('keeps the signed-in session when resetting a different account', async () => {
  const { rpc, jar } = createClient(baseUrl);
  const email = 'reset-owner@lyvely.test';
  await rpc.auth.register({ email, password, displayName: 'Owner' });
  await rpc.auth.verifyEmail({ email, code: codeOf(email) });
  const cookie = jar.header();

  const other = createClient(baseUrl);
  const target = 'reset-target@lyvely.test';
  await other.rpc.auth.register({ email: target, password, displayName: 'Target' });
  await other.rpc.auth.sendPasswordReset({ email: target });
  await rpc.auth.resetPassword({ token: resetTokenOf(target), password: 'a-new-password' });
  expect(jar.header()).toBe(cookie);
  expect(await rpc.auth.me()).toMatchObject({ email });
});

it('accepts reset requests for unknown emails and rejects malformed links', async () => {
  const { rpc } = createClient(baseUrl);
  const sent = mails.length;
  await expect(
    rpc.auth.sendPasswordReset({ email: 'nobody@lyvely.test' })
  ).resolves.toBeUndefined();
  expect(mails.length).toBe(sent);
  await expect(
    rpc.auth.resetPassword({ token: 'nonsense', password: 'a-new-password' })
  ).rejects.toMatchObject({
    data: { reason: 'invalid_token' },
  });
});
