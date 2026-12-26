import '@src/shared/i18n/init';
import { PLAN_CATALOG } from '@aido/api/vocabulary';
import { fail, ok } from '@src/core/errors/result';
import { createEntitlementSnapshotDto } from '@src/features/billing/subscription/__tests__/entitlement.fixtures';
import { ENTITLEMENT_QUERY_KEYS } from '@src/features/billing/subscription/queries/entitlement-query-keys';
import { createCurrentUserDto } from '@src/features/identity/user/__tests__/user.fixtures';
import {
  createAnalyticsStub,
  createHttpClientStub,
  createRouteParamsFake,
  createTestDi,
  getTrackedEvents,
  respondByPath,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import TodoCategorySettingsScreen from '../../../../../app/(app)/(tabs)/(me,todos)/settings/category-settings';
import {
  createTodoCategoryApiError,
  createTodoCategoryDto,
  createTodoCategoryListDto,
} from './todo-category.fixtures';

const FREE_CATEGORY_LIMIT = PLAN_CATALOG.TODO_CATEGORY.free;

async function renderCategorySettings({
  usedCategories = 2,
  params = {},
}: { usedCategories?: number; params?: Record<string, string> } = {}) {
  const httpClient = createHttpClientStub();
  httpClient.get.mockImplementation(
    respondByPath({
      'v1/auth/me': ok(createCurrentUserDto()),
      'v1/entitlements': ok(
        createEntitlementSnapshotDto({ used: { TODO_CATEGORY: usedCategories } }),
      ),
      'v1/todo-categories': ok(createTodoCategoryListDto()),
    }),
  );
  const analytics = createAnalyticsStub();
  createRouteParamsFake(params);
  const { di } = await renderScreen(<TodoCategorySettingsScreen />, {
    di: createTestDi({ ports: { httpClient, analytics } }),
    withLocalDate: true,
    withOverlay: true,
  });
  await screen.findByText('업무');
  // 요금제를 받기 전에는 막지 않는다. 받은 뒤에 누른다
  await waitFor(() =>
    expect(di.queryClient.getQueryData(ENTITLEMENT_QUERY_KEYS.snapshot())).toBeDefined(),
  );

  return { analytics, httpClient };
}

describe('TodoCategorySettingsScreen', () => {
  describe('추가', () => {
    it('요금제 한도 안이면 카테고리 만들기로 간다', async () => {
      // Given
      const { analytics } = await renderCategorySettings({
        usedCategories: FREE_CATEGORY_LIMIT - 1,
      });

      // When
      await fireEvent.press(screen.getByLabelText('카테고리 추가'));

      // Then
      expect(router.push).toHaveBeenCalledTimes(1);
      expect(router.push).toHaveBeenCalledWith('/todo-categories/new');
      expect(getTrackedEvents(analytics, 'limit_reached_shown')).toEqual([]);
    });

    it('요금제 한도만큼 만들었으면 만들기로 가지 않고 한도 안내를 띄운다', async () => {
      // Given
      const { analytics } = await renderCategorySettings({ usedCategories: FREE_CATEGORY_LIMIT });

      // When
      await fireEvent.press(screen.getByLabelText('카테고리 추가'));

      // Then
      expect(await screen.findByRole('button', { name: '프리미엄 보기' })).toBeOnTheScreen();
      expect(router.push).not.toHaveBeenCalled();
      expect(getTrackedEvents(analytics, 'limit_reached_shown')).toEqual([
        { feature: 'category_limit', surface: 'category_create', trigger: 'precheck' },
      ]);
    });
  });

  describe('목록', () => {
    it('줄을 누르면 그 카테고리의 수정으로 간다', async () => {
      // Given
      await renderCategorySettings();

      // When
      await fireEvent.press(screen.getByRole('button', { name: '업무' }));

      // Then
      expect(router.push).toHaveBeenCalledWith({
        pathname: '/todo-categories/[categoryId]/edit',
        params: { categoryId: 2 },
      });
    });

    it('순서 바꾸기 주소로 열어도 같은 목록이다', async () => {
      // When
      await renderCategorySettings({ params: { view: 'reorder' } });
      await fireEvent.press(screen.getByRole('button', { name: '업무' }));

      // Then
      expect(screen.queryByRole('tab')).toBeNull();
      expect(router.push).toHaveBeenCalledTimes(1);
    });

    it('스크린리더로 한 칸 내리면 바뀐 자리로 순서를 저장한다', async () => {
      // Given
      const { httpClient } = await renderCategorySettings();
      httpClient.patch.mockResolvedValue(ok({ message: 'ok', category: createTodoCategoryDto() }));

      // When
      await fireEvent(screen.getByRole('button', { name: '기본' }), 'accessibilityAction', {
        nativeEvent: { actionName: 'moveDown' },
      });

      // Then
      await waitFor(() =>
        expect(httpClient.patch).toHaveBeenCalledWith('v1/todo-categories/1/reorder', {
          targetCategoryId: 2,
          position: 'after',
        }),
      );
    });

    it('순서 저장이 실패하면 원래 순서로 돌아간다', async () => {
      // Given
      const { httpClient } = await renderCategorySettings();
      httpClient.patch.mockResolvedValue(fail(createTodoCategoryApiError()));

      // When
      await fireEvent(screen.getByRole('button', { name: '기본' }), 'accessibilityAction', {
        nativeEvent: { actionName: 'moveDown' },
      });

      // Then
      await waitFor(() => expect(httpClient.patch).toHaveBeenCalledTimes(1));
      await waitFor(() =>
        expect(
          screen.getAllByTestId(/^category-row-/u).map((row) => row.props.accessibilityLabel),
        ).toEqual(['기본', '업무']),
      );
    });
  });
});
