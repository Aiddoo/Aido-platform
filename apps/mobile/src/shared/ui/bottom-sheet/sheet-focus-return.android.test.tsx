import { Text } from '@src/shared/ui';
import {
  dismissTopSheetByUser,
  startDismissingTopSheet,
} from '@src/testing/mocks/react-native-true-sheet-reanimated';
import { renderScreen } from '@src/testing/render';
import { act } from '@testing-library/react-native';

import { BottomSheet } from './bottom-sheet';

describe('Android에서 아래 입력에 포커스 돌리기', () => {
  it('위 시트가 다 닫힌 뒤에 한 번 돌려 아래 시트가 키보드 뒤에 숨지 않는다', async () => {
    // Given
    const onFocusReturn = jest.fn();
    await renderScreen(
      <BottomSheet isOpen onFocusReturn={onFocusReturn}>
        <Text>내용</Text>
      </BottomSheet>,
    );

    // When
    await act(async () => startDismissingTopSheet());

    // Then
    expect(onFocusReturn).not.toHaveBeenCalled();

    // When
    await act(async () => dismissTopSheetByUser());

    // Then
    expect(onFocusReturn).toHaveBeenCalledTimes(1);
  });
});
