import '@src/shared/i18n/init';
import { layoutSheetRoute } from '@src/testing/layout';
import {
  dismissTopSheetByUser,
  startDismissingTopSheet,
} from '@src/testing/mocks/react-native-true-sheet-reanimated';
import { renderScreen } from '@src/testing/render';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { noop } from 'es-toolkit';
import { router, useNavigation } from 'expo-router';
import type { ReactElement } from 'react';
import { Text, View } from 'react-native';

import { ConfirmBottomSheet } from '../confirm-bottom-sheet/confirm-bottom-sheet';
import { useOpenSheet } from '../overlay/use-open-sheet';
import { useAppToast } from '../toast/use-app-toast';
import { BottomSheet } from './bottom-sheet';
import { SheetRouteScreen } from './sheet-route-screen';
import { useSheetRoute } from './use-sheet-route';

/** 시트 route 모달처럼 그린다. 모달은 크기를 받은 뒤 내용을 그린다 */
async function renderSheetRoute(route: ReactElement) {
  await renderScreen(
    <View testID="sheet-route">
      <SheetRouteScreen>{route}</SheetRouteScreen>
    </View>,
  );
  await layoutSheetRoute(screen.getByTestId('sheet-route'));
}

/** 시트 route의 시트. 안에서 토스트를 띄우고 폼 피커 같은 overlay 시트를 연다 */
function createRouteSheet() {
  let toast: ReturnType<typeof useAppToast> | undefined;
  let openSheet: ReturnType<typeof useOpenSheet> | undefined;
  let routeSheet: ReturnType<typeof useSheetRoute> | undefined;

  function RouteSheet() {
    const sheet = useSheetRoute('/feed');
    routeSheet = sheet;
    toast = useAppToast();
    openSheet = useOpenSheet();

    return (
      <BottomSheet isOpen={sheet.isOpen} onOpenChange={sheet.onOpenChange}>
        <Text>할 일 시트</Text>
      </BottomSheet>
    );
  }

  return {
    RouteSheet,
    getToast: () => toast,
    getOpenSheet: () => openSheet,
    getSheet: () => routeSheet,
  };
}

/** 링크가 시트 위에 화면을 쌓았다가 그 화면을 닫는 스택. focus만 바뀌고 시트 route는 마운트된 채 남는다 */
function coverRoute() {
  const focusListeners = new Set<() => void>();
  let isFocused = false;
  jest.mocked(useNavigation).mockReturnValue({
    canGoBack: () => true,
    goBack: () => router.back(),
    isFocused: () => isFocused,
    addListener: (type: string, listener: () => void) => {
      if (type !== 'focus') {
        return noop;
      }
      focusListeners.add(listener);
      return () => focusListeners.delete(listener);
    },
  });

  return {
    getFocusListenerCount: () => focusListeners.size,
    coverAgain: () => {
      isFocused = false;
    },
    returnToRoute: () => {
      isFocused = true;
      for (const listener of focusListeners) {
        listener();
      }
    },
  };
}

