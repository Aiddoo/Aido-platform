import { toInstant } from '@src/shared/date/instant';

import type { ScheduleChange } from '../domains/schedule-change.model';
import {
  toSelectionKey,
  type WeatherRescheduleFormValues,
} from '../schemas/weather-reschedule-form.schema';

/** 목록에서 뺀 할 일은 칸이 내려가며 선택이 지워져(shouldUnregister) 여기서 걸러지지 않아도 실리지 않는다 */
export function toScheduleChanges(
  { selections }: WeatherRescheduleFormValues,
  todoIds: readonly number[],
): ScheduleChange[] {
  return todoIds.flatMap((todoId) => {
    const selection = selections[toSelectionKey(todoId)];
    return selection == null ? [] : [{ todoId, startsAt: toInstant(selection) }];
  });
}
