import type { ISelectOptions } from '@lyvely/ui';

/** How a series type is configured in the chart dialog. */
export interface ChartSeriesTypeOptions {
  type: string;
  /** Translation key of the type's name. */
  label: string;
  /** The content to chart, e.g. the habits of the workspace; the dialog then asks for one. */
  contentOptions?: (wid: string) => Promise<ISelectOptions>;
  /** Whether the series can be narrowed to content with certain tags. */
  tags?: boolean;
  /** Whether the series can be narrowed to certain members. */
  members?: boolean;
}

const seriesTypes = new Map<string, ChartSeriesTypeOptions>();

/** Offers a series type in the chart dialog; the server needs a matching `registerChartSeries`. */
export function registerChartSeriesType(options: ChartSeriesTypeOptions) {
  seriesTypes.set(options.type, options);
}

export function getChartSeriesTypes(): ChartSeriesTypeOptions[] {
  return [...seriesTypes.values()];
}

export function getChartSeriesType(type: string): ChartSeriesTypeOptions | undefined {
  return seriesTypes.get(type);
}
