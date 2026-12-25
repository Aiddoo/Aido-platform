import '@src/shared/i18n/init';
import { createTestDi } from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native';
import { range } from 'es-toolkit';
import { Profiler } from 'react';

import { CATEGORY_COLOR_OPTIONS } from '../constants/todo-category.constants';
import { CategoryColorInput } from './category-color-input';

async function renderColorInput(value: string = CATEGORY_COLOR_OPTIONS[0]) {
  const onChange = jest.fn();
  const onRender = jest.fn();
  await renderScreen(
    <Profiler id="color-input" onRender={onRender}>
      <CategoryColorInput value={value} onChange={onChange} />
    </Profiler>,
    { di: createTestDi(), withOverlay: true },
  );

  return { onChange, onRender };
}

describe('CategoryColorInput', () => {
  it('준비한 색에 없는 색이면 마지막 칸이 직접 고른 색으로 골라져 있다', async () => {
    // When
    await renderColorInput('#123456');

    // Then
    expect(screen.getByRole('button', { name: '직접 고른 색 바꾸기' })).toBeSelected();
    expect(screen.queryAllByRole('radio', { checked: true })).toHaveLength(0);
  });

  it('색 막대를 60번 움직여도 고르기 전에는 다시 그리지 않고, 고르면 한 번 알린다', async () => {
    // Given
    const user = userEvent.setup();
    const { onChange, onRender } = await renderColorInput();
    await user.press(screen.getByRole('button', { name: '색 직접 고르기' }));
    const hueKnob = await screen.findByLabelText('색');
    onRender.mockClear();

    // When
    for (const _move of range(60)) {
      await fireEvent(hueKnob, 'accessibilityAction', {
        nativeEvent: { actionName: 'increment' },
      });
    }

    // Then
    expect(onRender).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();

    // When
    await user.press(screen.getByRole('button', { name: '이 색으로' }));

    // Then
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    expect(onChange).toHaveBeenCalledWith(expect.stringMatching(/^#[0-9A-F]{6}$/u));
    expect(onChange).not.toHaveBeenCalledWith(CATEGORY_COLOR_OPTIONS[0]);
  });

  it('막대를 움직이지 않고 고르면 쓰던 색 그대로다', async () => {
    // Given
    const user = userEvent.setup();
    const { onChange } = await renderColorInput('#123456');
    await user.press(screen.getByRole('button', { name: '직접 고른 색 바꾸기' }));

    // When
    await user.press(await screen.findByRole('button', { name: '이 색으로' }));

    // Then
    await waitFor(() => expect(onChange).toHaveBeenCalledWith('#123456'));
  });
});
