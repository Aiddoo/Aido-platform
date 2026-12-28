/**
 * @jest-environment <rootDir>/jest.time-zone-environment.cjs
 * @time-zone Asia/Seoul
 */

import '@src/shared/i18n/init';
import { updateTodoSchedulesSchema } from '@aido/api/contracts/todo/v1';
import type { WeatherReportResponse } from '@aido/api/contracts/weather/v2';
import { ErrorCode } from '@aido/api/errors';
import type { WeatherRescheduleReason } from '@aido/api/vocabulary';
import type { HttpClient } from '@src/core/ports/http-client';
import { createPreference } from '@src/features/identity/preference/__tests__/preference.fixtures';
import { PREFERENCE_QUERY_KEYS } from '@src/features/identity/preference/queries/preference-query-keys';
import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { createTodoApiError } from '@src/features/planning/todo/__tests__/todo.fixtures';
import { countGetRequests } from '@src/features/planning/todo/__tests__/todo.test-utils';
import { useGetTodosByDateQueryOptions } from '@src/features/planning/todo/queries/todo.queries';
import type { TodoResponse } from '@src/features/planning/todo/schemas/todo-response.schema';
import { MINUTE_MS, SECOND_MS } from '@src/shared/constants/time-units';
import { fail, ok } from '@src/shared/errors';
import { ServerError } from '@src/shared/errors/infra-error';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import {
  createAnalyticsStub,
  createTestDi,
  getTrackedEvents,
  silenceConsole,
} from '@src/testing/core';
import { layoutSheetRoute } from '@src/testing/layout';
import { renderAppRoute } from '@src/testing/render-route-hook';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { useQuery } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { partition } from 'es-toolkit';
import { router, Stack } from 'expo-router';
import type { JSX } from 'react';
import { View } from 'react-native';

import WeatherScreen from '../../../../app/(app)/weather/index';
import WeatherRescheduleSheetRoute from '../../../../app/(app)/weather/reschedule';
import { useGetWeatherReportQueryOptions } from '../queries/weather.queries';
import {
  createAffectedBriefingDto,
  createBriefingDto,
  createHourlySeries,
  createRescheduleOptionDto,
  createWeatherReportDto,
} from './weather-report.fixtures';
import {
  createTodayTodoDto,
  createWeatherHttpClient,
  REPORT_PATH,
  respondWeather,
  TODOS_PATH,
  WEATHER_NOW,
  WEATHER_TODAY,
} from './weather.test-utils';

jest.unmock('expo-router');

setupFakeTimersPerTest({ now: WEATHER_NOW });

/** 서울 16:30 산책, 17:10 장보기가 16~18시 비와 겹친다. 20시 빨래는 겹치지 않는다 */
const WALK = createTodayTodoDto({ id: 7, title: '산책', localTime: '16:30' });
const GROCERY = createTodayTodoDto({ id: 8, title: '장보기', localTime: '17:10' });
const LAUNDRY = createTodayTodoDto({ id: 9, title: '빨래', localTime: '20:00' });

/** 서울 18시(추천)·19시 */
const EVENING_OPTIONS = [
  createRescheduleOptionDto('2026-11-02T09:00:00.000Z', { isRecommended: true }),
  createRescheduleOptionDto('2026-11-02T10:00:00.000Z', { apparentTemperature: 7.4 }),
];

/** 서버가 산책·장보기가 날씨와 겹친다고 판단한 브리핑 */
function createWalkAndGroceryBriefingDto(reason: WeatherRescheduleReason) {
  return createAffectedBriefingDto([WALK, GROCERY], reason, EVENING_OPTIONS);
}

function createRainyReportDto(overrides: Partial<WeatherReportResponse> = {}) {
  return createWeatherReportDto({
    hourly: createHourlySeries('2026-11-02T06:00:00.000Z', [10, 70, 80, 20, 10, 10]),
    briefing: createWalkAndGroceryBriefingDto('rain'),
    headline: {
      kind: 'todoWet',
      hazard: 'rain',
      precipitationChance: 70,
      window: { startsAt: '2026-11-02T07:00:00.000Z', endsAt: '2026-11-02T09:00:00.000Z' },
    },
    ...overrides,
  });
}