describe('시트 위에 다른 화면이 쌓일 때', () => {
  it('내려갔다는 신호가 겹쳐도 한 번만 구독하고 돌아오기 전에 화면이 사라지면 해제한다', async () => {
    // Given
    const { coverAgain, getFocusListenerCount, returnToRoute } = coverRoute();
    const { RouteSheet, getSheet } = createRouteSheet();
    await renderSheetRoute(<RouteSheet />);

    // When
    await act(async () => dismissTopSheetByUser());
    await act(async () => getSheet()?.onOpenChange(false));

    // Then
    expect(getFocusListenerCount()).toBe(1);

    // When
    await act(async () => returnToRoute());
    coverAgain();
    await act(async () => dismissTopSheetByUser());

    // Then
    expect(getFocusListenerCount()).toBe(1);

    // When
    await screen.unmount();

    // Then
    expect(getFocusListenerCount()).toBe(0);

    // When
    await act(async () => returnToRoute());

    // Then
    expect(router.back).not.toHaveBeenCalled();
  });

  it('덮여 내려간 시트는 위 화면을 닫지 않고, 돌아오면 다시 열려 토스트도 시트 위에 띄운다', async () => {
    // Given
    const { getFocusListenerCount, returnToRoute } = coverRoute();
    const { RouteSheet, getToast } = createRouteSheet();
    await renderSheetRoute(<RouteSheet />);

    // When
    await act(async () => dismissTopSheetByUser());

    // Then
    expect(router.back).not.toHaveBeenCalled();

    // When
    await act(async () => returnToRoute());
    await act(async () => {
      getToast()?.error('저장하지 못했어요');
    });

    // Then
    const sheetRoute = screen.getByTestId('sheet-route');
    expect(getFocusListenerCount()).toBe(0);
    expect(within(sheetRoute).getAllByText('저장하지 못했어요')).not.toHaveLength(0);

    // When
    await act(async () => dismissTopSheetByUser());

    // Then
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('덮여 내려간 사이 기다리던 일이 끝나 닫기로 한 시트는 돌아와도 다시 열지 않고 떠난다', async () => {
    // Given
    const { returnToRoute } = coverRoute();
    const { RouteSheet, getSheet } = createRouteSheet();
    await renderSheetRoute(<RouteSheet />);
    await act(async () => dismissTopSheetByUser());

    // When
    await act(async () => getSheet()?.close());

    // Then
    expect(router.back).not.toHaveBeenCalled();

    // When
    await act(async () => returnToRoute());

    // Then
    expect(router.back).toHaveBeenCalledTimes(1);
  });
});

describe('시트 route 토스트', () => {
  it('시트에 보이던 토스트는 끌어 내려 닫기 시작하면 시트에서 감추고 루트에 남긴다', async () => {
    // Given
    const { RouteSheet, getToast } = createRouteSheet();
    await renderSheetRoute(<RouteSheet />);
    await act(async () => {
      getToast()?.error('저장하지 못했어요');
    });
    const sheetRoute = screen.getByTestId('sheet-route');
    expect(within(sheetRoute).getAllByText('저장하지 못했어요')).not.toHaveLength(0);

    // When
    await act(async () => startDismissingTopSheet());

    // Then
    expect(within(sheetRoute).queryAllByText('저장하지 못했어요')).toEqual([]);
    expect(screen.getAllByText('저장하지 못했어요')).not.toHaveLength(0);
  });

  it('폼 피커처럼 route 안에 띄운 overlay 시트가 닫혀도 route 시트의 오류 토스트는 시트 위에 남는다', async () => {
    // Given
    const { RouteSheet, getToast, getOpenSheet } = createRouteSheet();
    await renderSheetRoute(<RouteSheet />);
    await act(async () => {
      getOpenSheet()?.(() => <Text>날짜 고르기</Text>).catch(noop);
    });
    await act(async () => startDismissingTopSheet());

    // When
    await act(async () => {
      getToast()?.error('저장하지 못했어요');
    });

    // Then
    expect(
      within(screen.getByTestId('sheet-route')).getAllByText('저장하지 못했어요'),
    ).not.toHaveLength(0);
  });

  it('route가 그린 확인 시트가 성공 토스트를 띄우고 떠나면 토스트를 route 안에 그리지 않고 루트에 띄운다', async () => {
    // Given
    function BlockSheetRoute() {
      const sheet = useSheetRoute('/feed');
      const toast = useAppToast();

      return (
        <ConfirmBottomSheet
          isOpen={sheet.isOpen}
          onOpenChange={sheet.onOpenChange}
          title="차단할까요?"
          cancelLabel="취소"
          confirmLabel="차단하기"
          confirmTestID="block-confirm"
          onConfirm={async () => {
            toast.success('차단했어요');
          }}
          onFinish={() => sheet.close()}
        />
      );
    }
    await renderSheetRoute(<BlockSheetRoute />);

    // When
    await fireEvent.press(await screen.findByTestId('block-confirm'));

    // Then
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(within(screen.getByTestId('sheet-route')).queryAllByText('차단했어요')).toEqual([]);
    expect(screen.getAllByText('차단했어요')).not.toHaveLength(0);
  });
});
