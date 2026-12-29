import '@src/shared/i18n/init';
import { ErrorCode } from '@aido/api/errors';
import { TODO_IMPORT_LIMITS } from '@aido/api/vocabulary';
import type { ApiError } from '@src/core/errors/api-error';
import { fail, ok, type Result } from '@src/core/errors/result';
import type { HttpClient } from '@src/core/ports/http-client';
import type { OsPermission } from '@src/core/ports/os-permission';
import type { ImportCollectionRecord, ImportEventRecord } from '@src/core/ports/todo-import-source';
import { createEntitlementSnapshotDto } from '@src/features/billing/subscription/__tests__/entitlement.fixtures';
import { toEntitlementSnapshot } from '@src/features/billing/subscription/apis/entitlement.mapper';
import { ENTITLEMENT_QUERY_KEYS } from '@src/features/billing/subscription/queries/entitlement-query-keys';
import { createCurrentUserDto } from '@src/features/identity/user/__tests__/user.fixtures';
import { createTodoCategoryListDto } from '@src/features/planning/category/__tests__/todo-category.fixtures';
import { createTodoResourceLimitsDto } from '@src/features/planning/todo/__tests__/todo.fixtures';
import {
  createAnalyticsStub,
  createHttpClientStub,
  createPendingResponse,
  createTestDi,
  createTodoImportSourceStub,
  deliverQueryNotifications,
  getTrackedEvents,
  respondByPath,
  type TestDi,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { act, fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native';
import { Redirect, router, useNavigation, usePreventRemove } from 'expo-router';

import TodoImportSetupScreen from '../../../../../app/(app)/(tabs)/(me,todos)/todo-import';
import { invalidateActiveTodoImport } from '../queries/todo-import-cache';
import { TODO_IMPORT_QUERY_KEYS } from '../queries/todo-import-query-keys';
import {
  createTodoImport,
  createTodoImportApiError,
  createTodoImportDto,
  IMPORT_ID,
} from './todo-import.fixtures';

/** 2026-11-24 10:00 KST. 기본 기간은 이날부터 2026-12-23까지다 */
const NOW = new Date('2026-11-24T01:00:00.000Z');
const OTHER_IMPORT_ID = 'clz7x5p8k0011qz0z8z8z8z8z';
const START_PATH = 'v1/todo-imports';

const PERSONAL: ImportCollectionRecord = {
  collectionKey: 'a'.repeat(64),
  title: '개인',
  color: '#FF6B43',
  accountName: 'iCloud',
  accountKind: 'cloud',
};
const WORK: ImportCollectionRecord = {
  collectionKey: 'c'.repeat(64),
  title: '회사',
  color: '#339AF0',
  accountName: 'iCloud',
  accountKind: 'cloud',
};

function createEvents(collectionKey: string, count: number, digit: string): ImportEventRecord[] {
  return Array.from({ length: count }, (_, index): ImportEventRecord => ({
    collectionKey,
    occurrenceKey: `${digit}${String(index).padStart(63, '0')}`,
    title: `일정 ${index + 1}`,
    time: { kind: 'allDay', startDate: '2026-11-25', endDateExclusive: '2026-11-26' },
    isCanceled: false,
  }));
}

type StartResponse = Awaited<ReturnType<HttpClient['post']>>;

interface RenderSetupOptions {
  resourceLimits?: Result<ReturnType<typeof createTodoResourceLimitsDto>, ApiError>;
  permission?: OsPermission;
  /** 기기에 있는 캘린더 */
  calendars?: readonly ImportCollectionRecord[];
  personalEventCount?: number;
  workEventCount?: number;
  /** 개인·회사 말고 더 있는 캘린더 수. 캘린더마다 일정은 하나다 */
  otherCalendarCount?: number;
  startImport?: () => Promise<StartResponse>;
  /** 화면을 그리기 전에 조회 캐시에 받아 둔 값을 넣는다 */
  seedQueryCache?: (queryClient: TestDi['queryClient']) => void | Promise<void>;
}

async function renderSetup({
  permission = { status: 'granted', canAskAgain: true },
  resourceLimits = ok(createTodoResourceLimitsDto()),
  calendars = [PERSONAL, WORK],
  personalEventCount = 2,
  workEventCount = 3,
  otherCalendarCount = 0,
  startImport = async () => ok({ todoImport: createTodoImportDto() }),
  seedQueryCache,
}: RenderSetupOptions = {}) {
  const others = Array.from({ length: otherCalendarCount }, (_, index): ImportCollectionRecord => ({
    collectionKey: `d${String(index).padStart(63, '0')}`,
    title: `모임 ${index + 1}`,
    color: '#339AF0',
    accountName: 'iCloud',
    accountKind: 'cloud',
  }));
  const httpClient = createHttpClientStub();
  httpClient.get.mockImplementation(
    respondByPath({
      'v1/auth/me': ok(createCurrentUserDto()),
      'v1/entitlements': ok(createEntitlementSnapshotDto()),
      // 기본(id 1)·업무(id 2)
      'v1/todo-categories': ok(createTodoCategoryListDto()),
      'v1/todos/resource-limits': resourceLimits,
      // 시작 뒤 업로드는 이 화면의 일이 아니다. 서버가 이미 넘겼다고 답해 업로드가 바로 끝난다
      [`v1/todo-imports/${IMPORT_ID}`]: ok({
        todoImport: createTodoImportDto({ status: 'QUEUED' }),
      }),
    }),
  );
  httpClient.post.mockImplementation(respondByPath({ [START_PATH]: startImport }));
  const todoImportSource = createTodoImportSourceStub({
    permission,
    collections: [...calendars, ...others],
    events: [
      ...createEvents(PERSONAL.collectionKey, personalEventCount, '1'),
      ...createEvents(WORK.collectionKey, workEventCount, '2'),
      ...others.map(({ collectionKey }, index): ImportEventRecord => ({
        collectionKey,
        occurrenceKey: `3${String(index).padStart(63, '0')}`,
        title: `모임 일정 ${index + 1}`,
        time: { kind: 'allDay', startDate: '2026-11-25', endDateExclusive: '2026-11-26' },
        isCanceled: false,
      })),
    ],
  });

  const analytics = createAnalyticsStub();
  const di = createTestDi({ ports: { httpClient, todoImportSource, analytics } });
  await seedQueryCache?.(di.queryClient);
  await renderScreen(<TodoImportSetupScreen />, { di, withLocalDate: true, withOverlay: true });

  return { httpClient, todoImportSource, analytics, queryClient: di.queryClient };
}

function findStartRequests(httpClient: ReturnType<typeof createHttpClientStub>) {
  return httpClient.post.mock.calls.filter(([path]) => path === START_PATH);
}

type HostNode = ReturnType<typeof screen.getByText>;

/** 진행 점 줄은 읽기에서 숨긴 막대 하나와 점들이다. 단계 제목 위 첫 숨긴 줄에서 막대를 빼고 센다 */
function countProgressDots() {
  const visit = (node: HostNode): number | null => {
    if (
      node.props.accessibilityElementsHidden === true &&
      node.props.importantForAccessibility === 'no-hide-descendants'
    ) {
      return node.children.length - 1;
    }
    for (const child of node.children) {
      if (typeof child !== 'string') {
        const found = visit(child);
        if (found != null) {
          return found;
        }
      }
    }
    return null;
  };
  return screen.root == null ? null : visit(screen.root);
}

const CALENDARS_TITLE = '무엇을 가져올까요?';
const CATEGORIES_TITLE = '어디에 넣을까요?';
const OPTIONS_TITLE = '이렇게 가져올게요';
const PERMISSION_TITLE = '캘린더 일정을 할 일로 가져올게요';

/** 캘린더 단계의 다음 버튼은 고른 일정 수를 함께 적는다("다음 · 일정 5개") */
const NEXT_BUTTON = { name: /^다음/ };
const SPLIT_SWITCH = { name: '캘린더마다 다른 곳에 넣기' };

async function pressNext() {
  await fireEvent.press(screen.getByRole('button', NEXT_BUTTON));
}

async function goToCategories() {
  // 캘린더 목록을 받기 전에는 "일정 0개"로 버튼이 꺼져 있다
  await waitFor(() => expect(screen.getByRole('button', NEXT_BUTTON)).toBeEnabled());
  await pressNext();
  await screen.findByText(CATEGORIES_TITLE);
  // 넣을 곳의 남은 자리까지 받아 단계가 다 그려졌다
  await screen.findByText(/더 넣을 수 있어요/);
}

async function goToOptions() {
  // 넣을 곳을 읽는 동안 꺼져 있던 버튼이 켜진 뒤에 누른다
  await waitFor(() => expect(screen.getByRole('button', NEXT_BUTTON)).toBeEnabled());
  await pressNext();
  await screen.findByText(OPTIONS_TITLE);
}

async function chooseCategory(name: string) {
  await fireEvent.press(await screen.findByRole('radio', { name }));
  await waitFor(() => expect(screen.queryByText('내 아이두 카테고리')).not.toBeOnTheScreen());
}

async function splitAndMoveWorkTo(categoryName: string) {
  await fireEvent.press(screen.getByRole('switch', SPLIT_SWITCH));
  await fireEvent.press(await screen.findByRole('button', { name: /'회사'의 일정을/ }));
  await chooseCategory(categoryName);
  await screen.findByRole('button', {
    name: new RegExp(`'회사'의 일정을 아이두 카테고리 '${categoryName}'에 넣기`),
  });
}

async function pressImport() {
  await fireEvent.press(screen.getByRole('button', { name: '가져오기' }));
}

describe('TodoImportSetupScreen', () => {
  setupFakeTimersPerTest({ now: NOW, advanceTimers: true });

  describe('권한', () => {
    it('이미 허용한 기기는 캘린더 고르기에서 시작하고 진행 점은 세 단계다', async () => {
      // Given
      await renderSetup();

      // When
      await screen.findByText(CALENDARS_TITLE);

      // Then
      expect(screen.queryByText(PERMISSION_TITLE)).not.toBeOnTheScreen();
      expect(countProgressDots()).toBe(3);
    });

    it('묻기 전이면 안내 뒤 허용하자마자 캘린더 고르기로 바뀌고 뒤로 가도 안내로 돌아오지 않는다', async () => {
      // Given
      const { todoImportSource } = await renderSetup({
        permission: { status: 'undetermined', canAskAgain: true },
      });
      todoImportSource.requestPermission.mockResolvedValue({
        status: 'granted',
        canAskAgain: true,
      });
      await screen.findByText(PERMISSION_TITLE);
      expect(countProgressDots()).toBe(4);

      // When
      await fireEvent.press(screen.getByRole('button', { name: '계속' }));
      await screen.findByText(CALENDARS_TITLE);
      await goToCategories();
      await fireEvent.press(screen.getByRole('button', { name: '이전' }));

      // Then
      expect(await screen.findByText(CALENDARS_TITLE)).toBeOnTheScreen();
      expect(screen.queryByText(PERMISSION_TITLE)).not.toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: '이전' })).not.toBeOnTheScreen();
      expect(todoImportSource.requestPermission).toHaveBeenCalledTimes(1);
    });

    it('거절한 기기는 설정 열기만 보이고 계속 버튼이 없다', async () => {
      // Given
      await renderSetup({ permission: { status: 'denied', canAskAgain: false } });

      // When
      const openSettings = await screen.findByRole('button', { name: '설정 열기' });

      // Then
      expect(openSettings).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: '계속' })).not.toBeOnTheScreen();
    });

    it('시스템 창에서 방금 거절하면 다시 묻지 않고 설정 열기로 바뀐다', async () => {
      // Given
      const { todoImportSource, analytics } = await renderSetup({
        permission: { status: 'undetermined', canAskAgain: true },
      });
      todoImportSource.requestPermission.mockResolvedValue({ status: 'denied', canAskAgain: true });

      // When
      await fireEvent.press(await screen.findByRole('button', { name: '계속' }));

      // Then
      expect(await screen.findByRole('button', { name: '설정 열기' })).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: '계속' })).not.toBeOnTheScreen();
      expect(screen.queryByText(CALENDARS_TITLE)).not.toBeOnTheScreen();
      expect(getTrackedEvents(analytics, 'todo_import_permission_requested')).toEqual([
        { status: 'denied' },
      ]);
    });
  });

  describe('캘린더 고르기', () => {
    it.each<[string, RenderSetupOptions]>([
      ['기기에 캘린더가 하나도 없으면', { calendars: [] }],
      ['고른 기간에 일정이 하나도 없으면', { personalEventCount: 0, workEventCount: 0 }],
    ])('%s 가져올 일정이 없다고 알리고 다음으로 넘어갈 수 없다', async (_case, options) => {
      // When
      await renderSetup(options);

      // Then
      expect(await screen.findByText('이 기간에 가져올 일정이 없어요')).toBeOnTheScreen();
      expect(screen.getByRole('button', NEXT_BUTTON)).toBeDisabled();
    });

    it('캘린더를 하나도 고르지 않으면 다음으로 넘어갈 수 없다', async () => {
      // Given
      await renderSetup();
      await screen.findByRole('button', { name: '다음 · 일정 5개' });

      // When
      await fireEvent.press(screen.getByRole('checkbox', { name: '개인, 2개' }));
      await fireEvent.press(screen.getByRole('checkbox', { name: '회사, 3개' }));

      // Then
      await waitFor(() => expect(screen.getByRole('button', NEXT_BUTTON)).toBeDisabled());
    });

    it('한 번에 가져올 수 있는 수를 넘으면 다음 버튼이 꺼지고 넘었다고 알린다', async () => {
      // Given
      const personalEventCount = TODO_IMPORT_LIMITS.MAX_ITEMS_PER_IMPORT;

      // When
      await renderSetup({ personalEventCount });

      // Then
      expect(await screen.findByText(/^한 번에 3,?000개까지 가져올 수 있어요/)).toBeOnTheScreen();
      expect(screen.getByRole('button', NEXT_BUTTON)).toBeDisabled();
    });

    it('캘린더를 고를 수 있는 수만큼 골랐으면 버튼 위에 더 고를 수 없는 이유를 알린다', async () => {
      // Given
      const otherCalendarCount = TODO_IMPORT_LIMITS.MAX_COLLECTIONS - 2;

      // When
      await renderSetup({ otherCalendarCount });

      // Then
      expect(await screen.findByRole('button', { name: '다음 · 일정 23개' })).toBeOnTheScreen();
      expect(screen.getByText('캘린더는 한 번에 20개까지 고를 수 있어요')).toBeOnTheScreen();
      expect(screen.getByRole('button', NEXT_BUTTON)).toBeEnabled();
    });
  });

  describe('카테고리', () => {
    it('카테고리 단계에서 뒤로 갔다 다시 와도 고른 캘린더와 넣을 곳이 남아 있다', async () => {
      // Given
      await renderSetup();
      await screen.findByRole('button', { name: '다음 · 일정 5개' });
      await fireEvent.press(screen.getByRole('checkbox', { name: '회사, 3개' }));
      await goToCategories();
      await fireEvent.press(screen.getByRole('button', { name: /^넣을 곳, 기본/ }));
      await chooseCategory('업무');

      // When
      await fireEvent.press(screen.getByRole('button', { name: '이전' }));
      await screen.findByText(CALENDARS_TITLE);
      const work = screen.getByRole('checkbox', { name: '회사, 3개' });
      await pressNext();

      // Then
      expect(work).not.toBeChecked();
      expect(await screen.findByRole('button', { name: /^넣을 곳, 업무/ })).toBeOnTheScreen();
    });

    it('캘린더마다 고른 넣을 곳은 한 곳에 넣기로 바꿔도 남아 다시 나누면 돌아온다', async () => {
      // Given
      await renderSetup();
      await goToCategories();
      await splitAndMoveWorkTo('업무');

      // When
      await fireEvent.press(screen.getByRole('switch', SPLIT_SWITCH));
      expect(await screen.findByRole('button', { name: /^넣을 곳, 기본/ })).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('switch', SPLIT_SWITCH));

      // Then
      expect(
        await screen.findByRole('button', { name: /'회사'의 일정을 아이두 카테고리 '업무'에/ }),
      ).toBeOnTheScreen();
    });

    it('캘린더마다 넣기로 한 곳을 바꾸면 시작 요청의 대상이 캘린더마다 갈린다', async () => {
      // Given
      const { httpClient } = await renderSetup();
      await goToCategories();
      await splitAndMoveWorkTo('업무');
      await goToOptions();

      // When
      await pressImport();

      // Then
      await waitFor(() => expect(findStartRequests(httpClient)).toHaveLength(1));
      expect(findStartRequests(httpClient)[0]?.[1]).toMatchObject({
        targets: [
          { targetKey: 'category-1', kind: 'EXISTING_CATEGORY', categoryId: 1 },
          { targetKey: 'category-2', kind: 'EXISTING_CATEGORY', categoryId: 2 },
        ],
        collections: [
          { collectionKey: PERSONAL.collectionKey, targetKey: 'category-1', expectedItemCount: 2 },
          { collectionKey: WORK.collectionKey, targetKey: 'category-2', expectedItemCount: 3 },
        ],
      });
    });
  });

  describe('시작', () => {
    it('고른 기간과 옵션으로 시작하고 진행 화면으로 바꾼다', async () => {
      // Given
      const { httpClient, analytics } = await renderSetup();
      await goToCategories();
      await goToOptions();
      await fireEvent.press(screen.getByRole('switch', { name: /시간도 가져오기/ }));
      await fireEvent.press(screen.getByRole('switch', { name: /친구에게 공개/ }));

      // When
      await pressImport();

      // Then
      await waitFor(() =>
        expect(router.replace).toHaveBeenCalledWith({
          pathname: '/todo-import/[importId]',
          params: { importId: IMPORT_ID },
        }),
      );
      expect(findStartRequests(httpClient)).toEqual([
        [
          START_PATH,
          {
            source: 'DEVICE_CALENDAR',
            startDate: '2026-11-24',
            endDate: '2026-12-23',
            timeMode: 'DATE_ONLY',
            visibility: 'PUBLIC',
            targets: [{ targetKey: 'category-1', kind: 'EXISTING_CATEGORY', categoryId: 1 }],
            collections: [
              {
                collectionKey: PERSONAL.collectionKey,
                targetKey: 'category-1',
                expectedItemCount: 2,
              },
              { collectionKey: WORK.collectionKey, targetKey: 'category-1', expectedItemCount: 3 },
            ],
          },
          expect.anything(),
        ],
      ]);
      expect(getTrackedEvents(analytics, 'todo_import_created')).toEqual([
        {
          range_days: 30,
          calendar_count: 2,
          item_bucket: '1_10',
          time_mode: 'DATE_ONLY',
          visibility: 'PUBLIC',
          new_category_count: 0,
        },
      ]);
    });

    it('거절된 카테고리를 다시 고르면 그 줄의 사유를 남기고 다른 곳을 고르면 지운다', async () => {
      // Given
      const reason = '카테고리가 삭제됐어요. 다른 카테고리를 골라주세요';
      await renderSetup({
        startImport: async () =>
          fail(
            createTodoImportApiError({
              code: ErrorCode.TODO_IMPORT_2303,
              details: { targets: [{ targetKey: 'category-2', reason: 'CATEGORY_NOT_FOUND' }] },
            }),
          ),
      });
      await goToCategories();
      await splitAndMoveWorkTo('업무');
      await goToOptions();
      await pressImport();
      await screen.findByText(reason);
      expect(screen.getByText(CATEGORIES_TITLE)).toBeOnTheScreen();
      expect(
        screen.getByRole('button', { name: new RegExp(`'회사'의 일정을.*${reason}`) }),
      ).toBeOnTheScreen();
      expect(
        screen.getByRole('button', { name: /'개인'의 일정을 아이두 카테고리 '기본'에 넣기$/ }),
      ).toBeOnTheScreen();

      // When
      await fireEvent.press(screen.getByRole('button', { name: /'회사'의 일정을/ }));
      await chooseCategory('업무');

      // Then
      expect(screen.getByText(reason)).toBeOnTheScreen();

      // When
      await fireEvent.press(screen.getByRole('button', { name: /'회사'의 일정을/ }));
      await chooseCategory('기본');

      // Then
      await waitFor(() => expect(screen.queryByText(reason)).not.toBeOnTheScreen());
    });

    it('모두 넣을 기본 카테고리를 다시 고르면 사유가 남고 나눠 넣으면 바뀐 줄에서만 사라진다', async () => {
      // Given
      const reason = '카테고리가 삭제됐어요. 다른 카테고리를 골라주세요';
      await renderSetup({
        startImport: async () =>
          fail(
            createTodoImportApiError({
              code: ErrorCode.TODO_IMPORT_2303,
              details: { targets: [{ targetKey: 'category-1', reason: 'CATEGORY_NOT_FOUND' }] },
            }),
          ),
      });
      await goToCategories();
      await splitAndMoveWorkTo('업무');
      await fireEvent.press(screen.getByRole('switch', SPLIT_SWITCH));
      await goToOptions();
      await pressImport();
      await screen.findByText(reason);

      // When
      await fireEvent.press(screen.getByRole('button', { name: /^넣을 곳, 기본/ }));
      await chooseCategory('기본');

      // Then
      expect(screen.getByText(reason)).toBeOnTheScreen();

      // When
      await fireEvent.press(screen.getByRole('switch', SPLIT_SWITCH));

      // Then
      expect(
        await screen.findByRole('button', { name: new RegExp(`'개인'의 일정을.*${reason}`) }),
      ).toBeOnTheScreen();
      expect(
        screen.getByRole('button', { name: /'회사'의 일정을 아이두 카테고리 '업무'에 넣기$/ }),
      ).toBeOnTheScreen();

      // When
      await fireEvent.press(screen.getByRole('button', { name: /'개인'의 일정을/ }));
      await chooseCategory('기본');

      // Then
      expect(screen.getByText(reason)).toBeOnTheScreen();

      // When
      await fireEvent.press(screen.getByRole('switch', SPLIT_SWITCH));
      await fireEvent.press(await screen.findByRole('button', { name: /^넣을 곳, 기본/ }));
      await chooseCategory('업무');

      // Then
      await waitFor(() => expect(screen.queryByText(reason)).not.toBeOnTheScreen());
    });

    it('이미 진행 중인 가져오기가 있다고 하면 그 가져오기 화면으로 간다', async () => {
      // Given
      await renderSetup({
        startImport: async () =>
          fail(
            createTodoImportApiError({
              code: ErrorCode.TODO_IMPORT_2301,
              details: { importId: OTHER_IMPORT_ID },
            }),
          ),
      });
      await goToCategories();
      await goToOptions();

      // When
      await pressImport();

      // Then
      await waitFor(() =>
        expect(router.replace).toHaveBeenCalledWith({
          pathname: '/todo-import/[importId]',
          params: { importId: OTHER_IMPORT_ID },
        }),
      );
    });

    it('요금제 기간 한도에 막히면 프리미엄 안내를 띄우고 옵션 단계에 남는다', async () => {
      // Given
      const { analytics } = await renderSetup({
        startImport: async () =>
          fail(createTodoImportApiError({ code: ErrorCode.TODO_IMPORT_2302, status: 403 })),
      });
      await goToCategories();
      await goToOptions();

      // When
      await pressImport();

      // Then
      expect(
        await screen.findByText('더 먼 일정은 프리미엄으로 가져올 수 있어요'),
      ).toBeOnTheScreen();
      expect(getTrackedEvents(analytics, 'limit_reached_shown')).toEqual([
        { feature: 'calendar_import', surface: 'todo_import', trigger: 'server' },
      ]);
      expect(screen.getByText(OPTIONS_TITLE)).toBeOnTheScreen();
      expect(router.replace).not.toHaveBeenCalled();
    });

    it('가져오기를 두 번 눌러도 시작 요청은 한 번이다', async () => {
      // Given
      const pending = createPendingResponse(ok({ todoImport: createTodoImportDto() }));
      const { httpClient } = await renderSetup({ startImport: () => pending.response });
      await goToCategories();
      await goToOptions();

      const importButton = screen.getByRole('button', { name: '가져오기' });

      // When
      await fireEvent.press(importButton);
      await fireEvent.press(importButton);
      await act(() => jest.advanceTimersByTimeAsync(0));

      // Then
      expect(findStartRequests(httpClient)).toHaveLength(1);
      await act(async () => pending.settle());
      await waitFor(() => expect(router.replace).toHaveBeenCalledTimes(1));
    });

    it('시작해 진행 화면으로 바뀌는 동안 다시 눌러도 시작 요청은 한 번이다', async () => {
      // Given
      const { httpClient } = await renderSetup();
      await goToCategories();
      await goToOptions();
      // 잠긴 버튼은 이름 대신 로딩을 보여 이름으로 다시 찾지 못한다. 처음 찾은 버튼을 다시 누른다
      const importButton = screen.getByRole('button', { name: '가져오기' });
      await fireEvent.press(importButton);
      await waitFor(() => expect(router.replace).toHaveBeenCalledTimes(1));
      // 연타 가드(600ms)가 지난 뒤다. 화면은 바꾸는 전환이 끝나야 내려가 버튼이 아직 보인다
      await act(() => jest.advanceTimersByTimeAsync(1000));

      // When
      await fireEvent.press(importButton);
      await act(() => jest.advanceTimersByTimeAsync(1000));

      // Then
      expect(findStartRequests(httpClient)).toHaveLength(1);
    });

    it('시작을 기다리는 사이 떠났다가 시작된 뒤 돌아오면 가져오기를 다시 누를 수 있다', async () => {
      // Given
      let isFocused = true;
      jest.mocked(useNavigation).mockImplementation(() => ({
        isFocused: () => isFocused,
        getParent: () => undefined,
        addListener: () => () => undefined,
      }));
      const pending = createPendingResponse(ok({ todoImport: createTodoImportDto() }));
      let startCount = 0;
      const { httpClient } = await renderSetup({
        startImport: async () => {
          startCount += 1;
          return startCount === 1 ? pending.response : ok({ todoImport: createTodoImportDto() });
        },
      });
      await goToCategories();
      await goToOptions();
      await pressImport();
      isFocused = false;
      await act(async () => pending.settle());
      await act(() => jest.advanceTimersByTimeAsync(1000));
      expect(router.replace).not.toHaveBeenCalled();
      isFocused = true;

      // When
      await pressImport();

      // Then
      await waitFor(() => expect(router.replace).toHaveBeenCalledTimes(1));
      expect(findStartRequests(httpClient)).toHaveLength(2);
    });
  });

  describe('진행 중인 가져오기', () => {
    it('진행 중인 가져오기를 알고 있으면 설정 대신 그 진행 화면으로 보낸다', async () => {
      // Given
      const activeImport = createTodoImport();

      // When
      await renderSetup({
        seedQueryCache: (queryClient) => {
          queryClient.setQueryData(TODO_IMPORT_QUERY_KEYS.active(), activeImport);
        },
      });

      // Then
      expect(jest.mocked(Redirect).mock.calls.at(-1)?.[0]).toEqual({
        href: { pathname: '/todo-import/[importId]', params: { importId: IMPORT_ID } },
      });
      expect(screen.queryByText(CALENDARS_TITLE)).not.toBeOnTheScreen();
    });

    it('진행 중으로 알던 값에 낡음 표시가 붙었으면 믿지 않고 설정 화면을 연다', async () => {
      // Given
      const seedStaleActiveImport = async (queryClient: TestDi['queryClient']) => {
        queryClient.setQueryData(TODO_IMPORT_QUERY_KEYS.active(), createTodoImport());
        await invalidateActiveTodoImport(queryClient);
      };

      // When
      await renderSetup({ seedQueryCache: seedStaleActiveImport });

      // Then
      expect(await screen.findByText(CALENDARS_TITLE)).toBeOnTheScreen();
      expect(Redirect).not.toHaveBeenCalled();
    });
  });

  describe('다시 그리기', () => {
    // 단계 조립(폼과 단계를 가진 컴포넌트)만 뒤로 가기 막기를 걸어, 그 호출 수가 단계 조립이 그려진 횟수다
    function countSetupRenders() {
      return jest.mocked(usePreventRemove).mock.calls.length;
    }

    it('캘린더를 고르고 옵션을 바꿔도 단계 조립은 다시 그려지지 않는다', async () => {
      // Given
      await renderSetup();
      await screen.findByRole('button', { name: '다음 · 일정 5개' });
      const renderCountOnCalendars = countSetupRenders();

      // When
      await fireEvent.press(screen.getByRole('checkbox', { name: '회사, 3개' }));
      await screen.findByRole('button', { name: '다음 · 일정 2개' });
      const renderCountAfterChoosing = countSetupRenders();
      await goToCategories();
      await goToOptions();
      const renderCountOnOptions = countSetupRenders();
      await fireEvent.press(screen.getByRole('switch', { name: /시간도 가져오기/ }));
      await fireEvent.press(screen.getByRole('switch', { name: /친구에게 공개/ }));
      await waitFor(() =>
        expect(screen.getByRole('switch', { name: /친구에게 공개/ })).toBeChecked(),
      );

      // Then
      expect(renderCountAfterChoosing).toBe(renderCountOnCalendars);
      expect(countSetupRenders()).toBe(renderCountOnOptions);
      // 단계가 바뀔 때는 다시 그려져, 위 두 값이 같은 것이 세지 못해서가 아니다
      expect(renderCountOnOptions).toBeGreaterThan(renderCountOnCalendars);
    });
  });

  const CATEGORIES_PATH = 'v1/todo-categories';
  const RESOURCE_LIMIT_PATH = 'v1/todos/resource-limits';

  /** 서버가 센 카테고리 사용량을 받아 둔 요금제 */
  function seedEntitlements({
    tier,
    usedCategoryCount,
  }: {
    tier: 'FREE' | 'PREMIUM';
    usedCategoryCount: number;
  }) {
    return (queryClient: TestDi['queryClient']) => {
      queryClient.setQueryData(
        ENTITLEMENT_QUERY_KEYS.snapshot(),
        toEntitlementSnapshot(
          createEntitlementSnapshotDto({ tier, used: { TODO_CATEGORY: usedCategoryCount } }),
        ),
      );
    };
  }

  describe('넣을 곳의 이유', () => {
    it('무료 사용자가 아직 만들 수 있으면 새 카테고리 줄에 더 만들 수 있는 수를 보인다', async () => {
      // Given
      await renderSetup({
        seedQueryCache: seedEntitlements({ tier: 'FREE', usedCategoryCount: 2 }),
      });
      await goToCategories();

      // When
      await fireEvent.press(screen.getByRole('button', { name: /^넣을 곳, 기본/ }));

      // Then
      expect(
        await screen.findByText("무료로 1개 더 만들 수 있어요. '캘린더 일정' 이름으로 시작해요"),
      ).toBeOnTheScreen();
    });

    it('다른 캘린더가 남은 자리에 새 카테고리를 골랐으면 그 이유로 잠근다', async () => {
      // Given
      await renderSetup({
        seedQueryCache: seedEntitlements({ tier: 'FREE', usedCategoryCount: 2 }),
      });
      await goToCategories();
      await fireEvent.press(screen.getByRole('switch', SPLIT_SWITCH));
      await fireEvent.press(await screen.findByRole('button', { name: /'개인'의 일정을/ }));
      await fireEvent.press(await screen.findByText('새 카테고리 만들기'));
      await fireEvent.press(await screen.findByRole('button', { name: '확인' }));
      await screen.findByRole('button', { name: /'개인'의 일정을 아이두 카테고리 '개인'에 넣기/ });

      // When
      await fireEvent.press(screen.getByRole('button', { name: /'회사'의 일정을/ }));

      // Then
      expect(
        await screen.findByText(
          '무료는 카테고리 3개까지예요. 다른 캘린더에 새 카테고리를 이미 골랐어요',
        ),
      ).toBeOnTheScreen();
      expect(screen.queryByText(/무료로는 카테고리를/)).not.toBeOnTheScreen();
    });

    it('프리미엄 사용자에게는 무료 문구 없이 새 카테고리 이름만 알린다', async () => {
      // Given
      await renderSetup({
        seedQueryCache: seedEntitlements({ tier: 'PREMIUM', usedCategoryCount: 2 }),
      });
      await goToCategories();

      // When
      await fireEvent.press(screen.getByRole('button', { name: /^넣을 곳, 기본/ }));

      // Then
      expect(
        await screen.findByText("'캘린더 일정' 이름으로 시작해요. 바꿀 수 있어요"),
      ).toBeOnTheScreen();
      expect(screen.queryByText(/무료/)).not.toBeOnTheScreen();
    });

    it('가득 찬 카테고리의 줄에만 카테고리당 한도를 알린다', async () => {
      // Given
      const { httpClient } = await renderSetup({
        resourceLimits: ok(
          createTodoResourceLimitsDto({
            categories: [
              { categoryId: 1, remainingCount: 0 },
              { categoryId: 2, remainingCount: 295 },
            ],
          }),
        ),
      });
      await waitFor(() => expect(screen.getByRole('button', NEXT_BUTTON)).toBeEnabled());
      await pressNext();
      await screen.findByText(CATEGORIES_TITLE);

      // When
      await splitAndMoveWorkTo('업무');

      // Then
      const selectedLimitRequests = httpClient.get.mock.calls.filter(
        ([url, config]) => url === RESOURCE_LIMIT_PATH && config?.params?.categoryIds === '1,2',
      );
      expect(selectedLimitRequests).toHaveLength(1);
      expect(
        await screen.findAllByText(
          "'기본'에는 할 일을 300개까지 넣을 수 있어요. 가득 찼으니 다른 곳을 골라주세요",
        ),
      ).toHaveLength(1);
      expect(
        screen.getByRole('button', { name: /'회사'의 일정을 아이두 카테고리 '업무'에 넣기$/ }),
      ).toBeOnTheScreen();
    });
  });

  describe('옵션 단계 요약', () => {
    const DEFAULT_RANGE_LABEL = '11월 24일부터 12월 23일까지';

    /** 확인 단계의 기간·캘린더·넣을 곳 줄이 읽히는 글자 */
    async function readReviewRows() {
      const range = await screen.findByRole('button', { name: /^기간, / });
      const rows = [
        range,
        screen.getByRole('button', { name: /^캘린더, / }),
        screen.getByRole('button', { name: /^넣을 곳, / }),
      ];
      return rows.map((row): unknown => row.props.accessibilityLabel);
    }

    function countReads(httpClient: ReturnType<typeof createHttpClientStub>, path: string) {
      return httpClient.get.mock.calls.filter(([url]) => url === path).length;
    }

    /** 줄바꿈을 막는 문자를 걷어 내고 화면에 그려진 글자를 찾는다 */
    function getByShownText(expected: string | RegExp) {
      return screen.getByText(expected, {
        normalizer: (content) =>
          content
            .replaceAll(String.fromCodePoint(0x2060), '')
            .replaceAll(String.fromCodePoint(0x00a0), ' '),
      });
    }

    it('넣을 곳이 한 곳이면 카테고리 단계가 보인 수와 이름을 다시 보이고 요청을 더 보내지 않는다', async () => {
      // Given
      const { httpClient } = await renderSetup();
      await goToCategories();
      expect(screen.getByLabelText('일정 5개, 개인, 회사')).toBeOnTheScreen();
      const categoryReads = countReads(httpClient, CATEGORIES_PATH);
      const limitReads = countReads(httpClient, RESOURCE_LIMIT_PATH);

      // When
      await goToOptions();

      // Then
      expect(await readReviewRows()).toEqual([
        `기간, ${DEFAULT_RANGE_LABEL}`,
        '캘린더, 2개 · 일정 5개',
        '넣을 곳, 기본',
      ]);
      expect(getByShownText('11월 24일~12월 23일')).toBeOnTheScreen();
      expect(countReads(httpClient, CATEGORIES_PATH)).toBe(categoryReads);
      expect(countReads(httpClient, RESOURCE_LIMIT_PATH)).toBe(limitReads);
    });

    it('일정이 하나면 하나로 센다', async () => {
      // Given
      await renderSetup({ personalEventCount: 1 });
      await screen.findByRole('button', { name: '다음 · 일정 4개' });
      await fireEvent.press(screen.getByRole('checkbox', { name: '회사, 3개' }));
      await screen.findByRole('button', { name: '다음 · 일정 1개' });
      await goToCategories();

      // When
      await goToOptions();

      // Then
      expect(await readReviewRows()).toEqual([
        `기간, ${DEFAULT_RANGE_LABEL}`,
        '캘린더, 1개 · 일정 1개',
        '넣을 곳, 기본',
      ]);
    });

    it('해를 넘는 기간은 끝 날에만 해를 붙인다', async () => {
      // Given
      await renderSetup({
        seedQueryCache: seedEntitlements({ tier: 'PREMIUM', usedCategoryCount: 2 }),
      });
      await screen.findByRole('button', { name: '다음 · 일정 5개' });
      await fireEvent.press(screen.getByRole('radio', { name: '3개월' }));
      await goToCategories();

      // When
      await goToOptions();

      // Then
      expect(
        await screen.findByRole('button', {
          name: /^기간, 11월 24일부터 2027년 2월 \d+일까지$/,
        }),
      ).toBeOnTheScreen();
      expect(getByShownText(/^11월 24일~2027년 2월 \d+일$/)).toBeOnTheScreen();
    });

    it('한도를 읽지 못한 채 와도 요약 자리에 다시 시도를 보이고 가져오기는 그대로 눌린다', async () => {
      // Given
      const { httpClient } = await renderSetup({
        resourceLimits: fail(createTodoImportApiError({ code: ErrorCode.SYS_0001 })),
      });
      await waitFor(() => expect(screen.getByRole('button', NEXT_BUTTON)).toBeEnabled());
      await pressNext();
      await screen.findByText('카테고리를 불러오지 못했어요');

      // When
      await goToOptions();

      // Then
      expect(await screen.findByText('카테고리를 불러오지 못했어요')).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: '다시 시도' })).toBeOnTheScreen();
      await pressImport();
      await waitFor(() => expect(findStartRequests(httpClient)).toHaveLength(1));
    });

    it('자리가 모자라면 카테고리 단계처럼 실제로 들어가는 수를 보인다', async () => {
      // Given
      await renderSetup({
        resourceLimits: ok(
          createTodoResourceLimitsDto({
            categories: [{ categoryId: 1, remainingCount: 3 }],
          }),
        ),
      });
      await waitFor(() => expect(screen.getByRole('button', NEXT_BUTTON)).toBeEnabled());
      await pressNext();
      expect(
        await screen.findByRole('button', {
          name: /^넣을 곳, 기본, '기본'에는 3개만 더 들어가요.*나머지 2개는 건너뛰어요/,
        }),
      ).toBeOnTheScreen();

      // When
      await goToOptions();

      // Then
      expect(await readReviewRows()).toEqual([
        `기간, ${DEFAULT_RANGE_LABEL}`,
        '캘린더, 2개 · 일정 5개 중 3개',
        '넣을 곳, 기본',
      ]);
    });

    it('캘린더마다 다른 곳에 넣으면 이름 대신 곳 수를 보인다', async () => {
      // Given
      await renderSetup();
      await goToCategories();
      await splitAndMoveWorkTo('업무');

      // When
      await goToOptions();

      // Then
      expect(await readReviewRows()).toEqual([
        `기간, ${DEFAULT_RANGE_LABEL}`,
        '캘린더, 2개 · 일정 5개',
        '넣을 곳, 카테고리 2곳',
      ]);
    });

    it('캘린더마다 나눠도 모두 같은 곳에 넣으면 그곳의 이름을 보인다', async () => {
      // Given
      await renderSetup();
      await goToCategories();
      await splitAndMoveWorkTo('기본');

      // When
      await goToOptions();

      // Then
      expect(await readReviewRows()).toEqual([
        `기간, ${DEFAULT_RANGE_LABEL}`,
        '캘린더, 2개 · 일정 5개',
        '넣을 곳, 기본',
      ]);
    });
  });

  describe('확인 단계에서 고치기', () => {
    it.each([
      ['기간', /^기간, /, CALENDARS_TITLE],
      ['캘린더', /^캘린더, /, CALENDARS_TITLE],
      ['넣을 곳', /^넣을 곳, /, CATEGORIES_TITLE],
    ])('%s 줄을 누르면 그것을 고르는 단계로 바로 간다', async (_case, rowName, expectedTitle) => {
      // Given
      await renderSetup();
      await goToCategories();
      await goToOptions();

      // When
      await fireEvent.press(await screen.findByRole('button', { name: rowName }));

      // Then
      expect(await screen.findByText(expectedTitle)).toBeOnTheScreen();
      expect(screen.queryByText(OPTIONS_TITLE)).not.toBeOnTheScreen();
    });

    it('캘린더 하나만 고치고 돌아와도 고른 기간·넣을 곳·옵션은 남아 그대로 시작한다', async () => {
      // Given
      const { httpClient } = await renderSetup();
      await screen.findByRole('button', { name: '다음 · 일정 5개' });
      await fireEvent.press(screen.getByRole('radio', { name: '1주' }));
      await goToCategories();
      await fireEvent.press(screen.getByRole('button', { name: /^넣을 곳, 기본/ }));
      await chooseCategory('업무');
      await goToOptions();
      await fireEvent.press(screen.getByRole('switch', { name: /친구에게 공개/ }));

      // When
      await fireEvent.press(await screen.findByRole('button', { name: /^캘린더, / }));
      await screen.findByText(CALENDARS_TITLE);
      await fireEvent.press(await screen.findByRole('checkbox', { name: '회사, 3개' }));
      await goToCategories();
      await goToOptions();
      await pressImport();

      // Then
      await waitFor(() => expect(findStartRequests(httpClient)).toHaveLength(1));
      expect(findStartRequests(httpClient)[0]?.[1]).toMatchObject({
        startDate: '2026-11-24',
        endDate: '2026-11-30',
        visibility: 'PUBLIC',
        targets: [{ targetKey: 'category-2', kind: 'EXISTING_CATEGORY', categoryId: 2 }],
        collections: [
          { collectionKey: PERSONAL.collectionKey, targetKey: 'category-2', expectedItemCount: 2 },
        ],
      });
    });
  });

  describe('시작 실패 안내', () => {
    it('진행 중이라는 실패에 가져오기 id가 빠져 오면 오류 안내를 띄우고 옵션 단계에 남는다', async () => {
      // Given
      await renderSetup({
        startImport: async () =>
          fail(createTodoImportApiError({ code: ErrorCode.TODO_IMPORT_2301, details: null })),
      });
      await goToCategories();
      await goToOptions();

      // When
      await pressImport();

      // Then
      // 테스트의 서버 오류는 서버 카탈로그 문구를 싣는다
      expect(
        await screen.findByText('이미 진행 중인 캘린더 가져오기가 있습니다.'),
      ).toBeOnTheScreen();
      expect(screen.getByText(OPTIONS_TITLE)).toBeOnTheScreen();
      expect(router.replace).not.toHaveBeenCalled();
    });

    it('거절된 넣을 곳이 고른 캘린더와 하나도 맞지 않으면 오류 안내를 띄우고 옵션 단계에 남는다', async () => {
      // Given
      await renderSetup({
        startImport: async () =>
          fail(
            createTodoImportApiError({
              code: ErrorCode.TODO_IMPORT_2303,
              details: { targets: [{ targetKey: 'category-9', reason: 'CATEGORY_NOT_FOUND' }] },
            }),
          ),
      });
      await goToCategories();
      await goToOptions();

      // When
      await pressImport();

      // Then
      // 테스트의 서버 오류는 서버 카탈로그 문구를 싣는다
      expect(await screen.findByText('가져올 카테고리를 쓸 수 없습니다.')).toBeOnTheScreen();
      expect(screen.getByText(OPTIONS_TITLE)).toBeOnTheScreen();
      expect(screen.queryByText(CATEGORIES_TITLE)).not.toBeOnTheScreen();
    });
  });

  describe('기간을 바꿔 다시 읽기', () => {
    it('종료일을 고르는 중 구독이 반영되면 무료 마감일 다음 날도 선택할 수 있다', async () => {
      // Given
      const { queryClient } = await renderSetup({
        seedQueryCache: seedEntitlements({ tier: 'FREE', usedCategoryCount: 0 }),
      });
      await userEvent.press(await screen.findByRole('button', { name: /^종료일, / }));
      const nextDay = { name: /2026년 12월 24일/ };
      expect(await screen.findByRole('button', nextDay)).toBeDisabled();

      // When
      await act(async () => {
        seedEntitlements({ tier: 'PREMIUM', usedCategoryCount: 0 })(queryClient);
        await deliverQueryNotifications();
      });

      // Then
      expect(screen.getByRole('button', nextDay)).toBeEnabled();
      expect(screen.queryByText(/^무료는 30일/)).toBeNull();
    });

    it('바꾼 기간의 일정을 읽는 동안 다음 버튼이 꺼졌다가 다 읽으면 켜진다', async () => {
      // Given
      const { todoImportSource } = await renderSetup();
      await screen.findByRole('button', { name: '다음 · 일정 5개' });
      const nextButton = screen.getByRole('button', NEXT_BUTTON);
      await waitFor(() => expect(nextButton).toBeEnabled());
      const readPreview = todoImportSource.previewEvents.getMockImplementation();
      if (readPreview == null) {
        throw new Error('일정 미리 읽기 응답을 정하지 않았습니다');
      }
      const previewGate = Promise.withResolvers<void>();
      todoImportSource.previewEvents.mockImplementation(async (input) => {
        await previewGate.promise;
        return readPreview(input);
      });

      // When
      await fireEvent.press(screen.getByRole('radio', { name: '1주' }));

      // Then
      await waitFor(() => expect(screen.getByRole('button', NEXT_BUTTON)).toBeDisabled());

      // When
      await act(async () => previewGate.resolve());

      // Then
      await waitFor(() => expect(screen.getByRole('button', NEXT_BUTTON)).toBeEnabled());
    });
  });
});
