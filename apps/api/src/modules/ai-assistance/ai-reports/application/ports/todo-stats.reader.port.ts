import type {
  ActivityPeriod,
  AggregateParams,
  AggregationInputs,
} from "../../domain/ai-reports.constants.js";

export abstract class TodoStatsReaderPort {
  abstract fetchAggregationInputs(params: AggregateParams): Promise<AggregationInputs>;

  /** 같은 기간을 집계하면 `hasActivity`가 참인지. 집계하지 않고 할 일이 하나라도 있는지만 본다 */
  abstract hasActivity(period: ActivityPeriod): Promise<boolean>;
}
