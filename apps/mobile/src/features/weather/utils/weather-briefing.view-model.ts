import type { WeatherCondition, WeatherRescheduleReason } from '@aido/api/vocabulary';
import { type Instant } from '@src/shared/date/instant';
import type { ParseKeys } from 'i18next';
import { match, P } from 'ts-pattern';

import type { HourRange } from '../domains/forecast-hour.model';
import {
  type WeatherBriefing,
  WeatherBriefingPolicy,
  type WeatherForecastTodo,
} from '../domains/weather-briefing.model';
import { getWeatherConditionLabelKey, toPrecipitationCondition } from './weather-labels.view-model';

/** 화면 문구 한 줄. 컴포넌트가 번역하며, 값에 다른 문구를 넣으면 그 문구도 번역해 넣는다. */
export interface BriefingCopy {
  key: ParseKeys<'weather'>;
  values?: Record<string, string | number | BriefingCopy>;
}

export interface BriefingRow {
  todo: WeatherForecastTodo;
  /** 그 시각의 날씨가 이 할 일에 뜻하는 것. 화면 읽기는 늘 읽는다 */
  advice: BriefingCopy;
  /** 옮기는 대신 따로 할 일이 있을 때만 시각 옆에 조언을 적는다 */
  isAdviceShown: boolean;
  condition: WeatherCondition;
  /** 비·눈과 겹치면 강수 확률, 아니면 기온 */
  value: string;
  /** 값이 피할 날씨를 말하면 그 날씨. 숫자의 색이 따른다 */
  hazard: 'wet' | 'heat' | null;
}

/** 날씨에 맞춰 제안하는 할 일의 계기. Analytics 값으로도 쓴다. */
export type TodoSuggestionReason = 'rain_later' | 'clear';

export type BriefingAction =
  | { kind: 'reschedule'; reason: WeatherRescheduleReason; label: BriefingCopy; todoIds: number[] }
  | {
      kind: 'suggestTodo';
      reason: TodoSuggestionReason;
      label: BriefingCopy;
      title: BriefingCopy;
      scheduledAt: Instant | null;
    };

export interface BriefingView {
  headline: BriefingCopy;
  /** 제목과 줄로 다 말하지 못할 때만 있다 */
  body: BriefingCopy | null;
  rows: BriefingRow[];
  action: BriefingAction | null;
}

/** 시각·기온 글자는 화면의 시간 형식·온도 단위를 따르므로 바깥에서 받는다. 예보 시각은 기기 시간대, 할 일 시각은 벽시계 그대로다. */
export interface BriefingViewPorts {
  now: Instant;
  formatClock: (date: Instant) => string;
  formatHour: (date: Instant) => string;
  formatTemperature: (celsius: number) => string;
  formatChance: (percent: number) => string;
}

