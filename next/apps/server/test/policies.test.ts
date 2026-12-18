import { createHttpClient } from '@lyvely/core/client';
import {
  authedProcedure,
  contentProcedure,
  ContentWritePolicy,
  createLyvelyServer,
  definePolicy,
  defineModule,
  overridePolicy,
  requirePolicy,
  type SessionContext,
} from '@lyvely/core/server';
import { createTestDatabase } from '@lyvely/core/testing';
import { messagesModule } from '@lyvely/messages/server';
import { MessageType } from '@lyvely/messages/shared';
import { afterAll, expect, it } from 'vitest';
import { createCookieJar } from './helpers';

/** Only for users whose display name starts with `vip`. */
const VipPolicy = definePolicy<SessionContext>(
  'test.vip',
  (context) => !!context.user?.displayName.startsWith('vip')
);

const testModule = defineModule({
  id: 'test',
  policies: [VipPolicy],
  router: {
    lounge: authedProcedure.use(requirePolicy(VipPolicy)).handler(() => 'welcome'),
    pin: contentProcedure(MessageType, 'read', {})
      .use(requirePolicy(ContentWritePolicy))
      .handler(({ context }) => context.content.id),
  },
});

const servers: Awaited<ReturnType<ReturnType<typeof createLyvelyServer>['start']>>[] = [];
afterAll(async () => {
  await Promise.all(servers.map((server) => server.stop()));
});

async function start(policies = [] as ReturnType<typeof overridePolicy>[]) {
  const server = await createLyvelyServer({
    modules: [messagesModule, testModule],
    env: { NODE_ENV: 'test' },
    database: await createTestDatabase(),
    policies,
  }).start({ port: 0 });
  servers.push(server);
  return `http://127.0.0.1:${server.address.port}`;
}

type TestRouter = ReturnType<
  typeof createLyvelyServer<[typeof messagesModule, typeof testModule]>
>['router'];

async function signUpTo(baseUrl: string, name: string) {
  const jar = createCookieJar();
  const rpc = createHttpClient<TestRouter>({ url: `${baseUrl}/rpc`, fetch: jar.fetch });
  await rpc.auth.register({
    email: `${name}@lyvely.test`,
    password: 'correct-horse-battery',
    displayName: name,
  });
  const [workspace] = await rpc.workspaces.mine();
  return { rpc, wid: workspace!.id };
}

it('requires a policy in a procedure', async () => {
  const baseUrl = await start();
  const vip = await signUpTo(baseUrl, 'vip-policy');
  const regular = await signUpTo(baseUrl, 'regular-policy');

  expect(await vip.rpc.test.lounge()).toBe('welcome');
  await expect(regular.rpc.test.lounge()).rejects.toMatchObject({
    code: 'FORBIDDEN',
    message: 'Denied by policy test.vip',
  });
});

it('checks the replacement a project registered for a policy', async () => {
  const baseUrl = await start([
    overridePolicy(VipPolicy, () => true),
    overridePolicy(ContentWritePolicy, () => false),
  ]);
  const regular = await signUpTo(baseUrl, 'regular-override');
  expect(await regular.rpc.test.lounge()).toBe('welcome');

  const message = await regular.rpc.messages.create({ wid: regular.wid, data: { text: 'mine' } });
  await expect(regular.rpc.test.pin({ wid: regular.wid, cid: message.id })).rejects.toMatchObject({
    code: 'FORBIDDEN',
  });
});
