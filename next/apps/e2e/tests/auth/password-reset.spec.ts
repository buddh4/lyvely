import { expect, type Page } from '@playwright/test';
import { test } from '../../fixtures/server';
import { createUser, expectSignedIn, expectSignedOut, login, mailLink } from '../../fixtures/auth';

const replacement = 'new-correct-horse-battery';

async function reset(page: Page, url: string) {
  await page.goto(url);
  await page.getByTestId('reset-password-password').fill(replacement);
  await page.getByTestId('reset-password-passwordrepeat').fill(replacement);
  await page.getByTestId('btn-submit').click();
}

test('forgot password sends a usable link and allows login with the new password', async ({
  page,
  server,
}) => {
  const { email } = await createUser(server);
  await page.goto('/login');
  await page.getByTestId('login-email').fill(email);
  await page.getByTestId('btn-to-password').click();
  await page.getByTestId('reset-password').click();
  await expect(page.getByTestId('send-mail-email')).toHaveValue(email);
  await page.getByRole('button', { name: 'Send password reset email' }).click();
  await expect(page.getByText(/check your email for a link/i)).toBeVisible();
  await reset(page, mailLink(server, email));
  await expectSignedOut(page);
  await login(page, email, replacement);
  await expectSignedIn(page);
});

test('a reset link cannot be used twice', async ({ page, server }) => {
  const { email } = await createUser(server);
  await server.client().auth.sendPasswordReset({ email });
  const url = mailLink(server, email);
  await reset(page, url);
  await expectSignedOut(page);
  await reset(page, url);
  await expect(page.getByText(/link is invalid or has expired/i)).toBeVisible();
});

test('password reset invalidates a signed-in browser', async ({ page, browser, server }) => {
  const { email } = await createUser(server);
  await login(page, email);
  await expectSignedIn(page);
  await server.client().auth.sendPasswordReset({ email });
  const other = await browser.newPage();
  await reset(other, mailLink(server, email));
  await expectSignedOut(other);
  await page.reload();
  await expectSignedOut(page);
});
