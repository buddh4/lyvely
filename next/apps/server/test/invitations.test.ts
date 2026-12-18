import { createTestDatabase } from '@lyvely/core/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createApp } from '../src/lyvely';
import { createClient } from './helpers';

const mails: { to: string; text: string }[] = [];
const tokenOf = (email: string) =>
  new URL(mails.findLast((mail) => mail.to === email)!.text.match(/http\S+/)![0]).searchParams.get(
    't'
  )!;
const password = 'correct-horse-battery';

async function startApp(config: import('@lyvely/core/server').LyvelyConfig) {
  const app = await createApp({
    env: { NODE_ENV: 'test' },
    config,
    database: await createTestDatabase(),
    mailTransport: { send: async (mail) => void mails.push(mail) },
  }).start({ port: 0 });
  return { app, baseUrl: `http://127.0.0.1:${app.address.port}` };
}

let server: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  server = await startApp({ auth: { verifyEmail: true } });
});
afterAll(async () => {
  await server?.app.stop();
});

it('joins new users to the workspace they were invited to, without verifying their email again', async () => {
  const alice = await registerVerified('invite-alice');
  const wid = alice.workspace.id;
  await alice.rpc.invitations.send({ wid, emails: ['Invite-Bob@Lyvely.test'], role: 'member' });

  const { rpc: bob } = createClient(server.baseUrl);
  const token = tokenOf('invite-bob@lyvely.test');
  expect(await bob.invitations.byToken({ token })).toMatchObject({
    email: 'invite-bob@lyvely.test',
    wid,
    inviter: { displayName: 'invite-alice' },
    hasAccount: false,
  });

  const { otp } = await bob.auth.register({
    email: 'INVITE-BOB@lyvely.test',
    password,
    displayName: 'Bob',
    inviteToken: token,
  });
  expect(otp).toBeNull();
  expect((await bob.workspaces.mine()).map((w) => w.id)).toContain(wid);
  await expect(bob.invitations.byToken({ token })).rejects.toMatchObject({ code: 'NOT_FOUND' });
});

it('lets existing users accept invitations sent to their email', async () => {
  const alice = await registerVerified('accept-alice');
  const carol = await registerVerified('accept-carol');
  const wid = alice.workspace.id;
  await expect(carol.rpc.invitations.accept({ wid })).rejects.toMatchObject({ code: 'NOT_FOUND' });

  await alice.rpc.invitations.send({
    wid,
    emails: ['accept-carol@lyvely.test'],
    role: 'moderator',
  });
  expect(await carol.rpc.invitations.mine({ wid })).toMatchObject({ hasAccount: true });
  await carol.rpc.invitations.accept({ wid });
  expect(await carol.rpc.workspaces.get({ wid })).toMatchObject({ role: 'moderator' });
});

it('stops members from inviting to workspaces they do not manage', async () => {
  const alice = await registerVerified('forbid-alice');
  const dave = await registerVerified('forbid-dave');
  const wid = alice.workspace.id;
  await alice.rpc.workspaces.setMember({ wid, email: 'forbid-dave@lyvely.test', role: 'member' });
  await expect(dave.rpc.invitations.send({ wid, emails: ['x@lyvely.test'] })).rejects.toMatchObject(
    { code: 'FORBIDDEN' }
  );
});

it('only lets invited emails register in invite mode', async () => {
  const closed = await startApp({ registrationMode: 'invite' });
  try {
    const { rpc } = createClient(closed.baseUrl);
    const input = { email: 'uninvited@lyvely.test', password, displayName: 'No' };
    await expect(rpc.auth.register(input)).rejects.toMatchObject({
      data: { reason: 'registration_closed' },
    });
    await expect(rpc.auth.register({ ...input, inviteToken: 'not.valid' })).rejects.toMatchObject({
      data: { reason: 'registration_closed' },
    });
  } finally {
    await closed.app.stop();
  }
});

async function registerVerified(name: string) {
  const email = `${name}@lyvely.test`;
  const { rpc } = createClient(server.baseUrl);
  await rpc.auth.register({ email, password, displayName: name });
  const code = mails.findLast((mail) => mail.to === email)!.text.match(/\d{6}/)![0];
  await rpc.auth.verifyEmail({ email, code });
  const [workspace] = await rpc.workspaces.mine();
  return { rpc, workspace: workspace! };
}
