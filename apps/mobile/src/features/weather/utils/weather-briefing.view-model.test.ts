import { toInstant } from '@src/shared/date/instant';

import {
  createBriefingDto,
  createBriefingTodo,
  createHourlySeries,
  createRescheduleOptionDto,
  createWeatherReport,
} from '../__tests__/weather-report.fixtures';
import type { WeatherBriefingTodo } from '../domains/weather-briefing.model';
import { type WeatherReport, WeatherReportPolicy } from '../domains/weather-report.model';
import { type BriefingViewPorts, getBriefingView } from './weather-briefing.view-model';

/** 서울 15:26. 16~17시(07:00Z~09:00Z) 비, 나머지는 맑다. */
const NOW = toInstant('2026-11-02T06:26:00.000Z');
const HOURLY = createHourlySeries('2026-11-02T06:00:00.000Z', [10, 70, 80, 20, 10, 30, 10, 10, 60]);
/** 서버가 16:30 할 일 1이 비와 겹친다고 보고 19시를 추천한다 */
const rainyReport = createWeatherReport({
  fetchedAt: '2026-11-02T06:20:00.000Z',
  hourly: HOURLY,
  briefing: createBriefingDto({
    reason: 'rain',
    affectedTodoIds: [1],
    rescheduleOptions: [
      {
        todoId: 1,
        options: [createRescheduleOptionDto('2026-11-02T10:00:00.000Z', { isRecommended: true })],
      },
    ],
  }),
  headline: {
    kind: 'todoWet',
    hazard: 'rain',
    precipitationChance: 70,
    window: { startsAt: '2026-11-02T07:00:00.000Z', endsAt: '2026-11-02T09:00:00.000Z' },
  },
});

const DEPS: BriefingViewPorts = {
  now: NOW,
  formatClock: (date) => `clock:${date}`,
  formatHour: (date) => `hour:${date}`,
  formatTemperature: (celsius) => `${celsius}°`,
  formatChance: (percent) => `${percent}%`,
};

function viewFor(report: WeatherReport, todos: WeatherBriefingTodo[]) {
  const briefing = WeatherReportPolicy.findBriefing(report, todos, NOW);
  if (briefing == null) {
    throw new Error('서버 브리핑이 있는 리포트여야 한다');
  }
  return getBriefingView(briefing, DEPS);
}