/** 시트가 읽을 조회를 먼저 받아 둔 날씨 화면 자리 */
function LoadedWeather() {
  useQuery(useGetWeatherReportQueryOptions());
  useQuery(useGetTodosByDateQueryOptions({ date: useTodayKey() }));
  useQuery(useGetPreferenceQueryOptions());
  return null;
}

interface OpenSheetOptions {
  /** 알림·브리핑이 여는 옮기기 링크의 query */
  link: string;
  report?: WeatherReportResponse | (() => Promise<never>);
  todos?: readonly TodoResponse[];
  /** 시트 아래에 놓이는 화면 */
  background?: () => JSX.Element | null;
}

/** 날씨 화면 위에 옮기기 시트를 링크로 연다. 시트 route 모달은 크기를 받은 뒤 내용을 그린다 */
async function openSheet({
  link,
  report = createRainyReportDto(),
  todos = [WALK, GROCERY, LAUNDRY],
  background,
}: OpenSheetOptions) {
  const httpClient = createWeatherHttpClient({
    report: typeof report === 'function' ? report : ok(report),
    todos,
  });
  const analytics = createAnalyticsStub();
  const route = await renderAppRoute(
    {
      _layout: () => <Stack screenOptions={{ animation: 'none' }} />,
      'weather/index': background ?? (() => null),
      'weather/reschedule': () => (
        <View testID="sheet-route">
          <WeatherRescheduleSheetRoute />
        </View>
      ),
    },
    {
      url: background == null ? `/weather/reschedule?${link}` : '/weather',
      di: createTestDi({ ports: { httpClient, analytics } }),
      withLocalDate: true,
    },
  );
  if (background != null) {
    await act(() => router.push(`/weather/reschedule?${link}`));
  }
  // 틀린 링크는 시트 route를 그리지 않고 떠난다
  const sheetRoute = screen.queryByTestId('sheet-route');
  if (sheetRoute != null) {
    await layoutSheetRoute(sheetRoute);
  }
  return { httpClient, analytics, route };
}

const SCHEDULES_PATH = 'v1/todos/schedules';

/** 서버가 지웠다고 답할 할 일(skippedTodoIds)을 빼고 모두 옮긴다. 다시 받은 목록에는 옮긴 시각이 담긴다 */
function respondScheduleUpdates(
  httpClient: jest.Mocked<HttpClient>,
  { skippedTodoIds = [] }: { skippedTodoIds?: readonly number[] } = {},
) {
  httpClient.patch.mockImplementation(async (url, body) => {
    if (url !== SCHEDULES_PATH) {
      throw new Error(`respondScheduleUpdates: ${url} 응답을 정하지 않았습니다`);
    }
    const [skipped, moved] = partition(updateTodoSchedulesSchema.parse(body).items, ({ todoId }) =>
      skippedTodoIds.includes(todoId),
    );
    const todos = [WALK, GROCERY, LAUNDRY].map((todo) => {
      const localTime = moved.find(({ todoId }) => todoId === todo.id)?.scheduledTime;
      return localTime == null
        ? todo
        : createTodayTodoDto({ id: todo.id, title: todo.title, localTime });
    });
    respondWeather(httpClient, { report: ok(createRainyReportDto()), todos });
    return ok({
      movedTodoIds: moved.map(({ todoId }) => todoId),
      skipped: skipped.map(({ todoId }) => ({ todoId, code: ErrorCode.TODO_0801 })),
    });
  });
}

function getScheduleRequests(httpClient: jest.Mocked<HttpClient>) {
  return httpClient.patch.mock.calls.map(([url, body]) => [url, body]);
}

/** 오늘 그 시각으로 바꾸는 요청의 한 줄 */
function toScheduleItem(todoId: number, scheduledTime: string) {
  return { todoId, startDate: WEATHER_TODAY, endDate: null, scheduledTime };
}

function getSubmitButton(count: number) {
  return screen.getByRole('button', { name: `${count}개 옮기기` });
}

