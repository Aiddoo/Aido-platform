import type { DailyCompletionsRangeResponse } from "@aido/api/contracts/daily-completion/v1";

import {
  type DailyCompletionRangeReadModel,
  toDailyCompletionSnapshot,
} from "../../../application/read-models/daily-completion-range.read-model.js";

export function toDailyCompletionsRangeResponse(
  result: DailyCompletionRangeReadModel,
): DailyCompletionsRangeResponse {
  return {
    ...toDailyCompletionSnapshot(result),
    // 1.15.0 앱은 기간 정보가 있으면 이미 센 날짜도 한 번 더 더한다.
    multiDayTodos: [],
  };
}
