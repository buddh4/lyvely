import { isContentChangedEvent, type ContentModel } from '@/shared';

/**
 * Keeps a workspace's content in sync with live events, independent of any UI framework.
 * A Vue store wraps it and re-renders when `apply` returns `true`.
 */
export class ContentCache<TModel extends ContentModel = ContentModel> {
  private readonly items = new Map<string, TModel>();

  /** @param accepts Restricts the cache to some content, e.g. one type. */
  constructor(private readonly accepts: (model: ContentModel) => boolean = () => true) {}

  /** Replaces the cache content, e.g. after loading a list once `live.ready` arrived. */
  reset(models: TModel[]) {
    this.items.clear();
    for (const model of models) {
      this.items.set(model.id, model);
    }
  }

  /** Applies a live event; ignores events of other kinds. Returns whether the cache changed. */
  apply(event: { kind: string }): boolean {
    if (!isContentChangedEvent(event)) return false;

    if (event.action === 'deleted' || !event.model) return this.items.delete(event.cid);
    if (!this.accepts(event.model)) return false;

    const current = this.items.get(event.cid);
    if (current && current.meta.updatedAt > event.model.meta.updatedAt) return false;

    this.items.set(event.cid, event.model as TModel);
    return true;
  }

  get(id: string): TModel | undefined {
    return this.items.get(id);
  }

  /** Newest first, like the workspace stream. */
  list(): TModel[] {
    return [...this.items.values()].sort(
      (a, b) => b.meta.streamSort - a.meta.streamSort || b.id.localeCompare(a.id)
    );
  }
}
