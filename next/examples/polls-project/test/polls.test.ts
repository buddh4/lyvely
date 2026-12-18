import { once } from 'node:events';
import { createLyvelyClient, createLyvelyWsClient } from '@lyvely/core/client';
import { ContentWritePolicy, overridePolicy } from '@lyvely/core/server';
import { createTestDatabase } from '@lyvely/core/testing';
import type { messagesModule } from '@lyvely/messages/server';
import { WebSocket } from 'ws';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { pollsModule } from '../src/modules/polls/server';
import type { PollVotedEvent } from '../src/modules/polls/shared';
import { createProject, type ProjectOptions } from '../src/project';

const config: ProjectOptions['config'] = {
  auth: { jwtSecret: 'test-secret-at-least-16' },
  registrationMode: 'public',
};

async function startProject(options: Partial<ProjectOptions> = {}) {
  const app = await createProject({
    database: await createTestDatabase(),
    config,
    ...options,
  }).start({ port: 0 });
  return { app, baseUrl: `http://127.0.0.1:${app.address.port}` };
}

/** Signs up a user and returns clients typed per module, as a module's web code would use them. */
async function signUp(baseUrl: string, name: string) {
  const cookies = new Map<string, string>();
  const cookieHeader = () => [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  const client = createLyvelyClient({
    url: `${baseUrl}/rpc`,
    fetch: async (request, init) => {
      const req = new Request(request, init);
      if (cookies.size) {
        req.headers.set('cookie', cookieHeader());
      }
      const response = await fetch(req);
      for (const setCookie of response.headers.getSetCookie()) {
        const [name = '', ...value] = (setCookie.split(';')[0] ?? '').split('=');
        cookies.set(name, value.join('='));
      }
      return response;
    },
  });

  const user = await client.core.auth.register({
    email: `${name}@polls.test`,
    password: 'correct-horse-battery',
    displayName: name,
  });
  const group = await client.core.workspaces.create({
    name: `${name}'s group`,
    handle: `${name}-group`,
  });

  return {
    user,
    group,
    core: client.core,
    polls: client.module<typeof pollsModule>('polls'),
    messages: client.module<typeof messagesModule>('messages'),
    async connect() {
      const ws = new WebSocket(`${baseUrl.replace('http', 'ws')}/ws`, {
        headers: { cookie: cookieHeader() },
      });
      await once(ws, 'open');
      return { ws, client: createLyvelyWsClient(ws) };
    },
  };
}

let project: Awaited<ReturnType<typeof startProject>>;

beforeAll(async () => {
  project = await startProject();
});

afterAll(async () => {
  await project?.app.stop();
});

describe('a custom module in a project outside the core workspace', () => {
  it('stays off until the workspace enables its feature', async () => {
    const alice = await signUp(project.baseUrl, 'feature-alice');
    const wid = alice.group.id;
    const input = { wid, data: { question: 'Lunch?', options: ['Pizza', 'Salad'] } };

    expect(alice.group.features).not.toContain('polls');
    await expect(alice.polls.create(input)).rejects.toMatchObject({ code: 'FORBIDDEN' });

    await alice.core.workspaces.setFeature({ wid, feature: 'polls', enabled: true });
    expect((await alice.core.workspaces.get({ wid })).features).toContain('polls');
    expect(alice.group.permissions).toContain('polls.create');

    const poll = await alice.polls.create(input);
    expect(poll).toMatchObject({ type: 'poll', content: { title: 'Lunch?' } });
    expect(poll.config.options.map((o) => o.label)).toEqual(['Pizza', 'Salad']);
  });

  it('runs its own procedures, table and live events next to core and Messages', async () => {
    const alice = await signUp(project.baseUrl, 'vote-alice');
    const bob = await signUp(project.baseUrl, 'vote-bob');
    const wid = alice.group.id;
    await alice.core.workspaces.setFeature({ wid, feature: 'polls', enabled: true });
    await alice.core.workspaces.setMember({ wid, email: 'vote-bob@polls.test', role: 'member' });

    const poll = await alice.polls.create({
      wid,
      data: { question: 'Tabs or spaces?', options: ['Tabs', 'Spaces'] },
    });
    await alice.messages.create({ wid, data: { text: 'Please vote!' } });

    const { ws, client } = await bob.connect();
    const events = await client.core.live.workspace({ wid });
    expect((await events.next()).value).toEqual({ kind: 'live.ready' });

    await alice.polls.vote({ wid, cid: poll.id, optionId: 'o2' });
    const voted = (await events.next()).value as PollVotedEvent;
    expect(voted).toMatchObject({ kind: 'polls.voted', cid: poll.id, counts: { o2: 1 } });

    expect(await bob.polls.vote({ wid, cid: poll.id, optionId: 'o2' })).toEqual({
      counts: { o2: 2 },
      myVote: 'o2',
    });
    expect(await alice.polls.results({ wid, cid: poll.id })).toEqual({
      counts: { o2: 2 },
      myVote: 'o2',
    });
    await expect(alice.polls.vote({ wid, cid: poll.id, optionId: 'nope' })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });

    // The stream mixes content types of different modules.
    const stream = await alice.core.content.stream({ wid });
    expect(stream.models.map((c) => c.type).sort()).toEqual(['message', 'poll']);
    ws.close();
  });

  it('cleans up its votes through a core content event', async () => {
    const alice = await signUp(project.baseUrl, 'delete-alice');
    const wid = alice.group.id;
    await alice.core.workspaces.setFeature({ wid, feature: 'polls', enabled: true });
    const poll = await alice.polls.create({
      wid,
      data: { question: 'Keep it?', options: ['Yes', 'No'] },
    });
    await alice.polls.vote({ wid, cid: poll.id, optionId: 'o1' });

    await alice.polls.delete({ wid, cid: poll.id });
    const { pollVotes } = await import('../src/modules/polls/tables');
    expect(await project.app.db.select().from(pollVotes)).not.toContainEqual(
      expect.objectContaining({ cid: poll.id })
    );
  });
});

describe('project configuration', () => {
  it('validates module config before anything starts', () => {
    expect(() =>
      createProject({
        database: 'postgres://unused',
        config: { ...config, modules: { polls: { allowRevote: 'sometimes' } } },
      })
    ).toThrow(/modules\.polls/);
  });

  it('applies module config', async () => {
    const strict = await startProject({
      config: { ...config, modules: { polls: { allowRevote: false } } },
    });
    const alice = await signUp(strict.baseUrl, 'revote-alice');
    const wid = alice.group.id;
    await alice.core.workspaces.setFeature({ wid, feature: 'polls', enabled: true });
    const poll = await alice.polls.create({
      wid,
      data: { question: 'Final?', options: ['A', 'B'] },
    });

    await alice.polls.vote({ wid, cid: poll.id, optionId: 'o1' });
    await expect(alice.polls.vote({ wid, cid: poll.id, optionId: 'o2' })).rejects.toMatchObject({
      code: 'CONFLICT',
      data: { reason: 'already_voted' },
    });
    await strict.app.stop();
  });

  it('lets the project replace a core policy', async () => {
    // Freeze all content: nobody may edit it, not even authors.
    const frozen = await startProject({
      policies: [overridePolicy(ContentWritePolicy, () => false)],
    });
    const alice = await signUp(frozen.baseUrl, 'policy-alice');
    const wid = alice.group.id;
    const message = await alice.messages.create({ wid, data: { text: 'Carved in stone' } });

    await expect(
      alice.messages.update({ wid, cid: message.id, data: { text: 'Edited' } })
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await frozen.app.stop();
  });
});
