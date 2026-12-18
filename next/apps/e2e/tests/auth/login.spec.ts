import { expect } from '@playwright/test';
import { test } from '../../fixtures/server';
import { createUser, expectSignedIn, expectSignedOut, login, password } from '../../fixtures/auth';

test('protected pages require login', async ({ page }) => {
  await page.goto('/');
  await expectSignedOut(page);
});

test('email login survives a reload', async ({ page, server }) => {
  const { email } = await createUser(server);
  await login(page, email.toUpperCase());
  await expectSignedIn(page);
  await page.reload();
  await expectSignedIn(page);
});

test('incorrect password shows an error and allows retry with Enter', async ({ page, server }) => {
  const { email } = await createUser(server);
  await login(page, email, 'wrong-password');
  await expect(page.getByText(/invalid username\/email or password/i)).toBeVisible();
  const field = page.getByTestId('login-password');
  await field.fill(password);
  await field.press('Enter');
  await expectSignedIn(page);
});

test('signed-in users skip login and registration', async ({ page, server }) => {
  const { email } = await createUser(server);
  await login(page, email);
  await expectSignedIn(page);
  for (const route of ['/login', '/sign-up']) {
    await page.goto(route);
    await expectSignedIn(page);
    await expect(page).not.toHaveURL(route);
  }
});