describe('getBriefingView', () => {
  it('비와 겹치는 할 일에는 서버가 추천한 마른 시각과 강수 확률을 붙이고 옮기기를 권한다', () => {
    // When
    const view = viewFor(rainyReport, [createBriefingTodo()]);

    // Then
    expect(view.headline).toEqual({ key: 'briefing.rainyOne' });
    expect(view.body).toBeNull();
    expect(view.rows[0]).toMatchObject({
      condition: 'RAIN',
      value: '70%',
      hazard: 'wet',
      advice: { key: 'briefing.dryAt', values: { time: 'clock:2026-11-02T10:00:00.000Z' } },
    });
    expect(view.action).toMatchObject({ kind: 'reschedule', reason: 'rain', todoIds: [1] });
  });

  it('눈과 겹치면 옮기는 대신 일찍 나가라고 적고, 할 일의 시각은 예보 칸이 아니라 벽시계 그대로 둔다', () => {
    // Given
    // 서머타임 시작일처럼 없는 02:30이 전환 뒤 순간(16:30 칸)으로 밀린 할 일
    const snowyReport = createWeatherReport({
      hourly: HOURLY,
      briefing: createBriefingDto({ reason: 'rain', affectedTodoIds: [1] }),
      headline: {
        kind: 'todoWet',
        hazard: 'snow',
        precipitationChance: 70,
        window: { startsAt: '2026-11-02T07:00:00.000Z', endsAt: '2026-11-02T09:00:00.000Z' },
      },
    });
    const shiftedTodo = createBriefingTodo({
      localTime: '02:30',
      scheduledAt: toInstant('2026-11-02T07:30:00.000Z'),
    });

    // When
    const view = viewFor(snowyReport, [shiftedTodo]);

    // Then
    expect(view.rows[0]).toMatchObject({
      advice: { key: 'briefing.snowy.advice' },
      isAdviceShown: true,
      todo: { localTime: '02:30' },
    });
    expect(view.action).toBeNull();
  });

  it('비와 겹친 할 일을 모두 끝냈으면 옮기기 버튼을 감춘다', () => {
    // When
    const view = viewFor(rainyReport, [createBriefingTodo({ completed: true })]);

    // Then
    expect(view.rows).toHaveLength(1);
    expect(view.action).toBeNull();
  });

  it('오늘 비가 오기 전에 할 일이 있으면 시작 시각만 알리고 줄마다 그 시각의 기온을 붙인다', () => {
    // Given
    const report = createWeatherReport({
      hourly: HOURLY,
      headline: { kind: 'wetLater', startsAt: '2026-11-02T09:00:00.000Z', isSnow: false },
    });

    // When
    const view = viewFor(report, [createBriefingTodo()]);

    // Then
    expect(view.headline).toEqual({
      key: 'briefing.rainLater.todayRain',
      values: { time: 'hour:2026-11-02T09:00:00.000Z' },
    });
    expect(view.body).toBeNull();
    expect(view.rows).toMatchObject([
      { advice: { key: 'briefing.rainLater.beforeRain' }, value: '12.4°', hazard: null },
    ]);
  });

  it('내일 눈이 오면 줄과 버튼, 제안할 할 일이 모두 눈을 말한다', () => {
    // Given
    const report = createWeatherReport({
      hourly: HOURLY,
      headline: { kind: 'wetTomorrow', dayPart: 'morning', isSnow: true },
    });

    // When
    const view = viewFor(report, [createBriefingTodo()]);

    // Then
    expect(view.rows).toMatchObject([{ advice: { key: 'briefing.rainLater.beforeTomorrowSnow' } }]);
    expect(view.action).toMatchObject({
      label: { key: 'briefing.rainLater.snowAction' },
      title: { key: 'briefing.rainLater.snowSuggestion' },
    });
  });

  it('할 일이 없고 오늘 늦게 비가 오면 그 전에 나갈 일을 끝내라고 하고 할 일 제안은 하지 않는다', () => {
    // Given
    const report = createWeatherReport({
      hourly: HOURLY,
      headline: { kind: 'wetLater', startsAt: '2026-11-02T07:00:00.000Z', isSnow: false },
    });

    // When
    const view = viewFor(report, []);

    // Then
    expect(view.headline).toEqual({
      key: 'briefing.rainLater.todayRain',
      values: { time: 'hour:2026-11-02T07:00:00.000Z' },
    });
    expect(view.body).toEqual({ key: 'briefing.rainLater.todayBody' });
    expect(view.rows).toEqual([]);
    expect(view.action).toBeNull();
  });

  it.each([
    { startsAt: '2026-11-02T06:26:00.000Z', isSnow: false, key: 'briefing.rainLater.nowRain' },
    { startsAt: '2026-11-02T06:20:00.000Z', isSnow: false, key: 'briefing.rainLater.nowRain' },
    { startsAt: '2026-11-02T06:20:00.000Z', isSnow: true, key: 'briefing.rainLater.nowSnow' },
  ])('$startsAt에 시작한 비·눈(눈 $isSnow)은 시작 시각 대신 $key로 알린다', (scenario) => {
    // Given
    const { startsAt, isSnow, key } = scenario;
    const report = createWeatherReport({
      hourly: HOURLY,
      headline: { kind: 'wetLater', startsAt, isSnow },
    });

    // When
    const view = viewFor(report, []);

    // Then
    expect(view.headline).toEqual({ key });
  });
});
