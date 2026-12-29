import { renderRouteHook } from '@src/testing/render-route-hook';
import { act } from '@testing-library/react-native';
import { router } from 'expo-router';
import { z } from 'zod';

import { routeIdSchema } from '../schemas/route-params.schema';
import { useRouteParams, useView } from './use-route-params';

jest.unmock('expo-router');

const schema = z.object({
  id: routeIdSchema.optional().catch(undefined),
  ids: z
    .codec(z.string(), z.array(routeIdSchema), {
      decode: (value) => value.split(','),
      encode: (ids) => ids.join(','),
    })
    .optional()
    .catch(undefined),
  sort: z.enum(['LATEST', 'POPULAR']).catch('LATEST'),
  isEditing: z.stringbool().catch(false),
});

describe('useRouteParams', () => {
  it('URL을 읽을 때 숫자, 목록, 정렬, 편집 상태를 복원한다', async () => {
    // Given
    const url = '/friends?id=12&ids=12,15&sort=POPULAR&isEditing=true';

    // When
    const route = await renderRouteHook(() => useRouteParams(schema), { url });

    // Then
    expect(route.hook()[0]).toEqual({
      id: 12,
      ids: [12, 15],
      sort: 'POPULAR',
      isEditing: true,
    });
  });

  it.each([
    'id=abc&sort=OLDEST&isEditing=maybe',
    'id=&sort=&isEditing=',
    'id=012&sort=latest&isEditing=x',
    'id=1&id=2&sort=POPULAR&sort=LATEST&isEditing=true&isEditing=false',
  ])('잘못된 URL 값은 각각 기본값으로 읽고 주소는 그대로 둔다 (%s)', async (query) => {
    // Given
    const url = `/friends?${query}`;

    // When
    const route = await renderRouteHook(() => useRouteParams(schema), { url });

    // Then
    expect(route.hook()[0]).toEqual({
      id: undefined,
      ids: undefined,
      sort: 'LATEST',
      isEditing: false,
    });
    expect(route.url()).toBe(url);
  });

  it('선택한 번호와 목록을 한 번에 바꿔도 다른 URL 값은 유지한다', async () => {
    // Given
    const route = await renderRouteHook(() => useRouteParams(schema), {
      url: '/friends?other=keep',
    });

    // When
    await route.run(([, setParams]) => setParams({ id: 12, ids: [12, 15] }));

    // Then
    expect(route.url()).toBe('/friends?other=keep&id=12&ids=12%2C15');
    expect(route.hook()[0]).toMatchObject({ id: 12, ids: [12, 15] });
  });

  it('선택과 편집 상태를 지우면 해당 키만 사라지고 새 정렬이 적용된다', async () => {
    // Given
    const route = await renderRouteHook(() => useRouteParams(schema), {
      url: '/friends?id=12&isEditing=true&other=keep',
    });

    // When
    await route.run(([, setParams]) =>
      setParams({ id: undefined, isEditing: undefined, sort: 'POPULAR' }),
    );

    // Then
    expect(route.url()).toBe('/friends?other=keep&sort=POPULAR');
    expect(route.hook()[0]).toMatchObject({ id: undefined, isEditing: false, sort: 'POPULAR' });
  });
});

const viewSchema = z.enum(['friends', 'receiver']).catch('friends');

describe('useView', () => {
  it('URL 값을 읽는다', async () => {
    // Given
    const url = '/friends?view=receiver';

    // When
    const route = await renderRouteHook(() => useView('view', viewSchema), { url });

    // Then
    expect(route.hook()[0]).toBe('receiver');
  });

  it.each(['/friends', '/friends?view=unknown', '/friends?view=receiver&view=friends'])(
    '없거나 잘못된 값은 .catch의 기본값으로 읽는다: %s',
    async (url) => {
      // When
      const route = await renderRouteHook(() => useView('view', viewSchema), { url });

      // Then
      expect(route.hook()[0]).toBe('friends');
    },
  );

  it('setView는 그 키만 바꾸고 다른 URL 값을 남긴다', async () => {
    // Given
    const route = await renderRouteHook(() => useView('view', viewSchema), {
      url: '/friends?isEditing=true',
    });

    // When
    await route.run(([_view, setView]) => setView('receiver'));

    // Then
    expect(route.url()).toBe('/friends?isEditing=true&view=receiver');
    expect(route.hook()[0]).toBe('receiver');
  });

  it('다른 화면이 위에 열린 뒤 부른 setView는 그 화면이 아니라 훅을 부른 화면에 쓴다', async () => {
    // Given
    const route = await renderRouteHook(() => useView('view', viewSchema), {
      url: '/friends',
      routes: ['notifications'],
    });
    const [, setView] = route.hook();
    await act(async () => router.push('/notifications'));

    // When
    await act(async () => setView('receiver'));

    // Then
    expect(route.url()).toBe('/notifications');

    // When
    await act(async () => router.back());

    // Then
    expect(route.url()).toBe('/friends?view=receiver');
    expect(route.hook()[0]).toBe('receiver');
  });
});
