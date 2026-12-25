import '@src/shared/i18n/init';
import { createTestQueryClient, createTestDi } from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { screen, userEvent } from '@testing-library/react-native';
import { type ComponentProps, Suspense, useState } from 'react';

import { createTodoCategoryWithCount } from '../__tests__/todo-category.fixtures';
import { TodoCategoryPolicy } from '../domains/todo-category.model';
import { TODO_CATEGORY_QUERY_KEYS } from '../queries/todo-category-query-keys';
import { CategoryPicker } from './category-picker';

type CategoryPickerProps = ComponentProps<typeof CategoryPicker>;

function PickerWithState({ onChange, filters }: Pick<CategoryPickerProps, 'onChange' | 'filters'>) {
  const [categoryId, setCategoryId] = useState(1);

  return (
    <CategoryPicker
      value={categoryId}
      onChange={(next) => {
        setCategoryId(next);
        onChange(next);
      }}
      filters={filters}
    />
  );
}

async function renderPicker(
  onChange: CategoryPickerProps['onChange'],
  { filters }: Pick<CategoryPickerProps, 'filters'> = {},
) {
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  queryClient.setQueryData(TODO_CATEGORY_QUERY_KEYS.list(), {
    categories: [
      createTodoCategoryWithCount({ id: 1, name: '개인', sortOrder: 0 }),
      createTodoCategoryWithCount({ id: 2, name: '운동', sortOrder: 1 }),
      createTodoCategoryWithCount({ id: -1, name: '저장 중', sortOrder: 2 }),
    ],
  });
  await renderScreen(
    <Suspense fallback={null}>
      <PickerWithState onChange={onChange} filters={filters} />
    </Suspense>,
    { di: createTestDi({ ports: { queryClient } }) },
  );
}

describe('CategoryPicker', () => {
  it('카테고리를 라디오로 알리고 누르는 즉시 고른 카테고리를 알린다', async () => {
    // Given
    const user = userEvent.setup();
    const onChange = jest.fn();
    await renderPicker(onChange);

    // When
    await user.press(await screen.findByRole('radio', { name: '운동' }));

    // Then
    expect(screen.getByRole('radio', { name: '운동' }).props.accessibilityState).toMatchObject({
      checked: true,
    });
    expect(screen.getByRole('radio', { name: '개인' }).props.accessibilityState).toMatchObject({
      checked: false,
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(2);
  });

  it('지우는 카테고리의 옮길 곳을 고를 때는 그 카테고리와 저장 중인 임시 행을 보이지 않는다', async () => {
    // Given
    const deleting = createTodoCategoryWithCount({ id: 2, name: '운동', sortOrder: 1 });

    // When
    await renderPicker(jest.fn(), {
      filters: (category) => TodoCategoryPolicy.isMoveTarget(category, deleting),
    });

    // Then
    expect(await screen.findByRole('radio', { name: '개인' })).toBeOnTheScreen();
    expect(screen.queryByRole('radio', { name: '운동' })).toBeNull();
    expect(screen.queryByRole('radio', { name: '저장 중' })).toBeNull();
  });
});
