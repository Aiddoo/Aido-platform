import '@src/shared/i18n/init';
import { Text } from '@src/shared/ui';
import { renderScreen } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { act, fireEvent, screen } from '@testing-library/react-native';

import { LoginHero } from './login-hero';

function createLayoutEvent(width: number, height: number) {
  return { nativeEvent: { layout: { x: 0, y: 0, width, height } } };
}

async function renderHero() {
  const handleReady = jest.fn();
  await renderScreen(
    <LoginHero onReady={handleReady}>
      <Text>버튼 자리</Text>
    </LoginHero>,
  );
  return { handleReady };
}

async function measureHero() {
  await fireEvent(screen.getByTestId('login-hero'), 'layout', createLayoutEvent(393, 852));
  await fireEvent(screen.getByText('Aido'), 'layout', createLayoutEvent(361, 88));
  await fireEvent(screen.getByText('버튼 자리'), 'layout', createLayoutEvent(393, 390));
}

function getArtLayers() {
  return screen.getAllByTestId('login-hero-art', { includeHiddenElements: true });
}

describe('LoginHero', () => {
  setupFakeTimersPerTest();

  it('자리를 재고 그림이 모두 뜬 뒤에 한 번만 준비됐다고 알린다', async () => {
    // Given
    const { handleReady } = await renderHero();
    await measureHero();
    const layers = getArtLayers();
    for (const layer of layers.slice(1)) {
      await fireEvent(layer, 'loadEnd');
    }
    expect(handleReady).not.toHaveBeenCalled();

    // When
    for (const layer of layers.slice(0, 1)) {
      await fireEvent(layer, 'loadEnd');
    }
    await act(async () => jest.advanceTimersByTime(5000));

    // Then
    expect(handleReady).toHaveBeenCalledTimes(1);
  });

  it('그림이 뜨지 않아도 정한 시간이 지나면 준비됐다고 알려 버튼이 보인다', async () => {
    // Given
    const { handleReady } = await renderHero();

    // When
    await act(async () => jest.advanceTimersByTime(1500));

    // Then
    expect(handleReady).toHaveBeenCalledTimes(1);
  });
});
