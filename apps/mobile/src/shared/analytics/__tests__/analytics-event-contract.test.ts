import { createAnalyticsStub, createAppLoggerStub } from '@src/testing/core';

import { analyticsEventSchemas } from '../schemas/analytics-event.schema';
import { createAppAnalytics } from '../track';

describe('analyticsEventSchemas', () => {
  it.each(['purchase', 'in_app_purchase', 'refund'])(
    '스토어가 집계하는 %s는 앱에서 보내지 않는다',
    (name) => {
      // When
      const registered = Object.hasOwn(analyticsEventSchemas, name);

      // Then
      expect(registered).toBe(false);
    },
  );

  it.each([
    { setting: 'theme', value: 'dark' },
    { setting: 'language', value: 'system' },
    { setting: 'font_scale', value: 'xlarge' },
    { setting: 'app_icon', value: 'default' },
    { setting: 'voice_storage', value: 'remove_one' },
    { setting: 'weatherEnabled', value: 'false' },
    { setting: 'nightPushEnabled', value: 'true' },
    { setting: 'morningReminderHour', value: '0' },
    { setting: 'eveningReminderHour', value: '23' },
    { setting: 'weatherMorningMinute', value: '59' },
    { setting: 'timeFormat', value: 'TWENTY_FOUR_HOUR' },
  ])('설정 $setting의 값 $value를 원래 표기대로 보낸다', (params) => {
    // When
    const result = analyticsEventSchemas.settings_changed.safeParse([params]);

    // Then
    expect(result.data).toEqual([params]);
  });

  it.each([
    { setting: 'theme', value: 'remove_all' },
    { setting: 'language', value: 'light' },
    { setting: 'app_icon', value: 'system' },
    { setting: 'font_scale', value: 'en' },
    { setting: 'voice_storage', value: 'true' },
    { setting: 'weatherEnabled', value: '1' },
    { setting: 'pushEnabled', value: false },
    { setting: 'aiPushEnabled', value: 'TWELVE_HOUR' },
    { setting: 'timeFormat', value: 'false' },
    { setting: 'morningReminderHour', value: '12' },
    { setting: 'eveningReminderHour', value: '11' },
    { setting: 'weatherEveningHour', value: '24' },
    { setting: 'morningReminderMinute', value: '60' },
    { setting: 'weatherMorningMinute', value: '0.5' },
    { setting: 'timezone', value: 'Asia/Seoul' },
  ])('설정 $setting에 맞지 않는 값 $value를 거절한다', (params) => {
    // When
    const result = analyticsEventSchemas.settings_changed.safeParse([params]);

    // Then
    expect(result.success).toBe(false);
  });

  it.each([
    { name: '인자 누락', values: [] },
    { name: '불리언의 문자열 변환', values: [{ todo_id: 1, is_completed: 'false' }] },
    { name: '필수 키 누락', values: [{ todo_id: 1 }] },
    { name: '두 번째 객체', values: [{ todo_id: 1, is_completed: true }, {}] },
  ])('완료 이벤트에서 $name을 거절한다', ({ values }) => {
    // When
    const result = analyticsEventSchemas.todo_completed.safeParse(values);

    // Then
    expect(result.success).toBe(false);
  });

  it.each([{ values: [{}] }, { values: [undefined] }])(
    '무인자 이벤트에 인자를 붙이지 못한다 ($#)',
    ({ values }) => {
      // When
      const result = analyticsEventSchemas.auth_logout.safeParse(values);

      // Then
      expect(result.success).toBe(false);
    },
  );

  it.each([
    { view: 'plans', feature: undefined },
    { view: 'plans', feature: 'unknown' },
    { view: 'plans', product_id: 'other' },
  ])('페이월 선택 값은 생략하거나 등록한 기능만 보낸다 ($#)', (params) => {
    // When
    const result = analyticsEventSchemas.paywall_viewed.safeParse([params]);

    // Then
    expect(result.success).toBe(false);
  });

  it('다른 이벤트에 허용된 출처를 끌어다 쓸 수 없다', () => {
    // Given
    const params = { source: 'settings' };

    // When
    const fromSettings = analyticsEventSchemas.marketing_opted_in.safeParse([params]);
    const fromFeed = analyticsEventSchemas.todo_reordered.safeParse([params]);

    // Then
    expect(fromSettings.data).toEqual([params]);
    expect(fromFeed.success).toBe(false);
  });

  it.each(['title,title', 'startDate,title', 'title,body', 'repeat,title', ''])(
    '할 일에서 허용하지 않는 수정 칸 조합 "%s"를 거절한다',
    (field) => {
      // When
      const result = analyticsEventSchemas.todo_edited.safeParse([{ todo_id: 8, field }]);

      // Then
      expect(result.success).toBe(false);
    },
  );
});

