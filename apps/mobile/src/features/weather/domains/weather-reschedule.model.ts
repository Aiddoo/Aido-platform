import { WEATHER_RESCHEDULE_REASONS, type WeatherRescheduleReason } from '@aido/api/vocabulary';
import type { Instant } from '@src/shared/date/instant';
import { z } from 'zod';

import {
  createWeatherAffectedTodos,
  weatherAffectedTodoSchema,
  type WeatherForecastTodo,
  type WeatherHeadline,
} from './weather-briefing.model';
import {
  filterByUpcomingOption,
  type WeatherReportBriefing,
  type WeatherRescheduleOption,
} from './weather-report-briefing.model';

const weatherRescheduleHazardSchema = z.enum(['rain', 'storm', 'heat']);
export type WeatherRescheduleHazard = z.infer<typeof weatherRescheduleHazardSchema>;

/** 날씨를 피해 옮기기 한 건: 무엇을 피하는지와 옮길 후보 할 일(서버 순서) */
const weatherRescheduleSchema = z.object({
  reason: z.enum(WEATHER_RESCHEDULE_REASONS),
  // 서버 이유는 비와 낙뢰를 가르지 않아 같은 리포트의 머리글로 가른다
  hazard: weatherRescheduleHazardSchema,
  todos: z.array(weatherAffectedTodoSchema),
});
export type WeatherReschedule = z.infer<typeof weatherRescheduleSchema>;

interface WeatherRescheduleSource {
  // 서버가 판단하지 못했으면 null이다
  reportBriefing: WeatherReportBriefing | null;
  headline: WeatherHeadline | null;
  forecastTodos: readonly WeatherForecastTodo[];
  // 브리핑이나 알림의 링크가 가리킨 할 일과 이유
  linkedTodoIds: readonly number[];
  linkedReason: WeatherRescheduleReason;
}

function getHazard(
  reason: WeatherRescheduleReason,
  headline: WeatherHeadline | null,
): WeatherRescheduleHazard {
  const isStormy = headline?.kind === 'todoWet' && headline.hazard === 'storm';
  return reason === 'rain' && isStormy ? 'storm' : reason;
}

/** 링크의 이유가 달라졌거나 낡아도 지금 브리핑을 따른다. 서버가 판단하지 못했으면 앱이 다시 판단하지 않고 비운다 */
export function createWeatherReschedule({
  reportBriefing,
  headline,
  forecastTodos,
  linkedTodoIds,
  linkedReason,
}: WeatherRescheduleSource): WeatherReschedule {
  if (reportBriefing == null) {
    return { reason: linkedReason, hazard: linkedReason, todos: [] };
  }
  const affected = createWeatherAffectedTodos(reportBriefing, forecastTodos).filter(
    (todo) => !todo.completed,
  );
  const linked = affected.filter((todo) => linkedTodoIds.includes(todo.todoId));
  const reason = reportBriefing.reason ?? linkedReason;
  return {
    reason,
    hazard: getHazard(reason, headline),
    todos: linked.length > 0 ? linked : affected,
  };
}

export const WeatherReschedulePolicy = {
  /** 그 할 일 하나를 뺀 나머지. 남은 것이 없으면 옮길 것이 없다 */
  getTodoIdsWithout(reschedule: WeatherReschedule, todoId: number) {
    return reschedule.todos.map((todo) => todo.todoId).filter((id) => id !== todoId);
  },

  /** 아직 지나지 않은 후보가 남아 지금 옮길 수 있는 할 일 */
  getMovableTodoIds(reschedule: WeatherReschedule, now: Instant): number[] {
    return reschedule.todos
      .filter((todo) => this.findNextOption(reschedule, todo.todoId, now) != null)
      .map((todo) => todo.todoId);
  },

  /** 고르는 사이 지난 선택을 바꿀 다음 후보. 서버 후보가 모두 지났으면 null이다 */
  findNextOption(
    reschedule: WeatherReschedule,
    todoId: number,
    now: Instant,
  ): WeatherRescheduleOption | null {
    const todo = reschedule.todos.find((candidate) => candidate.todoId === todoId);
    return todo?.rescheduleOptions.find((option) => filterByUpcomingOption(option, now)) ?? null;
  },
};