/** 버튼은 목록이 받은 값을 읽어 목록보다 한 박자 늦게 센다 */
function findSubmitButton(count: number) {
  return screen.findByRole('button', { name: `${count}개 옮기기` });
}

describe('WeatherRescheduleSheetRoute', () => {
  describe('열기', () => {
    it('알림·브리핑 링크가 가리킨 할 일을 추천 시각이 골라진 채로 보이고 조회는 한 번씩만 한다', async () => {
      // When
      const { httpClient } = await openSheet({ link: 'todoIds=7,8&reason=rain' });

      // Then
      expect(await screen.findByText('비 피해서 시간 옮기기')).toBeOnTheScreen();
      expect(screen.getByText('산책')).toBeOnTheScreen();
      expect(screen.getByText('장보기')).toBeOnTheScreen();
      expect(screen.queryByText('빨래')).not.toBeOnTheScreen();
      expect(
        screen.getAllByRole('radio', { name: '오후 6:00, 강수 확률 10%', checked: true }),
      ).toHaveLength(2);
      expect(await findSubmitButton(2)).toBeEnabled();
      expect(countGetRequests(httpClient)[REPORT_PATH]).toBe(1);
      expect(countGetRequests(httpClient)[TODOS_PATH]).toBe(1);
      expect(countGetRequests(httpClient)['v1/auth/preference']).toBe(1);
    });

    it('시트를 연 채 24시간제로 바꿔도 직접 고른 시각과 다른 할 일의 추천 시각을 유지한다', async () => {
      // Given
      const { route } = await openSheet({ link: 'todoIds=7,8&reason=rain' });
      const [seven] = await screen.findAllByRole('radio', { name: '오후 7:00, 강수 확률 10%' });
      if (seven == null) {
        throw new Error('오후 7시 후보가 없습니다');
      }
      await fireEvent.press(seven);

      // When
      await act(() => {
        route.queryClient.setQueryData(
          PREFERENCE_QUERY_KEYS.current(),
          createPreference({ timeFormat: 'TWENTY_FOUR_HOUR' }),
        );
      });

      // Then
      expect(
        await screen.findByRole('radio', { name: '19:00, 강수 확률 10%', checked: true }),
      ).toBeOnTheScreen();
      expect(
        screen.getByRole('radio', { name: '18:00, 강수 확률 10%', checked: true }),
      ).toBeOnTheScreen();
      expect(getSubmitButton(2)).toBeEnabled();
    });

    it('날씨를 받지 못하면 시트 안에서 안내하고, 다시 시도하면 옮기기 버튼까지 돌아온다', async () => {
      // Given
      silenceConsole('error');
      const { httpClient } = await openSheet({
        link: 'todoIds=7,8&reason=rain',
        report: () => Promise.reject(new ServerError(503)),
      });
      // 리포트는 두 번까지 다시 시도한 뒤에 실패를 알린다
      await act(() => jest.advanceTimersByTimeAsync(10 * SECOND_MS));
      const retry = await screen.findByRole('button', { name: '다시 시도' });
      expect(screen.queryByRole('button', { name: /옮기기$/ })).not.toBeOnTheScreen();
      respondWeather(httpClient, { report: ok(createRainyReportDto()), todos: [WALK, GROCERY] });

      // When
      await fireEvent.press(retry);

      // Then
      await waitFor(() => expect(getSubmitButton(2)).toBeEnabled());
    });

    it('다시 시도해도 날씨를 받지 못하면 불러오는 중에 머물지 않고 다시 안내한다', async () => {
      // Given
      silenceConsole('error');
      const { httpClient } = await openSheet({
        link: 'todoIds=7,8&reason=rain',
        report: () => Promise.reject(new ServerError(503)),
        background: WeatherScreen,
      });
      await act(() => jest.advanceTimersByTimeAsync(10 * SECOND_MS));
      const retry = await screen.findByRole('button', { name: '다시 시도' });
      const requestCount = countGetRequests(httpClient)[REPORT_PATH] ?? 0;

      // When
      await fireEvent.press(retry);
      expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeOnTheScreen();
      await act(() => jest.advanceTimersByTimeAsync(10 * SECOND_MS));

      // Then
      expect(await screen.findByRole('button', { name: '다시 시도' })).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: '문의하기' })).toBeOnTheScreen();
      expect(countGetRequests(httpClient)[REPORT_PATH]).toBeGreaterThan(requestCount);
    });

    it('날씨 화면이 받아 둔 리포트로 열어도 버튼이 추천 시각이 골라진 할 일을 센다', async () => {
      // When
      await openSheet({ link: 'todoIds=7,8&reason=rain', background: LoadedWeather });

      // Then
      expect(
        await screen.findAllByRole('radio', { name: '오후 6:00, 강수 확률 10%', checked: true }),
      ).toHaveLength(2);
      expect(await findSubmitButton(2)).toBeEnabled();
    });

    it('링크가 일부만 가리키면 그 할 일만 보인다', async () => {
      // When
      await openSheet({ link: 'todoIds=8&reason=rain' });

      // Then
      expect(await screen.findByText('장보기')).toBeOnTheScreen();
      expect(screen.queryByText('산책')).not.toBeOnTheScreen();
      expect(await findSubmitButton(1)).toBeEnabled();
    });

    it('이유가 없는 옛 링크는 비를 피하는 시트로 연다', async () => {
      // When
      await openSheet({ link: 'todoIds=7' });

      // Then
      expect(await screen.findByText('비 피해서 시간 옮기기')).toBeOnTheScreen();
      expect(await findSubmitButton(1)).toBeEnabled();
    });

    it('링크의 이유가 지금 브리핑과 다르면 지금 브리핑의 이유로 안내한다', async () => {
      // Given
      const report = createRainyReportDto({ briefing: createWalkAndGroceryBriefingDto('heat') });

      // When
      await openSheet({ link: 'todoIds=7,8&reason=rain', report });

      // Then
      expect(await screen.findByText('더 선선한 시간으로 옮기기')).toBeOnTheScreen();
      expect(screen.getAllByRole('radio', { name: '오후 7:00, 체감 7°' })).toHaveLength(2);
    });

    it('지금 브리핑이 낙뢰를 알리면 낙뢰를 피하는 시트로 연다', async () => {
      // Given
      const report = createRainyReportDto({
        headline: {
          kind: 'todoWet',
          hazard: 'storm',
          precipitationChance: 70,
          window: { startsAt: '2026-11-02T07:00:00.000Z', endsAt: '2026-11-02T09:00:00.000Z' },
        },
      });

      // When
      await openSheet({ link: 'todoIds=7,8&reason=rain', report });

      // Then
      expect(await screen.findByText('낙뢰 피해서 시간 옮기기')).toBeOnTheScreen();
    });

    it('완료한 할 일은 옮길 목록에서 뺀다', async () => {
      // When
      await openSheet({
        link: 'todoIds=7,8&reason=rain',
        todos: [WALK, { ...GROCERY, completed: true, completedAt: '2026-11-02T05:00:00.000Z' }],
      });

      // Then
      expect(await screen.findByText('산책')).toBeOnTheScreen();
      expect(screen.queryByText('장보기')).not.toBeOnTheScreen();
      expect(await findSubmitButton(1)).toBeEnabled();
    });

    it('옮길 시각 후보가 없는 할 일은 피할 시간이 없다고 알리고 세지 않는다', async () => {
      // Given
      const report = createRainyReportDto({
        briefing: createBriefingDto({
          reason: 'rain',
          affectedTodoIds: [WALK.id, GROCERY.id],
          rescheduleOptions: [{ todoId: WALK.id, options: EVENING_OPTIONS }],
        }),
      });

      // When
      await openSheet({ link: 'todoIds=7,8&reason=rain', report });

      // Then
      expect(await screen.findByText('오늘은 비를 피할 시간이 없어요')).toBeOnTheScreen();
      expect(await findSubmitButton(1)).toBeEnabled();
    });

    it('지금 날씨와 겹치는 할 일이 없으면 옮길 할 일을 찾지 못했다고 알리고 닫기만 둔다', async () => {
      // When
      await openSheet({
        link: 'todoIds=7,8&reason=rain',
        report: createWeatherReportDto(),
      });

      // Then
      expect(await screen.findByText('옮길 할 일을 찾지 못했어요')).toBeOnTheScreen();
      expect(await screen.findByRole('button', { name: '닫기' })).toBeEnabled();
      expect(screen.queryByRole('button', { name: '0개 옮기기' })).not.toBeOnTheScreen();
    });

    it('할 일 id가 없는 링크는 시트를 열지 않고 날씨 화면으로 돌린다', async () => {
      // When
      const { route } = await openSheet({ link: 'reason=rain' });

      // Then
      await waitFor(() => expect(route.getPathname()).toBe('/weather'));
    });

    // 버튼은 링크의 할 일 id가 아니라 목록이 보이는 할 일을 센다. 링크가 낡으면 둘이 다르다
    it('링크의 할 일이 낡아 지금 영향받는 할 일을 모두 보일 때 옮기기 버튼도 그 할 일들을 센다', async () => {
      // When
      await openSheet({ link: 'todoIds=99&reason=rain' });

      // Then
      expect(await screen.findByText('산책')).toBeOnTheScreen();
      expect(screen.getByText('장보기')).toBeOnTheScreen();
      expect(await findSubmitButton(2)).toBeEnabled();
    });
  });

  describe('하나 빼기', () => {
    it('그대로 두기를 누른 할 일은 목록과 링크에서 빠지고 버튼이 남은 수를 센다', async () => {
      // Given
      const { route } = await openSheet({ link: 'todoIds=7,8&reason=rain' });
      const [keepWalk] = await screen.findAllByRole('button', {
        name: '이 할 일은 그대로 두기',
      });
      if (keepWalk == null) {
        throw new Error('그대로 두기 버튼이 없습니다');
      }

      // When
      await fireEvent.press(keepWalk);

      // Then
      await waitFor(() => expect(screen.queryByText('산책')).not.toBeOnTheScreen());
      expect(screen.getByText('장보기')).toBeOnTheScreen();
      expect(await findSubmitButton(1)).toBeEnabled();
      expect(route.getPathnameWithParams()).toBe('/weather/reschedule?todoIds=8&reason=rain');
    });

    it('마지막 하나까지 빼면 시트를 닫고 날씨 화면으로 돌아간다', async () => {
      // Given
      const { route, httpClient } = await openSheet({ link: 'todoIds=8&reason=rain' });

      // When
      await fireEvent.press(await screen.findByRole('button', { name: '이 할 일은 그대로 두기' }));

      // Then
      await waitFor(() => expect(route.getPathname()).toBe('/weather'));
      expect(httpClient.patch).not.toHaveBeenCalled();
    });

    it('그대로 두기로 하나를 뺀 뒤 옮기면 남은 할 일만 요청에 실린다', async () => {
      // Given
      const { httpClient, analytics, route } = await openSheet({
        link: 'todoIds=7,8&reason=rain',
      });
      respondScheduleUpdates(httpClient);
      const [keepWalk] = await screen.findAllByRole('button', {
        name: '이 할 일은 그대로 두기',
      });
      if (keepWalk == null) {
        throw new Error('그대로 두기 버튼이 없습니다');
      }
      await fireEvent.press(keepWalk);
      await waitFor(() => expect(screen.queryByText('산책')).not.toBeOnTheScreen());

      // When
      await fireEvent.press(await findSubmitButton(1));

      // Then
      await waitFor(() => expect(route.getPathname()).toBe('/weather'));
      expect(getScheduleRequests(httpClient)).toEqual([
        [SCHEDULES_PATH, { items: [toScheduleItem(8, '18:00')] }],
      ]);
      expect(getTrackedEvents(analytics, 'weather_reschedule_applied')).toEqual([
        { moved_count: 1, reason: 'rain' },
      ]);
    });

    it('뺀 할 일이 리포트를 다시 받아 목록에 돌아오면 전에 고른 시각이 아니라 추천 시각으로 다시 센다', async () => {
      // Given
      const { httpClient, route } = await openSheet({ link: 'todoIds=7,8&reason=rain' });
      respondScheduleUpdates(httpClient);
      const [walkAtSeven] = await screen.findAllByRole('radio', {
        name: '오후 7:00, 강수 확률 10%',
      });
      const [keepWalk] = screen.getAllByRole('button', {
        name: '이 할 일은 그대로 두기',
      });
      if (walkAtSeven == null || keepWalk == null) {
        throw new Error('산책 칸이 없습니다');
      }
      await fireEvent.press(walkAtSeven);
      await fireEvent.press(keepWalk);
      await waitFor(() => expect(screen.queryByText('산책')).not.toBeOnTheScreen());

      // When
      // 남긴 장보기는 더 영향받지 않고 뺀 산책만 영향받는다. 링크의 할 일이 낡아 지금 영향받는 산책을 다시 보인다
      const walkOnly = createBriefingDto({
        reason: 'rain',
        affectedTodoIds: [WALK.id],
        rescheduleOptions: [{ todoId: WALK.id, options: EVENING_OPTIONS }],
      });
      respondWeather(httpClient, {
        report: ok(createRainyReportDto({ briefing: walkOnly })),
        todos: [WALK, GROCERY, LAUNDRY],
      });
      await act(() => route.queryClient.refetchQueries());

      // Then
      expect(await screen.findByText('산책')).toBeOnTheScreen();
      expect(screen.queryByText('장보기')).not.toBeOnTheScreen();
      expect(
        screen.getByRole('radio', { name: '오후 6:00, 강수 확률 10%', checked: true }),
      ).toBeOnTheScreen();

      // When
      await fireEvent.press(await findSubmitButton(1));

      // Then
      await waitFor(() => expect(httpClient.patch).toHaveBeenCalledTimes(1));
      expect(getScheduleRequests(httpClient)).toEqual([
        [SCHEDULES_PATH, { items: [toScheduleItem(7, '18:00')] }],
      ]);
    });
  });

  describe('옮기기', () => {
    it('고른 시각들을 요청 하나로 보내고, 목록과 리포트를 다시 받은 뒤 닫는다', async () => {
      // Given
      const { httpClient, analytics, route } = await openSheet({
        link: 'todoIds=7,8&reason=rain',
      });
      respondScheduleUpdates(httpClient);
      const [walkAtSeven] = await screen.findAllByRole('radio', {
        name: '오후 7:00, 강수 확률 10%',
      });
      if (walkAtSeven == null) {
        throw new Error('오후 7시 후보가 없습니다');
      }
      await fireEvent.press(walkAtSeven);

      // When
      await fireEvent.press(await findSubmitButton(2));

      // Then
      await waitFor(() => expect(route.getPathname()).toBe('/weather'));
      expect(getScheduleRequests(httpClient)).toEqual([
        [SCHEDULES_PATH, { items: [toScheduleItem(7, '19:00'), toScheduleItem(8, '18:00')] }],
      ]);
      expect(screen.getAllByText('할 일 2개를 옮겼어요')).not.toHaveLength(0);
      expect(getTrackedEvents(analytics, 'weather_reschedule_applied')).toEqual([
        {
          moved_count: 2,
          reason: 'rain',
        },
      ]);
      expect(countGetRequests(httpClient)[TODOS_PATH]).toBe(2);
      expect(countGetRequests(httpClient)[REPORT_PATH]).toBe(2);
    });

    it('옮기기를 같은 프레임에 두 번 눌러도 일정 변경은 한 번만 보낸다', async () => {
      // Given
      const { httpClient, analytics } = await openSheet({ link: 'todoIds=7,8&reason=rain' });
      respondScheduleUpdates(httpClient);
      await screen.findByText('산책');
      const submit = await findSubmitButton(2);

      // When
      await act(async () => {
        await fireEvent.press(submit);
        await fireEvent.press(submit);
      });

      // Then
      await waitFor(() => expect(screen.getAllByText('할 일 2개를 옮겼어요')).not.toHaveLength(0));
      expect(httpClient.patch).toHaveBeenCalledTimes(1);
      expect(getTrackedEvents(analytics, 'weather_reschedule_applied')).toEqual([
        { moved_count: 2, reason: 'rain' },
      ]);
    });

    it('되돌리기를 누르면 옮기기 전 날짜와 시각을 요청 하나로 다시 저장한다', async () => {
      // Given
      const { httpClient, analytics } = await openSheet({ link: 'todoIds=7,8&reason=rain' });
      respondScheduleUpdates(httpClient);
      await screen.findByText('산책');
      await fireEvent.press(await findSubmitButton(2));
      const [undo] = await screen.findAllByText('되돌리기');
      if (undo == null) {
        throw new Error('되돌리기 버튼이 없습니다');
      }
      httpClient.patch.mockClear();

      // When
      await fireEvent.press(undo);

      // Then
      await waitFor(() =>
        expect(screen.getAllByText('원래 시간으로 되돌렸어요')).not.toHaveLength(0),
      );
      expect(getScheduleRequests(httpClient)).toEqual([
        [SCHEDULES_PATH, { items: [toScheduleItem(7, '16:30'), toScheduleItem(8, '17:10')] }],
      ]);
      expect(getTrackedEvents(analytics, 'weather_reschedule_undone')).toEqual([
        {
          moved_count: 2,
          reason: 'rain',
        },
      ]);
    });

    it('시트를 연 채 고른 시각이 지나면 옮기지 않고 다음 후보로 바꿔 다시 확인받는다', async () => {
      // Given
      // 서울 16시(추천)·18시 후보. 15:26에 열어 16:06까지 둔다
      const options = [
        createRescheduleOptionDto('2026-11-02T07:00:00.000Z', { isRecommended: true }),
        createRescheduleOptionDto('2026-11-02T09:00:00.000Z'),
      ];
      const report = createRainyReportDto({
        briefing: createBriefingDto({
          reason: 'rain',
          affectedTodoIds: [WALK.id],
          rescheduleOptions: [{ todoId: WALK.id, options }],
        }),
      });
      const { httpClient, route } = await openSheet({ link: 'todoIds=7&reason=rain', report });
      respondScheduleUpdates(httpClient);
      expect(
        await screen.findByRole('radio', { name: '오후 4:00, 강수 확률 10%', checked: true }),
      ).toBeOnTheScreen();
      await act(() => jest.advanceTimersByTimeAsync(40 * MINUTE_MS));

      // When
      await fireEvent.press(await findSubmitButton(1));

      // Then
      expect(
        await screen.findAllByText('시간이 지나 다른 시간으로 바꿨어요. 확인하고 다시 눌러주세요'),
      ).not.toHaveLength(0);
      expect(httpClient.patch).not.toHaveBeenCalled();
      expect(
        screen.getByRole('radio', { name: '오후 6:00, 강수 확률 10%', checked: true }),
      ).toBeOnTheScreen();

      // When
      // 안내를 읽고 바뀐 시각을 확인한 뒤 다시 누른다
      await act(() => jest.advanceTimersByTimeAsync(SECOND_MS));
      await fireEvent.press(await findSubmitButton(1));

      // Then
      await waitFor(() => expect(route.getPathname()).toBe('/weather'));
      expect(getScheduleRequests(httpClient)).toEqual([
        [SCHEDULES_PATH, { items: [toScheduleItem(7, '18:00')] }],
      ]);
    });

    it('요청이 실패하면 시트를 닫지 않고 한 번만 알린다', async () => {
      // Given
      const { httpClient, analytics, route } = await openSheet({
        link: 'todoIds=7,8&reason=rain',
      });
      httpClient.patch.mockResolvedValue(fail(createTodoApiError({ status: 500 })));
      await screen.findByText('산책');

      // When
      await fireEvent.press(await findSubmitButton(2));

      // Then
      await waitFor(() => expect(httpClient.patch).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(getSubmitButton(2)).toBeEnabled());
      expect(route.getPathname()).toBe('/weather/reschedule');
      expect(screen.queryByText('할 일 2개를 옮겼어요')).not.toBeOnTheScreen();
      expect(analytics.trackEvent).not.toHaveBeenCalledWith(
        'weather_reschedule_applied',
        expect.anything(),
      );
    });

    it('일부만 옮겨지면 옮긴 수와 못 옮긴 수를 까닭과 함께 알리고 닫는다', async () => {
      // Given
      const { httpClient, analytics, route } = await openSheet({
        link: 'todoIds=7,8&reason=rain',
      });
      respondScheduleUpdates(httpClient, { skippedTodoIds: [GROCERY.id] });
      await screen.findByText('산책');

      // When
      await fireEvent.press(await findSubmitButton(2));

      // Then
      await waitFor(() => expect(route.getPathname()).toBe('/weather'));
      expect(screen.getAllByText('할 일 1개를 옮기고 1개는 못 옮겼어요')).not.toHaveLength(0);
      expect(screen.getAllByText('할 일을 찾을 수 없어요')).not.toHaveLength(0);
      expect(getTrackedEvents(analytics, 'weather_reschedule_applied')).toEqual([
        { moved_count: 1, reason: 'rain' },
      ]);
    });

    it('옮긴 뒤 다시 고친 할 일은 되돌리지 않고, 되돌릴 것이 없으면 요청 없이 알린다', async () => {
      // Given
      const { httpClient, route } = await openSheet({ link: 'todoIds=7&reason=rain' });
      respondScheduleUpdates(httpClient);
      await screen.findByText('산책');
      await fireEvent.press(await findSubmitButton(1));
      const [undo] = await screen.findAllByText('되돌리기');
      if (undo == null) {
        throw new Error('되돌리기 버튼이 없습니다');
      }
      httpClient.patch.mockClear();
      respondWeather(httpClient, {
        report: ok(createRainyReportDto()),
        todos: [createTodayTodoDto({ id: 7, title: '산책', localTime: '21:00' })],
      });
      await act(() => route.queryClient.refetchQueries());

      // When
      await fireEvent.press(undo);

      // Then
      await waitFor(() =>
        expect(
          screen.getAllByText('그사이 날짜나 시간이 바뀌어 되돌리지 않았어요'),
        ).not.toHaveLength(0),
      );
      expect(httpClient.patch).not.toHaveBeenCalled();
    });

    it('일부만 옮긴 것을 되돌리면 옮긴 할 일만 되돌린다', async () => {
      // Given
      const { httpClient } = await openSheet({ link: 'todoIds=7,8&reason=rain' });
      respondScheduleUpdates(httpClient, { skippedTodoIds: [GROCERY.id] });
      await screen.findByText('산책');
      await fireEvent.press(await findSubmitButton(2));
      const [undo] = await screen.findAllByText('되돌리기');
      if (undo == null) {
        throw new Error('되돌리기 버튼이 없습니다');
      }
      httpClient.patch.mockClear();

      // When
      await fireEvent.press(undo);

      // Then
      await waitFor(() =>
        expect(screen.getAllByText('원래 시간으로 되돌렸어요')).not.toHaveLength(0),
      );
      expect(getScheduleRequests(httpClient)).toEqual([
        [SCHEDULES_PATH, { items: [toScheduleItem(7, '16:30')] }],
      ]);
    });

    it('그사이 모두 지워져 하나도 옮기지 못하면 까닭을 알리고 시트를 닫지 않는다', async () => {
      // Given
      const { httpClient, analytics, route } = await openSheet({ link: 'todoIds=7&reason=rain' });
      respondScheduleUpdates(httpClient, { skippedTodoIds: [WALK.id] });
      await screen.findByText('산책');

      // When
      await fireEvent.press(await findSubmitButton(1));

      // Then
      await waitFor(() =>
        expect(screen.getAllByText('할 일을 찾을 수 없어요')).not.toHaveLength(0),
      );
      expect(route.getPathname()).toBe('/weather/reschedule');
      expect(getTrackedEvents(analytics, 'weather_reschedule_applied')).toEqual([]);
    });
  });
});
