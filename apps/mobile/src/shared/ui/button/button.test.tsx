import { renderScreen } from '@src/testing/render';
import { fireEvent, screen } from '@testing-library/react-native';

import { Button } from './button';

describe('Button', () => {
  it('처리 중인 버튼은 읽을 이름과 바쁨 상태를 유지하고 다시 눌리지 않는다', async () => {
    // Given
    let presses = 0;
    await renderScreen(
      <Button
        isLoading
        accessibilityLabel={undefined}
        aria-busy={false}
        onPress={() => {
          presses += 1;
        }}
      >
        저장
      </Button>,
    );

    // When
    const save = screen.getByRole('button', { name: '저장', busy: true });
    await fireEvent.press(save);

    // Then
    expect(save).toBeDisabled();
    expect(presses).toBe(0);
  });
});
