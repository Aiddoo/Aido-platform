import type {
  ActivityPeriod,
  AggregateParams,
  AggregationInputs,
} from "../../domain/ai-reports.constants.js";

/**
 * 할 일 통계 읽기 포트.
 *
 * 리포트 집계에 필요한 할 일/카테고리 원시 그룹 집계를 조회한다(N+1 방지 병렬 조회).
 * 계산은 도메인 서비스가 담당하고, 이 포트는 순수 데이터 조회만 소유한다.
 */
export abstract class TodoStatsReaderPort {
  abstract fetchAggregationInputs(params: AggregateParams): Promise<AggregationInputs>;

  /** 같은 기간을 집계하면 `hasActivity`가 참인지. 집계하지 않고 할 일이 하나라도 있는지만 본다 */
  abstract hasActivity(period: ActivityPeriod): Promise<boolean>;
}
