import { expect } from '@playwright/test';
import { test } from '../../fixtures/server';
import { createUser, expectSignedIn, newEmail, register } from '../../fixtures/auth';

test('public registration signs in immediately without verification', async ({ page, server }) => {
  const email = newEmail();
  await page.goto('/sign-up');
  await register(page, email);
  await expectSignedIn(page);
  expect(server.messages(email)).toHaveLength(0);
});

test('registration rejects mismatched passwords', async ({ page }) => {
  await page.goto('/sign-up');
  await register(page, newEmail(), 'another-password');
  await expect(
    page.getByRole('listitem').filter({ hasText: 'Passwords do not match' })
  ).toBeVisible();
});

test('registration reports an existing email', async ({ page, server }) => {
  const { email } = await createUser(server);
  await page.goto('/sign-up');
  await register(page, email);
  await expect(
    page.getByRole('listitem').filter({ hasText: 'Email is already taken' })
  ).toBeVisible();
});