export function getBriefingView(briefing: WeatherBriefing, deps: BriefingViewPorts): BriefingView {
  const { now, formatClock, formatHour, formatTemperature, formatChance } = deps;
  const range = (hours: HourRange): BriefingCopy => ({
    key: 'briefing.range',
    values: { start: formatHour(hours.startsAt), end: formatHour(hours.endsAt) },
  });
  const chance = (todo: WeatherForecastTodo) => formatChance(todo.hour.precipitationChance);
  const firstOption = (todo: WeatherForecastTodo) =>
    WeatherBriefingPolicy.findNextOptionStart(briefing, todo.todoId, now);
  const reschedule = (label: BriefingCopy): BriefingAction | null => {
    const suggestion = WeatherBriefingPolicy.findRescheduleSuggestion(briefing);
    return suggestion == null ? null : { kind: 'reschedule', ...suggestion, label };
  };

  return match(briefing)
    .returnType<BriefingView>()
    .with({ kind: 'rainy' }, ({ todos }): BriefingView => {
      const remainingTodos = todos.filter((todo) => !todo.completed);
      const hasDryTime = remainingTodos.some((todo) => firstOption(todo) != null);
      return {
        headline:
          todos.length === 1
            ? { key: 'briefing.rainyOne' }
            : { key: 'briefing.rainyMany', values: { count: todos.length } },
        body: hasDryTime || remainingTodos.length === 0 ? null : { key: 'briefing.takeUmbrella' },
        rows: todos.map((todo): BriefingRow => {
          const dryHour = firstOption(todo);
          return {
            todo,
            advice:
              dryHour == null
                ? { key: 'briefing.noDryTime' }
                : { key: 'briefing.dryAt', values: { time: formatClock(dryHour) } },
            isAdviceShown: false,
            condition: toPrecipitationCondition(todo.hour.precipitationType),
            value: chance(todo),
            hazard: 'wet',
          };
        }),
        // 옮길 시각이 없으면 시트를 열어도 고를 것이 없다
        action: hasDryTime ? reschedule({ key: 'briefing.reschedule' }) : null,
      };
    })
    .with({ kind: 'stormy' }, ({ todos, range: hours }): BriefingView => ({
      headline: { key: 'briefing.stormy.title' },
      body: { key: 'briefing.stormy.body', values: { range: range(hours) } },
      rows: todos.map((todo): BriefingRow => ({
        todo,
        advice: { key: 'briefing.stormy.advice' },
        isAdviceShown: true,
        condition: 'THUNDERSTORMS',
        value: chance(todo),
        hazard: 'wet',
      })),
      action: reschedule({ key: 'briefing.stormy.action' }),
    }))
    .with({ kind: 'snowy' }, ({ todos }): BriefingView => ({
      headline: { key: 'briefing.snowy.title' },
      body: null,
      rows: todos.map((todo): BriefingRow => ({
        todo,
        advice: { key: 'briefing.snowy.advice' },
        isAdviceShown: true,
        condition: 'SNOW',
        value: chance(todo),
        hazard: 'wet',
      })),
      action: null,
    }))
    .with({ kind: 'hot' }, ({ todos, range: hours, peakApparentTemperature }): BriefingView => ({
      headline: { key: 'briefing.hot.title' },
      body: {
        key: todos.some((todo) => firstOption(todo) != null)
          ? 'briefing.hot.body'
          : 'briefing.hot.bodyNoCoolTime',
        values: {
          range: range(hours),
          temperature: formatTemperature(peakApparentTemperature),
        },
      },
      rows: todos.map((todo): BriefingRow => {
        const cool = firstOption(todo);
        return {
          todo,
          advice:
            cool == null
              ? { key: 'briefing.hot.noCoolTime' }
              : { key: 'briefing.hot.coolAt', values: { time: formatHour(cool) } },
          isAdviceShown: false,
          condition: 'CLEAR',
          value: formatTemperature(todo.hour.apparentTemperature),
          hazard: 'heat',
        };
      }),
      action: reschedule({ key: 'briefing.hot.action' }),
    }))
    .with({ kind: 'rainLater' }, ({ todos, timing, isSnow }): BriefingView => {
      const isTomorrow = timing.day === 'tomorrow';
      const hasStarted = WeatherBriefingPolicy.hasWetStarted(briefing, now);
      return {
        headline: match({ timing, hasStarted })
          .returnType<BriefingCopy>()
          .with({ hasStarted: true }, () => ({
            key: isSnow ? 'briefing.rainLater.nowSnow' : 'briefing.rainLater.nowRain',
          }))
          .with({ timing: { day: 'today' } }, ({ timing: { startsAt } }) => ({
            key: isSnow ? 'briefing.rainLater.todaySnow' : 'briefing.rainLater.todayRain',
            values: { time: formatHour(startsAt) },
          }))
          .with({ timing: { day: 'tomorrow', dayPart: null } }, () => ({
            key: isSnow
              ? 'briefing.rainLater.tomorrowSnowDay'
              : 'briefing.rainLater.tomorrowRainDay',
          }))
          .with(
            { timing: { day: 'tomorrow', dayPart: P.nonNullable } },
            ({ timing: { dayPart } }) => ({
              key: isSnow ? 'briefing.rainLater.tomorrowSnow' : 'briefing.rainLater.tomorrowRain',
              values: { dayPart: { key: `briefing.dayPart.${dayPart}` } },
            }),
          )
          .exhaustive(),
        body: match({ hasStarted, isTomorrow, hasTodos: todos.length > 0 })
          .returnType<BriefingCopy | null>()
          .with({ hasStarted: true }, () => ({
            key: isSnow ? 'briefing.rainLater.nowSnowBody' : 'briefing.rainLater.nowBody',
          }))
          .with({ isTomorrow: true }, () => ({
            key: isSnow ? 'briefing.rainLater.tomorrowSnowBody' : 'briefing.rainLater.tomorrowBody',
          }))
          // 줄마다 비·눈 오기 전인 것이 보여 할 일이 없을 때만 적는다
          .with({ hasTodos: true }, () => null)
          .with({ hasTodos: false }, () => ({ key: 'briefing.rainLater.todayBody' }))
          .exhaustive(),
        rows: todos.map((todo): BriefingRow => ({
          todo,
          advice: {
            key: match({ isTomorrow, isSnow })
              .returnType<BriefingCopy['key']>()
              .with(
                { isTomorrow: true, isSnow: true },
                () => 'briefing.rainLater.beforeTomorrowSnow',
              )
              .with({ isTomorrow: true }, () => 'briefing.rainLater.beforeTomorrowRain')
              .with({ isSnow: true }, () => 'briefing.rainLater.beforeSnow')
              .with({ isTomorrow: false }, () => 'briefing.rainLater.beforeRain')
              .exhaustive(),
          },
          isAdviceShown: false,
          condition: todo.hour.condition,
          value: formatTemperature(todo.hour.temperature),
          hazard: null,
        })),
        action: isTomorrow
          ? {
              kind: 'suggestTodo',
              reason: 'rain_later',
              label: {
                key: isSnow ? 'briefing.rainLater.snowAction' : 'briefing.rainLater.action',
              },
              title: {
                key: isSnow ? 'briefing.rainLater.snowSuggestion' : 'briefing.rainLater.suggestion',
              },
              scheduledAt: null,
            }
          : null,
      };
    })
    .with({ kind: 'clear' }, ({ todos, range: hours, suggestedStartAt }): BriefingView => ({
      headline: { key: 'briefing.clear.title', values: { range: range(hours) } },
      body: null,
      rows: todos.map((todo): BriefingRow => ({
        todo,
        advice: {
          key: WeatherBriefingPolicy.isTodoInClearWindow(briefing, todo)
            ? 'briefing.clear.bestTime'
            : 'briefing.clear.noRain',
        },
        isAdviceShown: false,
        condition: todo.hour.condition,
        value: formatTemperature(todo.hour.temperature),
        hazard: null,
      })),
      action:
        suggestedStartAt == null
          ? null
          : {
              kind: 'suggestTodo',
              reason: 'clear',
              label: {
                key: 'briefing.clear.action',
                values: { time: formatHour(suggestedStartAt) },
              },
              title: { key: 'briefing.clear.suggestion' },
              scheduledAt: suggestedStartAt,
            },
    }))
    .with(
      { kind: 'tomorrowMorning' },
      ({ temperatureMin, temperatureMax, isChilly }): BriefingView => ({
        headline: {
          key: isChilly ? 'briefing.tomorrowMorning.chillyTitle' : 'briefing.tomorrowMorning.title',
          values: { temperature: formatTemperature(temperatureMin) },
        },
        body: {
          key: isChilly ? 'briefing.tomorrowMorning.chillyBody' : 'briefing.tomorrowMorning.body',
          values: { temperature: formatTemperature(temperatureMax) },
        },
        rows: [],
        action: null,
      }),
    )
    .with({ kind: 'dry' }, ({ todos }): BriefingView => ({
      headline: { key: 'briefing.dry' },
      body: null,
      rows: todos.map((todo): BriefingRow => ({
        todo,
        advice: { key: getWeatherConditionLabelKey(todo.hour.condition) },
        isAdviceShown: false,
        condition: todo.hour.condition,
        value: formatTemperature(todo.hour.temperature),
        hazard: null,
      })),
      action: null,
    }))
    .with({ kind: 'noScheduledTodos' }, (): BriefingView => ({
      headline: { key: 'briefing.noScheduledTodos' },
      body: null,
      rows: [],
      action: null,
    }))
    .exhaustive();
}
