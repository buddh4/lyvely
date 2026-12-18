import { expect, type Page } from '@playwright/test';
import { test } from '../../fixtures/server';
import {
  codeFor,
  createUser,
  expectSignedIn,
  login,
  mailLink,
  newEmail,
  password,
  register,
} from '../../fixtures/auth';

test.use({ verifyEmail: true });

async function submitCode(page: Page, code: string) {
  for (const [i, digit] of [...code].entries()) {
    await page.getByTestId(`otp-${i}`).fill(digit);
  }
  await page.getByTestId('btn-submit').click();
}

test('registration requires the mailed code and allows correcting a wrong code', async ({
  page,
  server,
}) => {
  const email = newEmail();
  await page.goto('/sign-up');
  await register(page, email);
  await expect(page).toHaveURL('/verify-email');
  const code = codeFor(server, email);
  await submitCode(page, code === '000000' ? '000001' : '000000');
  await expect(page.getByText(/verification code is invalid/i)).toBeVisible();
  await submitCode(page, code);
  await expectSignedIn(page);
});

test('login resumes interrupted verification', async ({ page, server }) => {
  const email = newEmail();
  await server.client().auth.register({ email, password, displayName: 'Alex' });
  await login(page, email);
  await expect(page).toHaveURL('/verify-email');
  await expect(page.getByText(email)).toBeVisible();
  await submitCode(page, codeFor(server, email));
  await expectSignedIn(page);
});

test('resending during cooldown keeps the original code valid', async ({ page, server }) => {
  const email = newEmail();
  await page.goto('/sign-up');
  await register(page, email);
  await expect(page).toHaveURL('/verify-email');
  const code = codeFor(server, email);
  const resend = page.waitForResponse('**/rpc/auth/resendVerification');
  await page.getByTestId('btn-resend').click();
  expect((await resend).ok()).toBe(true);
  expect(server.messages(email)).toHaveLength(1);
  await submitCode(page, code);
  await expectSignedIn(page);
});

test('a workspace invitation verifies the email and grants membership', async ({
  page,
  server,
}) => {
  const { rpc } = await createUser(server);
  const [workspace] = await rpc.workspaces.mine();
  const email = newEmail();
  await rpc.invitations.send({ wid: workspace!.id, emails: [email], role: 'member' });
  await page.goto(mailLink(server, email));
  await page.getByRole('button', { name: 'Create new account' }).click();
  await expect(page.getByTestId('user-registration-email')).toHaveValue(email);
  await register(page, email);
  await expectSignedIn(page);
  expect(server.messages(email)).toHaveLength(1);
  const member = server.client();
  await member.auth.login({ email, password });
  expect(await member.workspaces.get({ wid: workspace!.id })).toMatchObject({ role: 'member' });
});
