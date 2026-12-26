import '@src/shared/i18n/init';
import {
  delayTopSheetDismissal,
  dismissTopSheetByUser,
} from '@src/testing/mocks/react-native-true-sheet-reanimated';
import { pressTwiceInSameFrame } from '@src/testing/press';
import { renderScreen } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { noop } from 'es-toolkit';
import { Pressable, Text } from 'react-native';

import { useConfirmBottomSheet } from './use-confirm-bottom-sheet';

function Harness({
  onConfirm,
  onResult,
}: {
  onConfirm: () => Promise<void>;
  onResult: (isConfirmed: boolean) => void;
}) {
  const confirmBottomSheet = useConfirmBottomSheet();

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        confirmBottomSheet
          .openAsync({
            title: '삭제할까요?',
            confirmLabel: '삭제',
            cancelLabel: '취소',
            confirmTestID: 'confirm',
            onConfirm,
          })
          .then(onResult, noop);
      }}
    >
      <Text>open</Text>
    </Pressable>
  );
}

async function openSheet(onConfirm: () => Promise<void>) {
  const onResult = jest.fn();
  await renderScreen(<Harness onConfirm={onConfirm} onResult={onResult} />, { withOverlay: true });
  await fireEvent.press(screen.getByText('open'));
  await screen.findByText('삭제할까요?');

  return onResult;
}

// fireEvent.press는 onConfirm이 끝나야 풀린다. 닫히는 act 안에서 눌러 그리기만 마치고 약속은 쥔다
async function pressConfirm() {
  let confirmPress: Promise<void> = Promise.resolve();
  await act(async () => {
    confirmPress = fireEvent.press(screen.getByTestId('confirm'));
  });

  return { confirmPress };
}

describe('useConfirmBottomSheet onConfirm', () => {
  setupFakeTimersPerTest();

  it('실행하는 동안 열려 있고 취소할 수 없으며 끝나면 닫고 true를 돌려준다', async () => {
    // Given
    const deferred = Promise.withResolvers<void>();
    const onConfirm = jest.fn(() => deferred.promise);
    const onResult = await openSheet(onConfirm);

    // When
    const { confirmPress } = await pressConfirm();
    await fireEvent.press(screen.getByText('취소'));

    // Then
    expect(onConfirm).toHaveBeenCalledTimes(1);
    // 진행 중에는 확인 버튼이 눌리지 않는 진행 상태다
    expect(screen.getByTestId('confirm')).toBeDisabled();
    expect(screen.getByText('삭제할까요?')).toBeOnTheScreen();
    expect(onResult).not.toHaveBeenCalled();

    // When
    await act(async () => {
      deferred.resolve();
      await confirmPress;
    });

    // Then
    expect(onResult).toHaveBeenCalledWith(true);
    expect(screen.queryByText('삭제할까요?')).toBeNull();
  });

  it('onConfirm이 던지면 시트를 남기고 다시 눌러 끝낼 수 있다', async () => {
    // Given
    const failed = Promise.withResolvers<void>();
    const retried = Promise.withResolvers<void>();
    const onConfirm = jest
      .fn<Promise<void>, []>()
      .mockReturnValueOnce(failed.promise)
      .mockReturnValueOnce(retried.promise);
    const onResult = await openSheet(onConfirm);
    const { confirmPress } = await pressConfirm();

    // When
    await act(async () => {
      failed.reject(new Error('삭제 실패'));
      await confirmPress;
    });

    // Then
    expect(screen.getByText('삭제할까요?')).toBeOnTheScreen();
    expect(screen.getByTestId('confirm')).toBeEnabled();
    expect(screen.getByText('취소')).toBeEnabled();
    expect(onResult).not.toHaveBeenCalled();

    // When
    // 확인 버튼은 연타 가드(600ms)가 지난 뒤의 누름만 받는다
    await act(() => jest.advanceTimersByTimeAsync(600));
    const { confirmPress: retryPress } = await pressConfirm();
    await act(async () => {
      retried.resolve();
      await retryPress;
    });

    // Then
    expect(onConfirm).toHaveBeenCalledTimes(2);
    expect(onResult).toHaveBeenCalledWith(true);
    expect(screen.queryByText('삭제할까요?')).toBeNull();
  });

  it('같은 프레임에 확인을 두 번 눌러도 onConfirm은 한 번이다', async () => {
    // Given
    const deferred = Promise.withResolvers<void>();
    const onConfirm = jest.fn(() => deferred.promise);
    const onResult = await openSheet(onConfirm);
    const confirm = screen.getByTestId('confirm');

    // When
    await pressTwiceInSameFrame(confirm);
    await act(async () => {
      deferred.resolve();
    });

    // Then
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(onResult).toHaveBeenCalledWith(true);
  });

  it('도는 동안에는 끌어 내려도 닫히지 않고, 돌지 않을 때 끌어 내리면 false를 돌려준다', async () => {
    // Given
    const failed = Promise.withResolvers<void>();
    const onResult = await openSheet(jest.fn(() => failed.promise));
    const { confirmPress } = await pressConfirm();

    // When
    await act(async () => dismissTopSheetByUser());

    // Then
    expect(screen.getByText('삭제할까요?')).toBeOnTheScreen();
    expect(onResult).not.toHaveBeenCalled();

    // When
    await act(async () => {
      failed.reject(new Error('삭제 실패'));
      await confirmPress;
    });
    await act(async () => dismissTopSheetByUser());

    // Then
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(onResult).toHaveBeenCalledWith(false);
    expect(screen.queryByText('삭제할까요?')).toBeNull();
  });

  it('취소한 뒤 내려가는 동안 확인을 눌러도 실행하지 않는다', async () => {
    // Given
    const onConfirm = jest.fn(async () => {});
    const onResult = await openSheet(onConfirm);
    const finishDismissal = delayTopSheetDismissal();

    // When
    await fireEvent.press(screen.getByText('취소'));
    await fireEvent.press(screen.getByTestId('confirm'));
    await act(async () => finishDismissal());

    // Then
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(onResult).toHaveBeenCalledWith(false);
    expect(screen.queryByText('삭제할까요?')).toBeNull();
  });
});
