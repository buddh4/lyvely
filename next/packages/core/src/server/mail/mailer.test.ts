import { expect, it, vi } from 'vitest';
import { Mailer } from './mailer';

const message = { to: 'alice@lyvely.test', subject: 'Hello', text: 'Hi' };

it('sends through the given transport with the configured sender', async () => {
  const send = vi.fn(async () => {});
  await new Mailer({ from: 'Lyvely <noreply@lyvely.test>' }, { send }).send(message);
  expect(send).toHaveBeenCalledWith({ ...message, from: 'Lyvely <noreply@lyvely.test>' });
});

it('fails without a transport', async () => {
  await expect(new Mailer({ from: 'a@lyvely.test' }).send(message)).rejects.toThrow(
    'LYVELY_SMTP_URL'
  );
});

it('prints mails with the console transport', async () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  await new Mailer({ from: 'a@lyvely.test', url: 'console' }).send(message);
  expect(log).toHaveBeenCalledWith(expect.stringContaining('alice@lyvely.test'));
  log.mockRestore();
});
