import { toInstant } from '@src/shared/date/instant';
import { createWidgetBridgeStub } from '@src/testing/core';
import { createDateKey } from '@src/testing/date-key';

import {
  createWidgetSnapshotContext,
  createWidgetSummary,
} from '../__tests__/widget-snapshot.fixtures';
import type { WidgetSummaryInput } from '../apis/widget-snapshot.mapper';
import { type WidgetSnapshotContext, WidgetSyncService } from './widget-sync.service';

const context: WidgetSnapshotContext = {
  t: (key) => key,
  locale: 'ko',
  now: toInstant('2026-07-12T09:00:00.000Z'),
  timezone: 'Asia/Seoul',
  timeFormat: 'TWELVE_HOUR',
};

const summary: WidgetSummaryInput = {
  date: createDateKey('2026-07-12'),
  totalTodos: 3,
  completedTodos: 1,
  isComplete: false,
  currentStreak: 2,
  topTodos: [],
};

describe('WidgetSyncService', () => {
  it('요약을 스냅샷으로 변환해 브리지에 기록한다', async () => {
    // Given
    const bridge = createWidgetBridgeStub();
    const service = new WidgetSyncService(bridge);

    // When
    const result = await service.syncSummary({ today: summary }, context);

    // Then
    expect(bridge.writeSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({
        days: [expect.objectContaining({ state: 'data', totalTodos: 3, completedTodos: 1 })],
      }),
    );
    expect(result).toEqual({ status: 'written', snapshot: expect.anything() });
  });

  it('내일 요약을 받으면 오늘 다음 day로 함께 담는다', async () => {
    // Given
    const bridge = createWidgetBridgeStub();
    const service = new WidgetSyncService(bridge);
    const today = createWidgetSummary({ date: createDateKey('2026-07-18'), totalTodos: 2 });
    const tomorrow = createWidgetSummary({
      date: createDateKey('2026-07-19'),
      totalTodos: 0,
      topTodos: [],
    });

    // When
    await service.syncSummary({ today, tomorrow }, createWidgetSnapshotContext());

    // Then
    const days = bridge.writeSnapshot.mock.lastCall?.[0].days ?? [];
    expect(days.map((day) => [day.date, day.state])).toEqual([
      ['2026-07-18', 'data'],
      ['2026-07-19', 'empty'],
    ]);
  });

  it('로그아웃 스냅샷의 안내 문구는 앱 언어로 구워 담는다', async () => {
    // Given
    const bridge = createWidgetBridgeStub();
    const service = new WidgetSyncService(bridge);

    // When
    await service.syncLoggedOut(
      createDateKey('2026-07-12'),
      createWidgetSnapshotContext({ locale: 'en' }),
    );

    // Then
    const [day] = bridge.writeSnapshot.mock.lastCall?.[0].days ?? [];
    expect(day?.locale).toBe('en');
    expect(day?.strings.loggedOut.title).toBe('widget:state.loggedOut.title');
  });

  it('브리지 실패는 throw하지 않고 실패 결과로 돌려준다 (위젯 실패는 앱에 영향 없음)', async () => {
    // Given
    const bridge = createWidgetBridgeStub();
    bridge.writeSnapshot.mockRejectedValue(new Error('native failure'));
    const service = new WidgetSyncService(bridge);

    // When
    const result = service.syncSummary({ today: summary }, context);

    // Then
    await expect(result).resolves.toEqual({
      status: 'failed',
      error: expect.objectContaining({ message: 'native failure' }),
    });
  });

  it('로그아웃 시 loggedOut 스냅샷을 기록한다', async () => {
    // Given
    const bridge = createWidgetBridgeStub();
    const service = new WidgetSyncService(bridge);

    // When
    await service.syncLoggedOut(createDateKey('2026-07-12'), context);

    // Then
    expect(bridge.writeSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({
        days: [expect.objectContaining({ state: 'loggedOut', totalTodos: 0 })],
      }),
    );
  });

  it('로그아웃 기록 실패도 throw하지 않는다', async () => {
    // Given
    const bridge = createWidgetBridgeStub();
    bridge.writeSnapshot.mockRejectedValue(new Error('native failure'));
    const service = new WidgetSyncService(bridge);

    // When
    const result = service.syncLoggedOut(createDateKey('2026-07-12'), context);

    // Then
    await expect(result).resolves.toEqual({ status: 'failed', error: expect.any(Error) });
  });

  it('완료되지 않은 이전 쓰기 이후 로그아웃 스냅샷이 최종 상태가 된다', async () => {
    // Given
    const firstWrite = Promise.withResolvers<void>();
    const writeStarted = Promise.withResolvers<void>();
    const bridge = createWidgetBridgeStub();
    bridge.writeSnapshot.mockImplementationOnce(async () => {
      writeStarted.resolve();
      await firstWrite.promise;
    });
    const service = new WidgetSyncService(bridge);

    // When
    const summaryWrite = service.syncSummary({ today: summary }, context);
    await writeStarted.promise;
    const logoutWrite = service.syncLoggedOut(summary.date, context);
    firstWrite.resolve();
    await Promise.all([summaryWrite, logoutWrite]);

    // Then
    expect(bridge.writeSnapshot).toHaveBeenLastCalledWith(
      expect.objectContaining({ days: [expect.objectContaining({ state: 'loggedOut' })] }),
    );
  });

  it('대기 중인 오래된 요약은 로그아웃보다 나중에 기록하지 않는다', async () => {
    // Given
    const bridge = createWidgetBridgeStub();
    const service = new WidgetSyncService(bridge);

    // When
    const results = await Promise.all([
      service.syncSummary({ today: summary }, context),
      service.syncLoggedOut(summary.date, context),
    ]);

    // Then
    expect(results.map(({ status }) => status)).toEqual(['superseded', 'written']);
    expect(bridge.writeSnapshot).toHaveBeenCalledTimes(1);
    expect(bridge.writeSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ days: [expect.objectContaining({ state: 'loggedOut' })] }),
    );
  });

  it('표시 내용이 같으면 기록 시각만 달라져도 다시 쓰지 않는다', async () => {
    // Given
    const bridge = createWidgetBridgeStub();
    const service = new WidgetSyncService(bridge);

    // When
    await service.syncSummary({ today: summary }, context);
    const repeated = await service.syncSummary(
      { today: summary },
      { ...context, now: toInstant('2026-07-12T09:01:00.000Z') },
    );

    // Then
    expect(repeated).toEqual({ status: 'unchanged' });
    expect(bridge.writeSnapshot).toHaveBeenCalledTimes(1);
  });

  it('표시 내용이 같아도 기기 시간대가 바뀌면 자정 경계를 다시 계산하도록 다시 쓴다', async () => {
    // Given
    // 서울에서 같은 날짜의 요약을 이미 기록했다
    const bridge = createWidgetBridgeStub();
    const service = new WidgetSyncService(bridge);
    await service.syncSummary({ today: summary }, context);

    // When
    // 같은 날짜 그대로 런던 시간대로 바뀐다
    await service.syncSummary({ today: summary }, { ...context, timezone: 'Europe/London' });

    // Then
    // iOS timeline의 다음 자정이 새 시간대 기준이 되도록 다시 기록한다
    expect(bridge.writeSnapshot).toHaveBeenCalledTimes(2);
  });

  it('기록에 실패한 같은 스냅샷은 다음 동기화에서 다시 시도한다', async () => {
    // Given
    const bridge = createWidgetBridgeStub();
    bridge.writeSnapshot.mockRejectedValueOnce(new Error('native failure'));
    const service = new WidgetSyncService(bridge);

    // When
    await service.syncSummary({ today: summary }, context);
    await service.syncSummary({ today: summary }, context);

    // Then
    expect(bridge.writeSnapshot).toHaveBeenCalledTimes(2);
  });

  it('번역 변환 실패도 인증 흐름으로 throw하지 않는다', async () => {
    // Given
    const service = new WidgetSyncService(createWidgetBridgeStub());

    // When
    const result = service.syncSummary(
      { today: summary },
      {
        ...context,
        t: () => {
          throw new Error('translation failure');
        },
      },
    );

    // Then
    await expect(result).resolves.toEqual({ status: 'failed', error: expect.any(Error) });
  });

  it('올해 다 한 날을 방금 받은 요약까지 세어 문구로 굽는다', async () => {
    // Given
    const bridge = createWidgetBridgeStub();
    const service = new WidgetSyncService(bridge);

    // When
    await service.syncSummary(
      { today: createWidgetSummary({ isComplete: true }) },
      createWidgetSnapshotContext({ yearCompleteDates: [createDateKey('2026-01-02')] }),
    );

    // Then
    const [day] = bridge.writeSnapshot.mock.lastCall?.[0].days ?? [];
    expect(day?.yearCompleteDates).toEqual(['2026-01-02', '2026-07-12']);
    expect(day?.strings.year.count).toBe('widget:year.count({"count":2})');
  });

  it('한 해 기록을 받기 전에는 없는 채로 쓰고, 받으면 다시 쓴다', async () => {
    // Given
    const bridge = createWidgetBridgeStub();
    const service = new WidgetSyncService(bridge);

    // When
    await service.syncSummary({ today: summary }, context);
    await service.syncSummary({ today: summary }, { ...context, yearCompleteDates: [] });

    // Then
    const written = bridge.writeSnapshot.mock.calls.map(
      ([snapshot]) => snapshot.days[0].yearCompleteDates,
    );
    expect(written).toEqual([null, []]);
  });
});
