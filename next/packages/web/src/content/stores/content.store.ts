import { defineStore } from 'pinia';
import type { ContentModel } from '@lyvely/core/shared';
import { useContentClient } from '@lyvely/legacy-interface';
import { useGlobalDialogStore, useEventBus } from '../../core';
import type { TaskListClickEvent } from '@lyvely/ui';

type ContentEventType = 'archived' | 'restored' | 'created' | 'updated';

export const useContentStore = defineStore('content', () => {
  const contentClient = useContentClient();
  const globalDialog = useGlobalDialogStore();

  async function toggleArchive(content: ContentModel) {
    return content.meta.archived ? restore(content) : archive(content);
  }

  async function archive(content: ContentModel) {
    return contentClient
      .archive(content.id)
      .then(() => {
        content.meta.archived = true;
        emitPostContentEvent(content.type, 'archived', content);
        emitPostContentUpdateEvent(content.type, content);
      })
      .catch(globalDialog.showUnknownError);
  }

  async function updateTaskListItem(content: ContentModel, event: TaskListClickEvent) {
    return contentClient
      .updateTaskListItem(content.id, {
        ...event,
        version: content.meta.updatedAt,
      })
      .then((updated) => {
        content.content.text = updated.content.text ?? null;
        content.meta.updatedAt = updated.meta.updatedAt;
        emitPostContentUpdateEvent(content.type, content);
      })
      .catch(globalDialog.showUnknownError);
  }

  async function restore(content: ContentModel) {
    return contentClient
      .restore(content.id)
      .then(() => {
        content.meta.archived = false;
        emitPostContentEvent(content.type, 'restored', content);
        emitPostContentUpdateEvent(content.type, content);
      })
      .catch(globalDialog.showUnknownError);
  }

  function onContentEvent<T extends ContentModel = ContentModel>(
    type: '*' | string,
    event: ContentEventType,
    handler: (content: T) => void
  ): void {
    return useEventBus<any>().on(`content.${type.toLowerCase()}.${event}.post`, handler!);
  }

  function offContentEvent<T extends ContentModel = ContentModel>(
    type: '*' | string,
    event: ContentEventType,
    handler: (content: T) => void
  ): void {
    return useEventBus<any>().off(`content.${type.toLowerCase()}.${event}.post`, handler!);
  }

  function onContentCreated<T extends ContentModel = ContentModel>(
    type: '*' | string,
    handler: (content: T) => void
  ): void {
    return onContentEvent(type, 'created', handler);
  }

  function offContentCreated<T extends ContentModel = ContentModel>(
    type: string,
    handler: (content: T) => void
  ): void {
    return offContentEvent(type, 'created', handler);
  }

  function onContentUpdated<T extends ContentModel = ContentModel>(
    type: string,
    handler: (content: T) => void
  ): void {
    return onContentEvent(type, 'updated', handler);
  }

  function offContentUpdated<T extends ContentModel = ContentModel>(
    type: string,
    handler: (content: T) => void
  ): void {
    return offContentEvent(type, 'updated', handler);
  }

  function onContentRestored<T extends ContentModel = ContentModel>(
    type: string,
    handler: (content: T) => void
  ): void {
    return onContentEvent(type, 'restored', handler);
  }

  function offContentRestored<T extends ContentModel = ContentModel>(
    type: string,
    handler: (content: T) => void
  ): void {
    return offContentEvent(type, 'restored', handler);
  }

  function onContentArchived<T extends ContentModel = ContentModel>(
    type: string,
    handler: (content: T) => void
  ): void {
    return onContentEvent(type, 'archived', handler);
  }

  function offContentArchived<T extends ContentModel = ContentModel>(
    type: string,
    handler: (content: T) => void
  ): void {
    return offContentEvent(type, 'archived', handler);
  }

  function emitPostContentEvent(type: string, event: ContentEventType, content: ContentModel) {
    useEventBus<any>().emit(`content.${type.toLowerCase()}.${event}.post`, content);
  }

  function emitPostContentUpdateEvent(type: string, content: ContentModel) {
    emitPostContentEvent(type, 'updated', content);
  }

  function emitPostContentCreateEvent(type: string, content: ContentModel) {
    emitPostContentEvent(type, 'created', content);
  }

  function handleCreateContent(content?: ContentModel) {
    if (content) emitPostContentCreateEvent(content.type, content);
  }

  function handleUpdateContent(content?: ContentModel) {
    if (content) emitPostContentUpdateEvent(content.type, content);
  }

  return {
    archive,
    restore,
    toggleArchive,
    updateTaskListItem,
    handleCreateContent,
    handleUpdateContent,
    emitPostContentEvent,
    emitPostContentUpdateEvent,
    emitPostContentCreateEvent,
    onContentCreated,
    offContentCreated,
    onContentUpdated,
    offContentUpdated,
    onContentArchived,
    offContentArchived,
    onContentRestored,
    offContentRestored,
  };
});
