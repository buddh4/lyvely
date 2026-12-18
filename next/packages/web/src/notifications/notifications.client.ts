import { escape } from 'lodash-es';
import { v2 } from '../core';
import {
  type IStreamResponse,
  type IStreamState,
  type IWebNotification,
} from '@lyvely/legacy-interface';
import { translate } from '../i18n';

type V2Notification = Awaited<
  ReturnType<ReturnType<typeof v2>['core']['notifications']['list']>
>[number];

/** The drawer renders the body as HTML, so values from users are escaped before they enter the text. */
function toWebNotification(notification: V2Notification): IWebNotification {
  const params = Object.fromEntries(
    Object.entries(notification.params).map(([key, value]) => [key, escape(value)])
  );
  const { route, actor } = notification;
  return {
    id: notification.id,
    type: notification.type,
    title: '',
    body: translate(`notifications.types.${notification.type}`, params),
    seen: notification.seen,
    sortOrder: notification.createdAt.getTime(),
    route: route && { path: route.path, query: route.query, pid: route.wid },
    userInfo: actor
      ? ({ uid: actor.id, name: actor.displayName, imageGuid: actor.id } as any)
      : undefined,
  };
}

function toResponse(
  models: V2Notification[],
  state: IStreamState,
  batchSize: number
): IStreamResponse<IWebNotification> {
  const first = models[0];
  const last = models[models.length - 1];
  return {
    models: models.map(toWebNotification),
    state: {
      ...state,
      headIds: first ? [first.id] : state.headIds,
      tailIds: last ? [last.id] : state.tailIds,
      isEnd: state.isEnd || models.length < batchSize,
    },
    hasMore: models.length >= batchSize,
  };
}

/** Loads the signed-in user's notifications, newest first. */
export const notificationsClient = {
  async loadTail(state: IStreamState, { batchSize }: { batchSize: number }) {
    const models = await v2().core.notifications.list({
      before: state.tailIds?.[0],
      limit: batchSize,
    });
    return toResponse(models, state, batchSize);
  },

  async loadHead(state: IStreamState, { batchSize }: { batchSize: number }) {
    const models = await v2().core.notifications.list({
      after: state.headIds?.[0],
      limit: batchSize,
    });
    return toResponse(models, { ...state, isEnd: state.isEnd }, batchSize);
  },

  async loadEntry(): Promise<IWebNotification> {
    throw new Error('Notifications are only loaded as pages');
  },

  async markAsSeen(id: string) {
    await v2().core.notifications.markSeen({ id });
  },
};
