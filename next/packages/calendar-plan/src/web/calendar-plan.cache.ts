import { reactive } from 'vue';
import type { CalendarInterval } from '@lyvely/dates';
import type { CalendarPlanEntry } from '../shared';

/** The loaded entries of a calendar plan, by id. */
export class CalendarPlanCache<TModel extends CalendarPlanEntry = CalendarPlanEntry> {
  protected models = reactive(new Map<string, TModel>()) as Map<string, TModel>;

  reset() {
    this.models.clear();
  }

  setModel(model: TModel) {
    this.models.set(model.id, model);
  }

  setModels(models: TModel[]) {
    for (const model of models) {
      this.setModel(model);
    }
  }

  getModel(id: string): TModel | undefined {
    return this.models.get(id);
  }

  removeModel(id: string) {
    this.models.delete(id);
  }

  isEmpty() {
    return !this.models.size;
  }

  /** Entries of an interval that pass the filter, in their hand-sorted order. */
  getModelsByInterval(
    interval: CalendarInterval,
    filter?: { check(model: TModel): boolean }
  ): TModel[] {
    return [...this.models.values()]
      .filter((model) => model.config.interval === interval && (!filter || filter.check(model)))
      .sort((a, b) => (a.meta.sortOrder ?? -1) - (b.meta.sortOrder ?? -1));
  }
}
