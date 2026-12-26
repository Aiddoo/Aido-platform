import { createMemoryObservableSyncStorage } from '@src/testing/core';
import { createDateKey } from '@src/testing/date-key';
import type { WidgetInfo } from 'react-native-android-widget';

import { ANDROID_WIDGET_STORAGE_KEYS } from '../repositories/android-widget-snapshot.repository';
import { AndroidWidgetService } from './android-widget.service';

const widgetInfo = {
  widgetName: 'AidoTodayList',
  widgetId: 1,
  width: 320,
  height: 160,
  screenInfo: {
    screenWidthDp: 411,
    screenHeightDp: 915,
    density: 2.6,
    densityDpi: 420,
    fontScale: 1,
  },
} satisfies WidgetInfo;

/** 1.19.0이 저장한 원문. 시각·완료 기록·새 문구 칸이 없다 */
const STORED_BY_1_19_0 = JSON.stringify({
  version: 2,
  updatedAtIso: '2026-12-23T09:00:00.000Z',
  days: [
    {
      state: 'data',
      date: '2026-12-23',
      totalTodos: 3,
      completedTodos: 1,
      completionRate: 33,
      isComplete: false,
      currentStreak: 3,
      topTodos: [
        { id: 11, title: '운동하기', completed: true, categoryColor: '#B3E5C1' },
        { id: 12, title: '장보기', completed: false, categoryColor: '#FFB3B3' },
      ],
      locale: 'ko',
      strings: {
        progressTitle: '오늘의 할 일',
        percentLabel: '33%',
        streakLabel: '3일 연속',
        compactStreakLabel: '3일',
        allDoneLabel: '모두 완료!',
        moreLabelTemplate: '+{count}개 더',
        emptyTitle: '오늘은 아직 할 일이 없어요',
        emptyCta: '오늘의 첫 할 일 만들기',
        loggedOutTitle: '로그인이 필요해요',
        loggedOutCta: '앱을 열어 시작하기',
        staleTitle: '새로운 하루가 시작됐어요',
        staleCta: '앱을 열어 확인하기',
        addTodoLabel: '할 일 만들기',
        openTodoLabel: '할 일을 누르면 앱에서 열려요',
        weekTitle: '12월 4주차',
        weekRangeLabel: '12.20 ~ 12.26',
      },
    },
  ],
});

function createStoredWidget({ userId = 'user-1' }: { userId?: string | null } = {}) {
  const widgetStorage = createMemoryObservableSyncStorage();
  widgetStorage.set(ANDROID_WIDGET_STORAGE_KEYS.snapshot, STORED_BY_1_19_0);
  if (userId != null) {
    widgetStorage.set(ANDROID_WIDGET_STORAGE_KEYS.snapshotUserId, userId);
  }
  const renderWidget = jest.fn();
  const renderCalendarWidget = jest.fn();
  const service = new AndroidWidgetService({
    widgetStorage,
    readLocalDateKey: () => createDateKey('2026-12-23'),
    readDeviceLanguage: () => 'ko',
    readAppScheme: () => 'aido',
    renderWidget,
    renderCalendarWidget,
  });
  return { service, renderWidget, renderCalendarWidget };
}

describe('AndroidWidgetService', () => {
  describe('renderStoredWidget', () => {
    it.each([
      ['ko', '반가워요', '로그인하기'],
      ['en', 'Hello', 'Sign in'],
      ['ja', 'Hello', 'Sign in'],
      [null, 'Hello', 'Sign in'],
    ])(
      '첫 동기화 전 기기 언어 %s에서는 로그인 안내를 그 언어(ko 외 en)로 표시한다',
      (language, title, cta) => {
        // Given
        const renderWidget = jest.fn();
        const service = new AndroidWidgetService({
          widgetStorage: createMemoryObservableSyncStorage(),
          readLocalDateKey: () => createDateKey('2026-11-07'),
          readDeviceLanguage: () => language,
          readAppScheme: () => 'aido-dev',
          renderWidget,
          renderCalendarWidget: jest.fn(),
        });

        // When
        service.renderStoredWidget(widgetInfo);

        // Then
        expect(renderWidget).toHaveBeenLastCalledWith(
          expect.objectContaining({
            state: 'loggedOut',
            stateTitle: title,
            stateCta: cta,
            openAppUrl: 'aido-dev://feed?date=today',
          }),
          widgetInfo,
          null,
        );
      },
    );

    it('업데이트하고 앱을 열기 전에도 1.19.0이 저장한 값으로 오늘 위젯을 그린다', () => {
      // Given
      const { service, renderWidget } = createStoredWidget();

      // When
      service.renderStoredWidget(widgetInfo);

      // Then
      expect(renderWidget).toHaveBeenCalledWith(
        expect.objectContaining({
          state: 'data',
          remaining: { lead: '', count: '2', tail: '오늘의 할 일', label: '2 오늘의 할 일' },
          topTodos: [
            expect.objectContaining({ title: '장보기', destination: 'aido://todo/12' }),
            expect.objectContaining({ title: '운동하기', destination: 'aido://todo/11' }),
          ],
        }),
        widgetInfo,
        'user-1',
      );
    });

    it.each(['AidoCalendar', 'AidoCalendarWide'])('%s는 달력으로 그린다', (widgetName) => {
      // Given
      const { service, renderWidget, renderCalendarWidget } = createStoredWidget();

      // When
      service.renderStoredWidget({ ...widgetInfo, widgetName });

      // Then
      expect(renderWidget).not.toHaveBeenCalled();
      expect(renderCalendarWidget).toHaveBeenCalledWith(
        expect.objectContaining({ state: 'data', monthLabel: '12월' }),
        expect.objectContaining({ widgetName }),
        'user-1',
      );
    });

    it('주인을 모르는 값은 새 날 안내만 보이고 할 일을 넘기지 않는다', () => {
      // Given
      const { service, renderCalendarWidget } = createStoredWidget({ userId: null });

      // When
      service.renderStoredWidget({ ...widgetInfo, widgetName: 'AidoCalendar' });

      // Then
      expect(renderCalendarWidget).toHaveBeenCalledWith(
        expect.objectContaining({ state: 'stale', nextTodo: undefined, completeDays: undefined }),
        expect.anything(),
        null,
      );
    });
  });
});
