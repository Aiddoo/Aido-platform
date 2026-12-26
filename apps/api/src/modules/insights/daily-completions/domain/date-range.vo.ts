import { DAILY_COMPLETION_LIMITS } from "@aido/api/vocabulary";

import { ValueObject } from "#api/shared/domain/model/value-object";

import { invalidDateRange } from "./daily-completions.errors.js";

interface DateRangeValue {
  readonly start: Temporal.PlainDate;
  readonly end: Temporal.PlainDate;
}

/** 양 끝을 포함하는 달력 날짜 구간. 구간이 길수록 계산이 늘어 날 수에 한도가 있다. 앱이 보낸 날짜 그대로이고 시간대로 다시 해석하지 않는다. */
export class DateRange extends ValueObject<DateRangeValue> {
  static create(start: Temporal.PlainDate, end: Temporal.PlainDate): DateRange {
    const range = new DateRange({ start, end });
    if (range.dayCount < 1 || DAILY_COMPLETION_LIMITS.RANGE_MAX_DAYS < range.dayCount) {
      throw invalidDateRange(start, end);
    }
    return range;
  }

  get start(): Temporal.PlainDate {
    return this.value.start;
  }

  get end(): Temporal.PlainDate {
    return this.value.end;
  }

  /** 양 끝을 넣은 날 수 */
  get dayCount(): number {
    return this.start.until(this.end, { largestUnit: "days" }).days + 1;
  }
}
