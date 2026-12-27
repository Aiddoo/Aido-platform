import { Text } from '@src/shared/ui';
import {
  dismissTopSheetByUser,
  startDismissingTopSheet,
} from '@src/testing/mocks/react-native-true-sheet-reanimated';
import { renderScreen } from '@src/testing/render';
import { act } from '@testing-library/react-native';
import { Keyboard } from 'react-native';

import { BottomSheet } from './bottom-sheet';
import { KeyboardBottomSheet } from './keyboard-bottom-sheet';

describe('BottomSheet 닫힘 알림', () => {
  it('열리기 전에 닫혀도 다 열린 뒤 닫아 닫혔다고 한 번 알려 route가 투명하게 남지 않는다', async () => {
    // Given
    const onOpenChange = jest.fn();
    const sheet = (isOpen: boolean) => (
      <BottomSheet isOpen={isOpen} onOpenChange={onOpenChange}>
        <Text>내용</Text>
      </BottomSheet>
    );
    const { rerender } = await renderScreen(sheet(true));

    // When
    await rerender(sheet(false));
    await rerender(sheet(false));

    // Then
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('처음부터 닫혀 있으면 알리지 않는다', async () => {
    // Given
    const onOpenChange = jest.fn();

    // When
    await renderScreen(
      <BottomSheet isOpen={false} onOpenChange={onOpenChange}>
        <Text>내용</Text>
      </BottomSheet>,
    );

    // Then
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('사용자가 끌어 내려 닫으면 닫기 시작을 먼저, 닫힘을 한 번 알린다', async () => {
    // Given
    const events: string[] = [];
    await renderScreen(
      <BottomSheet
        isOpen
        onCloseStart={() => events.push('close-start')}
        onOpenChange={(isOpen) => events.push(`open-change:${isOpen}`)}
      >
        <Text>내용</Text>
      </BottomSheet>,
    );

    // When
    await act(async () => dismissTopSheetByUser());

    // Then
    expect(events).toEqual(['close-start', 'open-change:false']);
  });

  it('iOS는 닫히기 시작할 때 아래 입력의 포커스를 돌려 키보드가 함께 올라온다', async () => {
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
    expect(onFocusReturn).toHaveBeenCalledTimes(1);
  });
});

describe('KeyboardBottomSheet 닫기', () => {
  it('끌어 내려 닫으면 키보드를 내리고 닫혔다고 알린다', async () => {
    // Given
    const dismissKeyboard = jest.spyOn(Keyboard, 'dismiss');
    const onOpenChange = jest.fn();
    await renderScreen(
      <KeyboardBottomSheet isOpen onOpenChange={onOpenChange}>
        <Text>내용</Text>
      </KeyboardBottomSheet>,
    );

    // When
    await act(async () => dismissTopSheetByUser());

    // Then
    expect(dismissKeyboard).toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
