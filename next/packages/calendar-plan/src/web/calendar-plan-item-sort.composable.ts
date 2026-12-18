import { translate, useAccessibilityStore, type IDragEvent } from '@lyvely/web';
import type { CalendarPlanEntry } from '../shared';
import type { IMoveEntryEvent } from './calendar-plan.utils';

export interface ISortableStore {
  sort(evt: IDragEvent | IMoveEntryEvent): Promise<void>;
}

/** Moves an entry up or down within its interval by keyboard. */
export function useCalendarPlanItemSort(model: CalendarPlanEntry, store: ISortableStore) {
  function prepareMoveEvent(element: HTMLElement, newIndex: (current: number) => number) {
    const draggableElement = element.closest('[data-draggable]') ?? element.parentElement!;
    const currentIndex = Array.from(draggableElement.parentNode!.children).indexOf(
      draggableElement
    );

    return {
      draggable: draggableElement,
      event: {
        cid: model.id,
        fromInterval: model.config.interval,
        toInterval: model.config.interval,
        oldIndex: currentIndex,
        newIndex: newIndex(currentIndex),
      } satisfies IMoveEntryEvent,
    };
  }

  function getElement(): HTMLElement {
    const element = document.querySelector<HTMLElement>(
      `.calendar-plan-item[data-cid="${model.id}"]`
    );
    if (!element) {
      throw new Error(`Can not move non existing element for calendar plan item ${model.id}`);
    }
    return element;
  }

  async function moveUp() {
    const { event } = prepareMoveEvent(getElement(), (currentIndex) => currentIndex - 1);

    if (event.oldIndex === 0) {
      useAccessibilityStore().addMessage(translate('calendar-plan.aria.move-boundary'));
      return;
    }

    await store.sort(event);
    afterSort(event);
  }

  async function moveDown() {
    const { event, draggable } = prepareMoveEvent(getElement(), (currentIndex) => currentIndex + 1);

    if (draggable.parentNode!.children.length === event.newIndex) {
      useAccessibilityStore().addMessage(translate('calendar-plan.aria.move-boundary'));
      return;
    }

    await store.sort(event);
    afterSort(event);
  }

  function afterSort(evt: IMoveEntryEvent) {
    setTimeout(() =>
      document.querySelector<HTMLElement>(`[data-cid="${evt.cid}"] .item-drag-button`)?.focus()
    );
    useAccessibilityStore().addMessage(
      translate('calendar-plan.aria.move-success', {
        from: `${evt.oldIndex}`,
        to: `${evt.newIndex}`,
      })
    );
  }

  return {
    moveUp,
    moveDown,
  };
}
