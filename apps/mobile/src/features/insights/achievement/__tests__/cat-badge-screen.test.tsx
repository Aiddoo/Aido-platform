import '@src/shared/i18n/init';
import { ok } from '@src/core/errors/result';
import {
  createHttpClientStub,
  createRouteParamsFake,
  createTestDi,
  respondByPath,
} from '@src/testing/core';
import { layoutSheetRoute } from '@src/testing/layout';
import { renderScreen } from '@src/testing/render';
import { screen } from '@testing-library/react-native';
import { Redirect } from 'expo-router';

import CatBadgeSheetRoute from '../../../../../app/(app)/cat-badges/[catBadgeId]';
import { createCatBadgeDto, createCatBadgeListDto } from './achievement.fixtures';

async function renderCatBadge(catBadgeId: string) {
  createRouteParamsFake({ catBadgeId });
  const httpClient = createHttpClientStub();
  httpClient.get.mockImplementation(
    respondByPath({
      'v1/cat-badges': ok(
        createCatBadgeListDto({
          items: [createCatBadgeDto({ id: 'white_cat', targetCount: 100, currentCount: 87 })],
        }),
      ),
    }),
  );
  await renderScreen(<CatBadgeSheetRoute />, {
    di: createTestDi({ ports: { httpClient } }),
    withLocalDate: true,
  });
  return { httpClient };
}

describe('CatBadgeSheetRoute', () => {
  it('아직 만나지 못한 고양이는 남은 수와 할 일로 가는 버튼을 보인다', async () => {
    // When
    await renderCatBadge('white_cat');
    await layoutSheetRoute();

    // Then
    expect(await screen.findByText('하얀 고양이')).toBeOnTheScreen();
    expect(screen.getByText('주간 배지 13개 더')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: '할 일 하러 가기' })).toBeOnTheScreen();
  });

  it('앱이 모르는 고양이 주소는 배지 화면으로 돌려보내고 묻지 않는다', async () => {
    // When
    const { httpClient } = await renderCatBadge('new_cat');

    // Then
    expect(jest.mocked(Redirect).mock.calls.at(-1)?.[0]).toEqual({ href: '/achievements' });
    expect(httpClient.get).not.toHaveBeenCalled();
  });
});
