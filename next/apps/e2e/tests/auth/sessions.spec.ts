import { adminEmail, test } from '../../fixtures/server';
import { createUser, expectSignedIn, expectSignedOut, login } from '../../fixtures/auth';

test('drawer logout signs out other tabs on reload and survives a reload', async ({
  page,
  context,
  server,
}) => {
  const { email } = await createUser(server);
  await login(page, email);
  await expectSignedIn(page);
  const tab = await context.newPage();
  await tab.goto('/');
  await expectSignedIn(tab);
  await page.getByTestId('btn-account-drawer').click();
  await page.getByTestId('account-logout').click();
  await expectSignedOut(page);
  await tab.reload();
  await expectSignedOut(tab);
  await page.reload();
  await expectSignedOut(page);
});

test('the logout route preserves the session on another device', async ({
  page,
  browser,
  server,
}) => {
  const { email } = await createUser(server);
  const other = await browser.newPage();
  await login(page, email);
  await expectSignedIn(page);
  await login(other, email);
  await expectSignedIn(other);
  await page.goto('/logout');
  await expectSignedOut(page);
  await other.reload();
  await expectSignedIn(other);
});

test('a disabled account loses access on reload', async ({ page, server }) => {
  const admin = await createUser(server, adminEmail);
  const { email, uid } = await createUser(server);
  await login(page, email);
  await expectSignedIn(page);
  await admin.rpc.users.setDisabled({ uid, disabled: true });
  await page.reload();
  await expectSignedOut(page);
});

test('a stale local sign-in without a cookie returns to login', async ({
  page,
  context,
  server,
}) => {
  const { email } = await createUser(server);
  await login(page, email);
  await expectSignedIn(page);
  await context.clearCookies();
  await page.reload();
  await expectSignedOut(page);
  await page.reload();
  await expectSignedOut(page);
});
