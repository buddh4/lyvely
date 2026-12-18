import {
  IStreamFilter,
  IStreamHistory,
  IStreamOptions,
  IStreamClient,
  IStreamState,
  StreamDirection,
  IStreamRestoreState,
} from '@lyvely/legacy-interface';
import { computed, nextTick, ref, Ref } from 'vue';
import { loadingStatus, useStatus } from '../core';
import {
  hasOverflow,
  isScrolledToBottom,
  isScrolledToTop,
  scrollToBottom,
  scrollToTop,
} from '@lyvely/ui';
import mitt from 'mitt';
import { useInfiniteScroll } from '@vueuse/core';
import { isPlainObject } from '@lyvely/legacy-common';

type StreamEvents<TModel> = {
  'post.more': TModel[];
  'post.head': TModel[];
} & Record<string, any>;

export type IStream<
  TModel extends { id: string },
  TFilter extends IStreamFilter = any,
  TRestoreState extends IStreamRestoreState = IStreamRestoreState,
  TState extends IStreamState = IStreamState,
  TOptions extends IStreamOptions = IStreamOptions,
> = ReturnType<typeof useStream<TModel, TFilter, TRestoreState, TState, TOptions>>;

export interface IStreamViewOptions<
  TFilter extends IStreamFilter = any,
  TModel = any,
> extends IStreamOptions {
  root?: Ref<HTMLElement>;
  /** Position of an entry, the higher the closer to the head; required by `upsertEntry`. */
  sortKey?: (model: TModel) => number;
  filter?: Ref<TFilter>;
  scrollToHeadOnInit?: boolean;
  scrollToHead?: () => Promise<void>;
  scrollToTail?: () => Promise<void>;
  infiniteScroll?: { distance?: number } | boolean;
}

class MockFilter implements IStreamFilter<any> {
  reset() {
    /* Nothing todo */
  }

  apply(items: any[]) {
    return items;
  }

  test() {
    return true;
  }
}

export function useStream<
  TModel extends { id: string },
  TFilter extends IStreamFilter | MockFilter = any,
  TRestoreState extends IStreamRestoreState = IStreamRestoreState,
  TState extends IStreamState = IStreamState,
  TOptions extends IStreamViewOptions = IStreamViewOptions,
