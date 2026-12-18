import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import type { Server } from './server';

export const password = 'correct-horse-battery';
export const newEmail = () => `${randomUUID()}@lyvely.test`;

export function mailLink(server: Server, email: string) {
  const link = server
    .messages(email)
    .at(-1)
    ?.text.match(/http\S+/)?.[0];
  if (!link || new URL(link).origin !== server.origin) {
    throw new Error('Expected a local link in the latest mail');
  }
  return link;
}

export function codeFor(server: Server, email: string) {
  const code = server
    .messages(email)
    .at(-1)
    ?.text.match(/\b\d{6}\b/)?.[0];
  if (!code) throw new Error('Expected a verification code in the latest mail');
  return code;
}

export async function createUser(server: Server, email = newEmail()) {
  const rpc = server.client();
  const user = await rpc.auth.register({ email, password, displayName: 'Alex' });
  if (user.otp) {
    await rpc.auth.verifyEmail({ email, code: codeFor(server, email) });
  }
  return { email, rpc, uid: user.id };
}

export async function login(page: Page, email: string, secret = password) {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(email);
  await page.getByTestId('btn-to-password').click();
  await page.getByTestId('login-password').fill(secret);
  await page.getByTestId('btn-login').click();
}

export async function expectSignedIn(page: Page) {
  await expect(page.getByTestId('btn-account-drawer')).toBeVisible();
}

export async function expectSignedOut(page: Page) {
  await expect(page).toHaveURL('/login');
  await expect(page.getByTestId('login-email')).toBeVisible();
}

export async function register(page: Page, email: string, repeat = password) {
  await page.getByTestId('user-registration-displayname').fill('Alex');
  await page.getByTestId('user-registration-email').fill(email);
  await page.getByTestId('user-registration-password').fill(password);
  await page.getByTestId('user-registration-passwordrepeat').fill(repeat);
  await page.getByTestId('btn-submit').click();
}