describe('createAppAnalytics', () => {
  it('무인자 이벤트와 값이 false 또는 0인 이벤트, 선택 항목이 없는 이벤트를 구별한다', () => {
    // Given
    const adapter = createAnalyticsStub();
    const analytics = createAppAnalytics(adapter, createAppLoggerStub());

    // When
    analytics.trackEvent('offline_banner_shown');
    analytics.trackEvent('todo_completed', { todo_id: 8, is_completed: false });
    analytics.trackEvent('todo_edited', {
      todo_id: 8,
      field: 'title,startDate',
      reminder_count: 0,
    });
    analytics.trackEvent('paywall_viewed', { view: 'plans' });
    analytics.trackEvent('push_notification_opened', {
      type: 'UNKNOWN',
      action: 'DEEP_LINK',
      app_state: 'cold',
    });

    // Then
    expect(adapter.events).toStrictEqual([
      ['offline_banner_shown'],
      ['todo_completed', { todo_id: 8, is_completed: false }],
      ['todo_edited', { todo_id: 8, field: 'title,startDate', reminder_count: 0 }],
      ['paywall_viewed', { view: 'plans' }],
      ['push_notification_opened', { type: 'UNKNOWN', action: 'DEEP_LINK', app_state: 'cold' }],
    ]);
  });

  it('조회 URL의 쿼리와 초대 코드는 기록하지 않고 라우트 템플릿만 보낸다', () => {
    // Given
    const adapter = createAnalyticsStub();
    const logger = createAppLoggerStub();
    const analytics = createAppAnalytics(adapter, logger);

    // When
    analytics.trackScreenView('/invite?code=secret');
    analytics.trackScreenView('/todo/[todoId]');

    // Then
    expect(adapter.screenViews).toEqual(['/todo/[todoId]']);
    expect(logger.warn.mock.calls).toEqual([
      ['analytics.track-event.failed', { eventName: 'screen_view' }],
    ]);
  });

  it('변수에 섞인 할 일 제목, 검색어, 녹음 원문은 전송하거나 진단 로그에 남기지 않는다', () => {
    // Given
    const adapter = createAnalyticsStub();
    const logger = createAppLoggerStub();
    const analytics = createAppAnalytics(adapter, logger);
    const todo = { todo_id: 8, is_completed: true, title: '개인 일정' };
    const search = { result_count: 1, query: '검색어' };
    const recording = { is_digested: true, transcript: '녹음 원문' };

    // When
    analytics.trackEvent('todo_completed', todo);
    analytics.trackEvent('todo_search_result_tapped', search);
    analytics.trackEvent('voice_note_deleted', recording);

    // Then
    expect(adapter.events).toHaveLength(0);
    expect(logger.warn.mock.calls).toEqual([
      ['analytics.track-event.failed', { eventName: 'todo_completed' }],
      ['analytics.track-event.failed', { eventName: 'todo_search_result_tapped' }],
      ['analytics.track-event.failed', { eventName: 'voice_note_deleted' }],
    ]);
  });

  it('값을 읽을 때 예외가 나도 그 이벤트만 건너뛰고 원문을 기록하지 않는다', () => {
    // Given
    const adapter = createAnalyticsStub();
    const logger = createAppLoggerStub();
    const analytics = createAppAnalytics(adapter, logger);
    const unreadable = {
      get todo_id(): number {
        throw new Error('사용자 입력이 든 메시지');
      },
    };

    // When
    analytics.trackEvent('todo_deleted', unreadable);
    analytics.trackEvent('auth_logout');

    // Then
    expect(adapter.events).toStrictEqual([['auth_logout']]);
    expect(logger.warn.mock.calls).toEqual([
      ['analytics.track-event.failed', { eventName: 'todo_deleted' }],
    ]);
  });

  it('전송과 경고 기록에 모두 실패해도 다음 이벤트를 보낼 수 있다', () => {
    // Given
    const adapter = createAnalyticsStub();
    const logger = createAppLoggerStub();
    const analytics = createAppAnalytics(adapter, logger);
    const record = adapter.trackEvent;
    adapter.trackEvent = (...parameters) => {
      if (parameters[0] === 'auth_logout') {
        throw new Error('분석 전송 실패');
      }
      record(...parameters);
    };
    logger.warn.mockImplementationOnce(() => {
      throw new Error('경고 기록 실패');
    });

    // When
    analytics.trackEvent('auth_logout');
    analytics.trackEvent('auth_login', { method: 'email' });

    // Then
    expect(adapter.events).toEqual([['auth_login', { method: 'email' }]]);
  });
});
