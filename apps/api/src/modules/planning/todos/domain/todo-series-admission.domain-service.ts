import { ErrorCode } from "@aido/api/errors";
import { TODO_SERIES_LIMITS } from "@aido/api/vocabulary";

export const TODO_SERIES_LIMIT_POLICY = {
  STANDARD: {
    limit: TODO_SERIES_LIMITS.MAX_ACTIVE_PER_USER,
    errorCode: ErrorCode.TODO_0842,
  },
  // 1.14.x 이하는 TODO_0842를 모른다. 반복 생성·메모 변환·AI 제안의 옛 요청 지원이 끝나면 지운다(compatibility.md).
  LEGACY_RECURRING: {
    limit: TODO_SERIES_LIMITS.MAX_ACTIVE_PER_USER_LEGACY,
    errorCode: ErrorCode.TODO_0813,
  },
} as const;

export type TodoSeriesLimitPolicy =
  (typeof TODO_SERIES_LIMIT_POLICY)[keyof typeof TODO_SERIES_LIMIT_POLICY];

export function admitTodoSeries(input: {
  readonly activeCount: number;
  readonly policy?: TodoSeriesLimitPolicy;
}) {
  const policy = input.policy ?? TODO_SERIES_LIMIT_POLICY.STANDARD;
  if (input.activeCount < policy.limit) {
    return { kind: "admitted" } as const;
  }
  return { kind: "rejected", ...policy } as const;
}