>(initOptions: TOptions, client: IStreamClient<TModel, TFilter, IStreamState, TOptions>) {
  const options = initOptions;
  const state = ref<IStreamState>({});
  const loadTailStatus = useStatus();
  const loadHeadStatus = useStatus();
  const models = ref<TModel[]>([]) as Ref<TModel[]>;
  const events = mitt<StreamEvents<TModel>>();
  const filter = options.filter || ref(new MockFilter());
  const isInitialized = ref(false);
  const isReady = ref(false);

  function reset(hard = true) {
    state.value = {};
    models.value = [];

    if (hard) {
      filter.value?.reset();
    }
  }

  async function reload(hardReset = false) {
    reset(hardReset);
    const result = await loadTail();
    await _initialScroll();
    return result;
  }

  let nextPromise: Promise<any>;
  async function loadTail() {
    if (state.value.isEnd) return;
    if (loadTailStatus.isStatusLoading()) return nextPromise;

    nextPromise = loadingStatus(
      client.loadTail(state.value, options, <any>filter.value),
      loadTailStatus
    );

    const response = await nextPromise;
    state.value = response.state;
    await addTail(response.models);

    return response;
  }

  async function init() {
    isInitialized.value = false;
    isReady.value = false;

    reset(false);

    await _loadInitialEntries();

    _initInfiniteScroll();

    options.scrollToHeadOnInit = initOptions?.scrollToHeadOnInit || options.scrollToHeadOnInit;

    isInitialized.value = true;

    return new Promise((resolve) => {
      _initialScroll().then(() => resolve((isReady.value = true)));
    });
  }

  async function restore(
    history: IStreamHistory<TModel, TRestoreState, TFilter, TState, TOptions>
  ) {
    isInitialized.value = false;
    isReady.value = false;
    models.value = history.models;
    filter.value = history.filter;
    state.value = history.state;

    _initInfiniteScroll();

    isInitialized.value = true;
    isReady.value = true;

    setTimeout(() => {
      if (options.root?.value && history.restoreState.scrollTop) {
        options.root!.value!.scrollTop = history.restoreState.scrollTop;
      }
    }, 50);

    return new Promise((resolve) => {
      setTimeout(() => {
        isInitialized.value = true;
        isReady.value = true;
        resolve(true);
      }, 50);
    });
  }

  async function _loadInitialEntries() {
    if (!options.root?.value || !options.infiniteScroll) return loadTail();
    // In case of infiniteScroll, we have to make sure we create an overflow
    while (
      !hasOverflow(options.root.value) &&
      !state.value.isEnd &&
      !loadTailStatus.isStatusError()
    ) {
      await loadTail();
    }
  }

  async function _initialScroll() {
    return options.scrollToHeadOnInit !== false ? scrollToHead() : scrollToTail();
  }

  async function scrollToHead() {
    if (options.scrollToHead) return options.scrollToHead();
    if (!options.root?.value) return;

    return new Promise((resolve) => {
      setTimeout(() => {
        if (options.direction === StreamDirection.BBT) {
          scrollToBottom(options.root!.value!);
        } else {
          scrollToTop(options.root!.value!);
        }
        resolve(true);
      });
    });
  }

  async function scrollToTail() {
    if (options.scrollToTail) return options.scrollToTail();
    if (!options.root?.value) return;
    return new Promise((resolve) => {
      setTimeout(() => {
        nextTick(() => {
          if (options.direction === StreamDirection.BBT) {
            scrollToTop(options.root!.value!);
          } else {
            scrollToBottom(options.root!.value!);
          }
          resolve(true);
        });
      });
    });
  }

  function _initInfiniteScroll() {
    if (!options.root || !options.infiniteScroll) return;

    const infiniteScrollOptions = isPlainObject(options.infiniteScroll)
      ? options.infiniteScroll
      : {};

    return useInfiniteScroll(options.root, () => loadTail().catch((e) => console.error(e)), {
      distance: infiniteScrollOptions.distance || 50,
      direction: options.direction === StreamDirection.BBT ? 'top' : 'bottom',
    });
  }

  async function addTail(newModels: TModel[]) {
    if (!newModels?.length) return;

    newModels = newModels.filter((model) => !getStreamEntryById(model.id));
    newModels = options.direction === StreamDirection.TTB ? newModels : newModels.reverse();

    events.emit('pre.next', newModels);

    if (options.direction === StreamDirection.TTB) {
      models.value = models.value.concat(newModels);
    } else {
      const preparedScrollValue = prepareScroll();
      models.value = newModels.concat(models.value);
      await nextTick(() => restoreScroll(preparedScrollValue));
    }

    events.emit('post.next', newModels);
  }

  function prepareScroll() {
    if (!options.root?.value) return 0;
    return options.root.value.scrollHeight - options.root.value.scrollTop;
  }

  function restoreScroll(previousScrollHeightMinusTop: number) {
    if (!options.root?.value) return;

    return new Promise((resolve) => {
      setTimeout(() => {
        options.root!.value!.scrollTop =
          options.root!.value.scrollHeight - previousScrollHeightMinusTop;
      });
      resolve(true);
    });
  }

  async function loadHead() {
    if (loadHeadStatus.isStatusLoading()) return;

    const response = await loadingStatus(
      client.loadHead(state.value, options, <any>filter.value),
      loadHeadStatus
    );

    state.value = response.state;
    await addHead(response.models);

    return response;
  }

  async function addHead(newModels: TModel[], autoScroll = false) {
    if (!newModels?.length) return;

    const updatedModels = [...models.value];

    newModels.forEach((model) => {
      const index = getStreamEntryIndexById(model.id);

      if (index !== -1) {
        updatedModels.splice(index, 1);
      }

      return true;
    });

    newModels = options.direction === StreamDirection.TTB ? newModels : newModels.reverse();

    events.emit('pre.head', newModels);

    if (options.direction === StreamDirection.TTB) {
      const isScrollTop = options.root?.value && isScrolledToTop(options.root.value);
      models.value = newModels.concat(updatedModels);
      if (autoScroll || isScrollTop) await scrollToHead();
    } else {
      const isScrollBottom = options.root?.value && isScrolledToBottom(options.root?.value);
      models.value = updatedModels.concat(newModels.reverse());
      if (autoScroll || isScrollBottom) await scrollToHead();
    }

    events.emit('post.head', newModels);
  }

  async function loadEntry(id: string) {
    const model = await client.loadEntry(id, filter.value);
    if (!model) return null;

    const index = models.value.findIndex((model) => model.id === id);
    if (index !== -1) {
      models.value[index] = model;
    }
    return model;
  }

  /** Replaces a loaded entry; returns false if it isn't loaded. */
  function updateEntry(model: TModel): boolean {
    const index = getStreamEntryIndexById(model.id);
    if (index === -1) return false;
    models.value[index] = model;
    return true;
  }

  function removeEntry(id: string) {
    models.value = models.value.filter((model) => model.id !== id);
  }

  /**
   * Adds an entry or moves it to its position by `options.sortKey`. An entry beyond the loaded tail is dropped
   * unless the stream is complete: the next page brings it.
   */
  async function upsertEntry(model: TModel) {
    const sortKey = options.sortKey;
    if (!sortKey) throw new Error('upsertEntry requires the sortKey option');
    const loaded = getStreamEntryById(model.id);
    if (loaded && sortKey(loaded) === sortKey(model)) {
      updateEntry(model);
      return;
    }

    const others = models.value.filter((entry) => entry.id !== model.id);
    const headFirst = options.direction === StreamDirection.TTB ? others : [...others].reverse();
    const position = headFirst.findIndex((entry) => sortKey(model) >= sortKey(entry));
    if (position === 0 || !headFirst.length) {
      models.value = others;
      return addHead([model]);
    }
    if (position === -1) {
      models.value = others;
      if (state.value.isEnd) await addTail([model]);
      return;
    }
    headFirst.splice(position, 0, model);
    models.value = options.direction === StreamDirection.TTB ? headFirst : headFirst.reverse();
  }

  function getStreamEntryAt(index: number): TModel | undefined {
    if (index < 0 || index > models.value.length - 1) return undefined;
    return models.value[index];
  }

  function getStreamEntryById(id: string): TModel | undefined {
    return models.value.find((model) => model.id === id);
  }

  function getStreamEntryIndexById(id: string): number {
    return models.value.findIndex((model) => model.id === id);
  }

  const isLoading = computed(() => {
    return loadTailStatus.isStatusLoading() || loadHeadStatus.isStatusLoading();
  });

  return {
    options,
    init,
    restore,
    state,
    events,
    isLoading,
    loadTailStatus,
    loadHeadStatus,
    isInitialized,
    isReady,
    getStreamEntryAt,
    getStreamEntryById,
    getStreamEntryIndexById,
    updateEntry,
    removeEntry,
    upsertEntry,
    filter,
    models,
    loadTail,
    reset,
    loadHead,
    loadEntry,
    reload,
    scrollToHead,
    scrollToTail,
    addTail,
    addHead,
  };
}
